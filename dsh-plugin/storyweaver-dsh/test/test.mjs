// StoryWeaver bundle self-test (plain node, no dependencies):
// mock mod HTTP bridge + mocked DSH session client, covering lib/modtools.js,
// lib/snapshots.js and lib/waker.js (R22).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { MOD_TOOLS, callModTool, modCall, normalizeModUrl } from '../lib/modtools.js';
import { SNAPSHOT_TOOLS, SNAPSHOT_NAME_RE, autoSnapshotName } from '../lib/snapshots.js';
import {
  WAKE_TYPES, loadState, saveState, syncEpoch, questKey, buildPrompt, wakeOnce, startWakerLoop, defaultStateFile, MAX_QUEST_KEYS,
} from '../lib/waker.js';
import { projectKey, ensureWorkspace, attachProjectSessions, sessionsRoot, WORKSPACE_TITLE, workspaceDirFor, ensureDir } from '../lib/workspace.js';
import { mergeCodex, queryCodex, loadCodex, codexSummary, computeUnlockedSet, codexFileFor, codexPromptSummary } from '../lib/codex.js';
import { memoryFileFor, loadMemory, saveMemory, mergeShortEvents, memoryPromptSummary, runMemoryAction } from '../lib/memory.js';
import { recall, recallText, contextTokens } from '../lib/recall.js';

let passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('PASS ' + name); }
  else { console.log('FAIL ' + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); process.exitCode = 1; }
}

// ---------------------------------------------------------------- mock mod bridge
const mod = {
  token: 'tok-r22',
  state: { ok: true, world: 'TestWorld', difficulty: 'normal', dayTime: 1000, latestSeq: 0, narration: true, language: 'zh_cn', channels: ['chat', 'title'], players: [] },
  events: [],
  story: { ok: true, world: 'TestWorld', worldview: 'w', chapters: [], summaries: [] },
  calls: [],
  storyReloads: 0,
  ftbReloads: 0,
  nextSeq: 1,
};
function addEvent(type, data) {
  const ev = { seq: mod.nextSeq++, type, data };
  mod.events.push(ev);
  mod.state.latestSeq = ev.seq;
  return ev;
}
function handler(req, res) {
  const u = new URL(req.url, 'http://127.0.0.1');
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    let body;
    const raw = Buffer.concat(chunks).toString('utf8');
    if (raw) { try { body = JSON.parse(raw); } catch { body = raw; } }
    mod.calls.push({ method: req.method, path: u.pathname, query: u.search, body, auth: req.headers.authorization });
    const json = (obj, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.headers.authorization !== 'Bearer ' + mod.token) return json({ ok: false, error: 'unauthorized' }, 401);
    if (u.pathname === '/state') return json(mod.state);
    if (u.pathname === '/events') {
      const since = Number(u.searchParams.get('since') || 0);
      const limit = Number(u.searchParams.get('limit') || 100);
      const page = mod.events.filter((e) => e.seq > since).sort((a, b) => a.seq - b.seq).slice(0, limit);
      return json({ ok: true, latestSeq: mod.state.latestSeq, events: page });
    }
    if (u.pathname === '/tool/say') return json({ ok: true, delivered: 1 });
    if (u.pathname === '/tool/title') return json({ ok: true, delivered: 1 });
    if (u.pathname === '/ftb/chapters') return json({ ok: true, chapters: [] });
    if (u.pathname === '/ftb/quests') return json({ ok: true, quests: [] });
    if (u.pathname === '/ftb/progress') return json({ ok: true, quests: [] });
    if (u.pathname === '/ftb/items') return json({ ok: true, registeredTotal: 2, namespace: u.searchParams.get('namespace'), query: u.searchParams.get('q'), limit: 60, matched: 1, namespaces: [{ id: 'minecraft', count: 1 }, { id: 'modpack', count: 1 }], rewardItems: [{ item: 'modpack:mana_shard', uses: 3 }], items: ['modpack:mana_shard'] });
    if (u.pathname === '/ftb/book') return json({ ok: true, totalChapters: 2, totalQuests: 2, offset: Number(u.searchParams.get('offset') || 0), limit: Number(u.searchParams.get('limit') || 3), returned: 1, nextOffset: 1, done: false, chapters: [{ code: 'AAAAAAAAAAAAAAAA', title: 'A', quests: [] }] });
    if (u.pathname === '/ftb/entities') return json({ ok: true, registeredTotal: 3, namespace: u.searchParams.get('namespace'), query: u.searchParams.get('q'), limit: 60, matched: 1, namespaces: [{ id: 'minecraft', count: 1 }, { id: 'modpack', count: 2 }], items: ['modpack:ice_golem'], rewardItems: [{ item: 'modpack:mana_shard', uses: 3 }] });
    if (u.pathname === '/ftb/chapters' && req.method === 'POST') return json({ ok: true });
    if (u.pathname === '/ftb/reload') { mod.ftbReloads++; return json({ ok: true, command: 'ftbquests reload', result: 1, chapters: 6, quests: 16 }); }
    if (u.pathname === '/story') return json(mod.story);
    if (u.pathname === '/story/reload') { mod.storyReloads++; return json(mod.story); }
    if (u.pathname === '/story/worldview' || u.pathname === '/story/chapter' || u.pathname === '/story/summary') return json({ ok: true, book: mod.story });
    return json({ ok: false, error: 'not found: ' + req.method + ' ' + u.pathname }, 404);
  });
}
const server = http.createServer(handler);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const modUrl = 'http://127.0.0.1:' + server.address().port;

// ---------------------------------------------------------------- modtools
{
  assert.throws(() => normalizeModUrl('ftp://x'), /modUrl must be an http/);
  check('normalizeModUrl strips trailing slash', normalizeModUrl('http://127.0.0.1:25585/') === 'http://127.0.0.1:25585');
  const mctx = { modUrl, token: mod.token, runDir: 'x', snapshotRoot: 'y' };
  check('18 mod tools exported (R49 adds run_command)', MOD_TOOLS.length === 18 && MOD_TOOLS.some((t) => t.name === 'run_command'), MOD_TOOLS.length);
  check('3 snapshot tools exported', SNAPSHOT_TOOLS.length === 3, SNAPSHOT_TOOLS.length);
  {
    const one = autoSnapshotName('r27_forest_echo', 1);
    const two = autoSnapshotName('r27_forest_echo', 2);
    check('autoSnapshotName valid and bounded', SNAPSHOT_NAME_RE.test(one) && one.length <= 64 && one.startsWith('auto-r27_forest_echo-') && one.endsWith('-2') === false, one);
    check('autoSnapshotName collision suffix', SNAPSHOT_NAME_RE.test(two) && two.length <= 64 && two.endsWith('-2'), two);
    const long = autoSnapshotName('a'.repeat(64), 1);
    check('autoSnapshotName truncates long filename', SNAPSHOT_NAME_RE.test(long) && long.length <= 64, long);
    const lbk = await callModTool(mctx, 'ftb_book', { offset: 0, limit: 3 });
    const lbkCall = mod.calls.filter((c) => c.path === '/ftb/book').pop();
    check('ftb_book forwards offset/limit pagination', !!lbkCall && lbkCall.method === 'GET' && lbkCall.query.includes('offset=0') && lbkCall.query.includes('limit=3') && lbk.includes('totalChapters'), lbkCall);
    const guide = await callModTool(mctx, 'ftb_guide', {});
    check('ftb_guide returns vocabulary manual', guide.includes('dependencyRequirement') && guide.includes('questLinks') && guide.includes('confirmOverwriteOriginal') && guide.includes('hideUntilDepsComplete') && guide.includes('rewards') && guide.includes('autoclaim'), guide.slice(0, 60));
    check('ftb_guide covers R32 reward magnitude and item catalog', guide.includes('奖励幅度建议') && guide.includes('storyweaver_ftb_list_items') && guide.includes('rewardItems') && guide.includes('standard（标准）') && guide.includes('generous（慷慨）'), guide.length);
    check('ftb_guide covers R33 chapter groups', guide.includes('chapter group') && guide.includes('groupTitle') && guide.includes('大章'), guide.includes('groupTitle'));
    check('ftb_guide covers R34 entity catalog', guide.includes('storyweaver_ftb_list_entities') && guide.includes('实体') && guide.includes('R34'), guide.slice(0, 80));
    check('ftb_guide covers R39 recall injection', guide.includes('storyweaver_recall') && guide.includes('检索注入') && guide.includes('lockedWorldbook'), guide.includes('检索注入'));
    check('ftb_guide covers R40 four-layer append model', guide.includes('四层内容模型') && guide.includes('appendTo') && guide.includes('ai_appended') && guide.includes('appendRewardsEnabled'), guide.slice(-200));
    const litems = await callModTool(mctx, 'ftb_list_items', { namespace: 'modpack', q: 'shard', limit: 5 });
    const litemsJson = JSON.parse(litems);
    const litemsCall = mod.calls.filter((c) => c.path === '/ftb/items').pop();
    check('ftb_list_items forwards namespace/q/limit and returns catalog', litemsCall.method === 'GET' && litemsCall.query.includes('namespace=modpack') && litemsCall.query.includes('q=shard') && litemsCall.query.includes('limit=5') && litemsJson.rewardItems[0].item === 'modpack:mana_shard', litemsCall.query);
    const lent = await callModTool(mctx, 'ftb_list_entities', { namespace: 'modpack', q: 'golem', limit: 5 });
    const lentJson = JSON.parse(lent);
    const lentCall = mod.calls.filter((c) => c.path === '/ftb/entities').pop();
    check('ftb_list_entities forwards namespace/q/limit and returns catalog', lentCall.method === 'GET' && lentCall.query.includes('namespace=modpack') && lentCall.query.includes('q=golem') && lentCall.query.includes('limit=5') && lentJson.items[0] === 'modpack:ice_golem' && lentJson.namespaces[1].id === 'modpack', lentCall.query);
    const wspec = MOD_TOOLS.find((t) => t.name === 'ftb_write_chapter');
    const qprops = wspec.parameters.properties.quests.items.properties;
    check('ftb_write_chapter schema exposes R27 fields', ['key', 'dependencies', 'dependencyRequirement', 'minRequiredDependencies', 'maxCompletableDeps', 'invisibleUntilTasks', 'optional', 'canRepeat', 'repeatCooldown', 'requireSequentialTasks', 'progressionMode', 'hideUntilDepsComplete', 'hideUntilDepsVisible', 'hideDetailsUntilStartable', 'questLinks'].every((k) => k in qprops || k === 'questLinks') && 'questLinks' in wspec.parameters.properties && 'confirmOverwriteOriginal' in wspec.parameters.properties, Object.keys(qprops));
    check('ftb_write_chapter schema exposes R28 fields', 'rewards' in qprops && 'alwaysInvisible' in wspec.parameters.properties && 'chapterProgressionMode' in wspec.parameters.properties && 'defaultQuestSize' in wspec.parameters.properties && 'hideQuestUntilDepsComplete' in wspec.parameters.properties, Object.keys(wspec.parameters.properties).slice(-12));
    check('ftb_write_chapter schema exposes R33 group fields', wspec.parameters.properties.group.pattern === '^[0-9A-Fa-f]{16}$' && wspec.parameters.properties.groupTitle.maxLength === 200, wspec.parameters.properties.group);
    check('ftb_write_chapter schema exposes R40 append mode', 'appendTo' in wspec.parameters.properties && wspec.parameters.properties.appendTo.pattern === '^[A-Za-z0-9_-]{1,64}$' && Array.isArray(wspec.parameters.required) && wspec.parameters.required.includes('quests') && !wspec.parameters.required.includes('filename'), wspec.parameters.required);
  }

  const st = await callModTool(mctx, 'get_state', {});
  check('get_state returns raw text', JSON.parse(st).world === 'TestWorld');
  await assert.rejects(() => callModTool(mctx, 'nope', {}), /unknown tool/);
  await assert.rejects(() => callModTool(mctx, 'say', { message: '' }), /message must be a non-empty string/);
  await assert.rejects(() => callModTool(mctx, 'title', {}), /title or subtitle is required/);
  await assert.rejects(() => callModTool(mctx, 'story_set_worldview', {}), /worldview must be a non-empty string/);
  await assert.rejects(() => callModTool(mctx, 'story_open_chapter', { title: '' }), /title must be a non-empty string/);
  await assert.rejects(() => callModTool(mctx, 'story_add_summary', { text: '' }), /text must be a non-empty string/);

  addEvent('chat', { player: 'Dev', message: 'hello' });
  const evText = await callModTool(mctx, 'get_events', { since: 0, limit: 5 });
  const evs = JSON.parse(evText).events;
  check('get_events passes since/limit', evs.length === 1 && evs[0].type === 'chat');
  const lastCall = mod.calls.at(-1);
  check('get_events query', lastCall.query === '?since=0&limit=5', lastCall.query);

  await callModTool(mctx, 'say', { message: 'hi players' });
  check('say posts message', mod.calls.at(-1).body.message === 'hi players' && mod.calls.at(-1).auth === 'Bearer ' + mod.token);
  await callModTool(mctx, 'title', { title: 'T', stay: 70 });
  check('title posts title/stay', mod.calls.at(-1).body.title === 'T' && mod.calls.at(-1).body.stay === 70);
  await callModTool(mctx, 'ftb_list_quests', { code: 'ABC123' });
  check('ftb_list_quests prefers code', mod.calls.at(-1).query === '?code=ABC123', mod.calls.at(-1).query);
  await callModTool(mctx, 'ftb_get_progress', { player: 'Dev' });
  check('ftb_get_progress passes player', mod.calls.at(-1).query === '?player=Dev');
  await callModTool(mctx, 'ftb_reload', {});
  check('ftb_reload posted', mod.ftbReloads === 1);
  const chapter = { filename: 'x', title: 'X', quests: [{ title: 'q', tasks: [{ type: 'checkmark' }] }] };
  await callModTool(mctx, 'ftb_write_chapter', chapter);
  check('ftb_write_chapter forwards body', mod.calls.at(-1).path === '/ftb/chapters' && mod.calls.at(-1).body.filename === 'x');
  await callModTool(mctx, 'story_set_worldview', { worldview: 'world!' });
  check('story_set_worldview body', mod.calls.at(-1).body.worldview === 'world!');
  await callModTool(mctx, 'story_open_chapter', { title: 'Ch' });
  await callModTool(mctx, 'story_add_summary', { text: 'sum' });
  await callModTool(mctx, 'story_get', {});
  await callModTool(mctx, 'ftb_list_chapters', {});
  check('remaining get tools hit mod', mod.calls.filter((c) => c.method === 'GET').length >= 4);
  // wrong token -> mod bridge HTTP 401
  await assert.rejects(() => callModTool({ ...mctx, token: 'bad' }, 'get_state', {}), /mod bridge HTTP 401: unauthorized/);
}

// ---------------------------------------------------------------- snapshots
{
  const tmpRun = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-dsh-test-'));
  const storyFile = path.join(tmpRun, 'saves', 'TestWorld', 'storyweaver', 'story.json');
  const questsDir = path.join(tmpRun, 'config', 'ftbquests', 'quests');
  const configFile = path.join(tmpRun, 'config', 'storyweaver-common.toml');
  fs.mkdirSync(path.dirname(storyFile), { recursive: true });
  fs.mkdirSync(path.join(questsDir, 'chapters'), { recursive: true });
  fs.writeFileSync(storyFile, JSON.stringify({ version: 1, worldview: 'original world', chapters: [], summaries: [] }));
  fs.writeFileSync(path.join(questsDir, 'data.snbt'), '{version:13}');
  fs.writeFileSync(path.join(questsDir, 'chapters', 'orig.snbt'), '{orig:1}');
  fs.writeFileSync(configFile, 'token = "testtoken"\n');
  const ftbStoreDir = path.join(tmpRun, 'saves', 'TestWorld', 'ftbquests');
  const storeManifestFile = path.join(ftbStoreDir, 'storyweaver-manifest.json');
  fs.mkdirSync(ftbStoreDir, { recursive: true });
  const manifestV1 = { version: 1, chapters: {}, appendedChapters: { orig: { filename: 'orig', nodes: [{ code: 'AAA1' }] } } };
  fs.writeFileSync(storeManifestFile, JSON.stringify(manifestV1));

  const mctx = { modUrl, token: mod.token, runDir: tmpRun, snapshotRoot: path.join(tmpRun, '.snapshots') };
  const callSnap = async (name, args) => {
    const spec = SNAPSHOT_TOOLS.find((t) => t.name === name);
    return JSON.parse(await spec.call(mctx, args));
  };

  const c1 = await callSnap('snapshot_create', { name: 'pre-r22' });
  check('snapshot_create ok', c1.ok && c1.world === 'TestWorld' && c1.questFiles === 2, c1);
  await assert.rejects(() => callSnap('snapshot_create', { name: 'pre-r22' }), /snapshot already exists/);
  await assert.rejects(() => callSnap('snapshot_create', { name: '../escape' }), /snapshot name must match/);
  const listed = await callSnap('snapshot_list', {});
  check('snapshot_list sees pre-r22', listed.snapshots.length === 1 && listed.snapshots[0].name === 'pre-r22' && listed.snapshots[0].valid === true);

  // mutate live: story changed, orig.snbt deleted + new.snbt added, config changed
  fs.writeFileSync(storyFile, JSON.stringify({ version: 1, worldview: 'changed world', chapters: [], summaries: [] }));
  fs.rmSync(path.join(questsDir, 'chapters', 'orig.snbt'));
  fs.writeFileSync(path.join(questsDir, 'chapters', 'new.snbt'), '{new:1}');
  fs.writeFileSync(configFile, 'token = "changed"\n');
  fs.writeFileSync(storeManifestFile, JSON.stringify({ version: 1, chapters: {}, appendedChapters: { orig: { filename: 'orig', nodes: [{ code: 'AAA1' }, { code: 'NEW2' }] } } }));

  const before = mod.storyReloads;
  const r1 = await callSnap('snapshot_restore', { snapshot: 'pre-r22', scopes: ['story'] });
  check('story-only restore', r1.ok && JSON.parse(fs.readFileSync(storyFile, 'utf8')).worldview === 'original world' && mod.storyReloads === before + 1, r1);
  check('story-only leaves quests/config', fs.existsSync(path.join(questsDir, 'chapters', 'new.snbt')) && !fs.existsSync(path.join(questsDir, 'chapters', 'orig.snbt')) && fs.readFileSync(configFile, 'utf8').includes('changed'));

  const ftbBefore = mod.ftbReloads;
  const r2 = await callSnap('snapshot_restore', { snapshot: 'pre-r22' });
  check('full restore ok', r2.ok && r2.restored.length === 3 && r2.reloaded.ftb.result === 1 && r2.notes.length === 2, r2);
  check('full restore files', fs.existsSync(path.join(questsDir, 'chapters', 'orig.snbt')) && !fs.existsSync(path.join(questsDir, 'chapters', 'new.snbt')) && fs.readFileSync(configFile, 'utf8').includes('testtoken'));
  check('full restore reloads ftb once', mod.ftbReloads === ftbBefore + 1);
  check('full restore brings back FTB write manifest', fs.readFileSync(storeManifestFile, 'utf8') === JSON.stringify(manifestV1));
  const auditLines = fs.readFileSync(path.join(ftbStoreDir, 'storyweaver-audit.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  check('restore appends one audit line', auditLines.length === 1 && auditLines[0].operation === 'restore-snapshot' && auditLines[0].snapshot === 'pre-r22', auditLines);

  // legacy snapshot (no manifest backup): reconcile live manifest against restored chapters
  const legacySrc = path.join(tmpRun, '.snapshots', 'TestWorld', 'legacy');
  fs.mkdirSync(path.join(legacySrc, 'ftb'), { recursive: true });
  fs.writeFileSync(path.join(questsDir, 'chapters', 'orig.snbt'), '{id: "813712", code: "KEEP01"}');
  fs.cpSync(questsDir, path.join(legacySrc, 'ftb', 'quests'), { recursive: true });
  fs.writeFileSync(path.join(legacySrc, 'manifest.json'), JSON.stringify({ version: 1, name: 'legacy', world: 'TestWorld', createdAtMs: Date.now(), scopes: ['story', 'ftb', 'config'] }));
  fs.writeFileSync(storeManifestFile, JSON.stringify({
    version: 1,
    chapters: { orig: { filename: 'orig' }, ghost: { filename: 'ghost' } },
    appendedChapters: { orig: { filename: 'orig', nodes: [{ code: 'KEEP01' }, { code: 'GONE02' }] }, gone: { filename: 'gone', nodes: [{ code: 'NOPE99' }] } },
  }));
  const r3 = await callSnap('snapshot_restore', { snapshot: 'legacy', scopes: ['ftb'] });
  const m2 = JSON.parse(fs.readFileSync(storeManifestFile, 'utf8'));
  check('legacy snapshot manifest reconciled', r3.ok && m2.appendedChapters.orig.nodes.length === 1 && m2.appendedChapters.orig.nodes[0].code === 'KEEP01' && !m2.appendedChapters.gone && !m2.chapters.ghost && !!m2.chapters.orig, { r3, m2 });

  await assert.rejects(() => callSnap('snapshot_restore', { snapshot: 'nope' }), /snapshot not found: nope \(world TestWorld\)/);
  await assert.rejects(() => callSnap('snapshot_restore', { snapshot: 'pre-r22', scopes: ['bogus'] }), /scopes must be a non-empty array of: story, ftb, config/);
  fs.writeFileSync(storyFile, '{ broken');
  await assert.rejects(() => callSnap('snapshot_create', { name: 'broken-live' }), /live story\.json is not valid JSON/);
  check('broken live create leaves no dir', !fs.existsSync(path.join(tmpRun, '.snapshots', 'TestWorld', 'broken-live')));
  fs.rmSync(path.join(tmpRun, '.snapshots', 'TestWorld', 'pre-r22', 'story', 'story.json'));
  await assert.rejects(() => callSnap('snapshot_restore', { snapshot: 'pre-r22', scopes: ['story'] }), /snapshot has no story\/story\.json/);
  fs.rmSync(tmpRun, { recursive: true, force: true });
}

// ---------------------------------------------------------------- waker helpers
{
  const tmpState = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sw-dsh-state-')), 'state.json');
  const def = loadState(tmpState);
  check('loadState defaults', def.lastSeq === 0 && def.sessionId === null && def.world === null && def.wokenQuestKeys.length === 0 && def.lastWakeMs === 0, def);
  saveState(tmpState, { lastSeq: 5, sessionId: 's', world: 'W', wokenQuestKeys: ['a'], lastWakeMs: 100 });
  check('saveState atomic (no .tmp left)', !fs.existsSync(tmpState + '.tmp') && loadState(tmpState).lastSeq === 5);
  check('defaultStateFile uses DSH_HOME', defaultStateFile({ DSH_HOME: '/x/dsh' }, '/home/u') === path.join('/x/dsh', 'storyweaver', 'waker-state.json'));
  check('questKey sorts players', questKey({ data: { code: 'A', players: ['b', 'a'] } }) === 'A|a,b');
  check('WAKE_TYPES default six', WAKE_TYPES.join(',') === 'player_join,player_leave,player_death,advancement,quest_completed,player_message');

  const st = { lastSeq: 0, sessionId: 's1', world: 'W', wokenQuestKeys: [], lastWakeMs: 0 };
  const notes1 = syncEpoch(st, { world: 'W2', latestSeq: 5 }, { log: () => {} });
  check('syncEpoch world change resets', notes1.length === 1 && st.world === 'W2' && st.lastSeq === 0 && st.sessionId === null && notes1[0].startsWith('world changed'), notes1);
  st.lastSeq = 10;
  const notes2 = syncEpoch(st, { world: 'W2', latestSeq: 3 }, { log: () => {} });
  check('syncEpoch epoch reset', notes2.length === 1 && st.lastSeq === 0 && notes2[0].startsWith('seq epoch reset'), notes2);

  const prompt = buildPrompt([{ seq: 1, type: 'player_message', data: { message: 'hi' } }], { language: 'zh_cn', channels: ['chat'] });
  check('buildPrompt names native tools', prompt.includes('storyweaver_get_state') && prompt.includes('storyweaver_ftb_write_chapter') && prompt.includes('storyweaver_ftb_guide') && prompt.includes('storyweaver_ftb_list_items') && prompt.includes('storyweaver_ftb_list_entities') && prompt.includes('rewardItems') && prompt.includes('[seq 1] player_message') && prompt.includes('narration rate limited'), prompt.slice(0, 200));
  check('buildPrompt no channels', buildPrompt([], { language: 'en_us', channels: [] }).includes('没有启用的播报频道'));
}

// ---------------------------------------------------------------- waker wakeOnce (in-process client)
function makeClient() {
  const cl = {
    createCount: 0, selectCount: 0, prompts: [], promptFailRemaining: 0,
    async createSession({ cwd, agentPreset }) { cl.createCount++; return 'sess-' + cl.createCount; },
    async selectModel(sessionId) { cl.selectCount++; },
    async promptSession(sessionId, text) { if (cl.promptFailRemaining > 0) { cl.promptFailRemaining--; throw new Error('session lost'); } cl.prompts.push({ sessionId, text }); },
  };
  return cl;
}
{
  // reset mod feed
  mod.events = [];
  mod.nextSeq = 1;
  mod.state.latestSeq = 0;
  mod.state.world = 'WakeWorld';
  const mctx = { modUrl, token: mod.token };

  // (a) no hits: only a chat event (not a wake type)
  addEvent('chat', { player: 'Dev', message: 'quiet' });
  const state = { lastSeq: 0, sessionId: null, world: 'WakeWorld', wokenQuestKeys: [], lastWakeMs: 0 };
  const client = makeClient();
  const r0 = await wakeOnce({ state, ...mctx, client, wakeTypes: ['player_join'], log: false });
  check('no hits advances lastSeq, no session', r0.woke === false && state.lastSeq === 1 && state.sessionId === null && client.createCount === 0, { r0, state });

  // (b) hit: player_join creates session, selects model, prompts with native tool names
  addEvent('player_join', { player: 'Dev' });
  const r1 = await wakeOnce({ state, ...mctx, client, wakeTypes: ['player_join'], log: false, now: 1000_000, minWakeIntervalMs: 0 });
  check('hit wakes session', r1.woke === true && r1.sessionId === 'sess-1' && client.createCount === 1 && client.selectCount === 1 && client.prompts.length === 1, r1);
  check('prompt mentions event + native tool', client.prompts[0].text.includes('player_join') && client.prompts[0].text.includes('storyweaver_get_state'));
  check('state after wake', state.lastSeq === 2 && state.sessionId === 'sess-1' && state.lastWakeMs === 1_000_000, state);

  // (c) prompt failure: rebuild session and retry once
  addEvent('player_join', { player: 'Dev2' });
  client.promptFailRemaining = 1;
  const r2 = await wakeOnce({ state, ...mctx, client, wakeTypes: ['player_join'], log: false, now: 1_001_000, minWakeIntervalMs: 0 });
  check('failure rebuilds session + retries once', r2.woke === true && state.sessionId === 'sess-2' && client.createCount === 2 && client.prompts.length === 2, { r2, state, create: client.createCount, prompts: client.prompts.length });

  // (d) double failure throws, lastSeq stays
  addEvent('player_join', { player: 'Dev3' });
  const seqBefore = state.lastSeq;
  client.promptFailRemaining = 2;
  await assert.rejects(() => wakeOnce({ state, ...mctx, client, wakeTypes: ['player_join'], log: false, now: 2_000_000, minWakeIntervalMs: 0 }), /session lost/);
  check('double failure does not advance lastSeq', state.lastSeq === seqBefore && state.sessionId === null, state);
  const r2b = await wakeOnce({ state, ...mctx, client, wakeTypes: ['player_join'], log: false, now: 2_000_000, minWakeIntervalMs: 0 });
  check('retry after double failure recovers', r2b.woke === true && state.sessionId === 'sess-4', { r2b, state });

  // (e) quest_completed dedupe: same batch duplicate + later tick duplicate
  addEvent('quest_completed', { code: 'Q1', players: ['B', 'A'], title: 'First' });
  addEvent('quest_completed', { code: 'Q1', players: ['A', 'B'], title: 'First again' });
  const r3 = await wakeOnce({ state, ...mctx, client, wakeTypes: ['quest_completed'], log: false, now: 2_001_000, minWakeIntervalMs: 0 });
  check('quest dedupe collapses batch duplicate', r3.woke === true && r3.events.length === 1 && state.wokenQuestKeys.includes('Q1|A,B'), { r3, keys: state.wokenQuestKeys });
  addEvent('quest_completed', { code: 'Q1', players: ['A', 'B'], title: 'First dup later' });
  const r4 = await wakeOnce({ state, ...mctx, client, wakeTypes: ['quest_completed'], log: false, now: 2_002_000, minWakeIntervalMs: 0 });
  check('quest dedupe across ticks suppresses wake', r4.woke === false && state.lastSeq === mod.state.latestSeq, r4);
  addEvent('quest_completed', { code: 'Q2', players: ['A', 'B'], title: 'Second' });
  const r5 = await wakeOnce({ state, ...mctx, client, wakeTypes: ['quest_completed'], log: false, now: 2_003_000, minWakeIntervalMs: 0 });
  check('new quest key wakes', r5.woke === true && r5.events.length === 1 && state.wokenQuestKeys.length === 2, r5);

  // (f) min wake interval: defer then merge
  state.lastWakeMs = 3_000_000;
  addEvent('player_message', { player: 'Dev', message: 'first' });
  addEvent('player_message', { player: 'Dev', message: 'second' });
  const d1 = await wakeOnce({ state, ...mctx, client, wakeTypes: ['player_message'], log: false, now: 3_010_000, minWakeIntervalMs: 30000 });
  check('min interval defers and keeps lastSeq', d1.woke === false && d1.deferred === true && d1.events.length === 2 && state.lastSeq === mod.state.latestSeq - 2, { d1, lastSeq: state.lastSeq, latest: mod.state.latestSeq });
  const d2 = await wakeOnce({ state, ...mctx, client, wakeTypes: ['player_message'], log: false, now: 3_040_000, minWakeIntervalMs: 30000 });
  check('after interval merged wake', d2.woke === true && d2.events.length === 2 && state.lastWakeMs === 3_040_000 && state.lastSeq === mod.state.latestSeq, { d2, state });

  // (g) pagination: 600 events in 2 pages (512 + 88)
  mod.events = [];
  mod.nextSeq = 1;
  mod.state.latestSeq = 0;
  const big = { lastSeq: 0, sessionId: 'sess-x', world: 'WakeWorld', wokenQuestKeys: [], lastWakeMs: 0 };
  const clientBig = makeClient();
  for (let i = 0; i < 600; i++) addEvent('player_join', { player: 'P' + i });
  const r6 = await wakeOnce({ state: big, ...mctx, client: clientBig, wakeTypes: ['player_join'], log: false, now: 5_000_000, minWakeIntervalMs: 0 });
  const text6 = clientBig.prompts[0]?.text || '';
  check('pagination reads all pages', r6.woke === true && r6.events.length === 600 && big.lastSeq === 600 && text6.includes('[seq 1]') && text6.includes('[seq 600]'), { woke: r6.woke, n: r6.events.length, lastSeq: big.lastSeq });

  // (h) world change resets session and seq
  mod.state.world = 'AnotherWorld';
  mod.state.latestSeq = 1;
  mod.events = [{ seq: 1, type: 'player_join', data: { player: 'New' } }];
  mod.nextSeq = 2;
  const r7 = await wakeOnce({ state: big, ...mctx, client: clientBig, wakeTypes: ['player_join'], log: false, now: 6_000_000, minWakeIntervalMs: 0 });
  check('world change resets epoch + session', r7.woke === true && r7.notes.some((n) => n.startsWith('world changed')) && big.world === 'AnotherWorld' && big.sessionId !== 'sess-x' && big.lastSeq === 1, { r7, big });

  // (i) MAX_QUEST_KEYS cap
  check('quest key cap constant', MAX_QUEST_KEYS === 1000);
}

// ---------------------------------------------------------------- startWakerLoop (live poll + stop)
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-dsh-loop-'));
  const stateFile = path.join(tmpDir, 'waker-state.json');
  mod.state.world = 'LoopWorld';
  mod.events = [{ seq: 1, type: 'player_join', data: { player: 'LoopDev' } }];
  mod.state.latestSeq = 1;
  const client = makeClient();
  const logs = [];
  const stop = startWakerLoop({
    stateFile, client, cwd: 'x', preset: 'storyweaver',
    getConfig: () => ({ modUrl, token: mod.token, wakerEnabled: true, wakeTypes: ['player_join'], pollMs: 500, minWakeIntervalMs: 0 }),
    log: (m) => logs.push(m), logError: (m) => logs.push('ERR ' + m),
  });
  await new Promise((r) => setTimeout(r, 900));
  stop();
  const saved = loadState(stateFile);
  check('startWakerLoop wakes + saves state', client.prompts.length >= 1 && saved.lastSeq === 1 && saved.sessionId !== null && logs.some((l) => l.includes('woke session')), { prompts: client.prompts.length, saved, logs });
  fs.rmSync(tmpDir, { recursive: true, force: true });
}


// ---------------------------------------------------------------- R26: narration sanitize, presets, dialogue deferral, prompt policy
{
  const mctx = { modUrl, token: mod.token, runDir: 'x', snapshotRoot: 'y' };
  const { sanitizeNarrationText, sanitizeNarrationArgs, validateNarrationLanguage, validateNarrationArgsLanguage } = await import('../lib/narration.js');
  const { PRESETS, presetSummaries, findPreset, PRESET_PLUGIN_KEYS } = await import('../lib/presets.js');
  const clean = sanitizeNarrationText('  [seq 12] <debug>raw</debug> [[note]] {{x}} 去挖矿吧  ');
  check('sanitize strips tags and adds [DS] prefix', clean === '[DS] 去挖矿吧', clean);
  check('sanitize does not double prefix', sanitizeNarrationText('[DS] 你好') === '[DS] 你好', sanitizeNarrationText('[DS] 你好'));
  check('sanitize empty becomes placeholder', sanitizeNarrationText('') === '[DS] ……', sanitizeNarrationText(''));
  const sayArgs = sanitizeNarrationArgs('say', { message: '[seq 1] 火还亮着' });
  check('sanitizeNarrationArgs say', sayArgs.message === '[DS] 火还亮着', sayArgs);
  const titleArgs = sanitizeNarrationArgs('title', { subtitle: '<debug>x</debug> 新的早晨' });
  check('sanitizeNarrationArgs title falls back to subtitle', titleArgs.title === '[DS] 新的早晨' && titleArgs.subtitle === '[DS] 新的早晨', titleArgs);

  const ids = PRESETS.map((p) => p.id);
  check('8 role presets with expected ids', ids.length === 8 && ['firekeeper', 'hearth', 'watcher', 'hardcore', 'webnovel', 'dev', 'blank', 'chuangge'].every((x) => ids.includes(x)) && !ids.includes('quiet') && !ids.includes('abstract') && !ids.includes('epic'), ids);
  const dev = findPreset('dev');
  const fk = findPreset('firekeeper');
  check('dev preset keeps special tags, others strip', dev.plugin.keepSpecialTags === true && fk.plugin.keepSpecialTags === false, { dev: dev.plugin.keepSpecialTags, firekeeper: fk.plugin.keepSpecialTags });
  const flat = PRESETS.map((p) => JSON.stringify(p));
  check('presets never contain connection fields', flat.every((s) => !/"modUrl"|"token"|bridge\.|"host"|"port"/.test(s)));
  check('plugin preset keys are whitelisted', PRESETS.every((p) => Object.keys(p.plugin).every((k) => PRESET_PLUGIN_KEYS.has(k))));
  check('preset summaries list', presetSummaries().length === 8 && presetSummaries().every((x) => x.id && x.name && x.description !== undefined && x.roleId));
  check('each preset maps to its role card', PRESETS.every((p) => p.plugin.styleRole === p.id) && fk.plugin.styleRole === 'firekeeper');
  const cg = findPreset('chuangge');
  check('R51 chuangge preset selects 创哥 + 理赔 within safe caps (总量 ≤4096, XP unchanged)', cg && cg.plugin.styleRole === 'chuangge' && cg.plugin.rewardRulePreset === 'claim' && cg.mod['rewards.maxPerQuest'] === 32 && cg.mod['rewards.maxItemCount'] === 128 && cg.mod['rewards.maxXp'] === 100000 && cg.mod['rewards.maxXpLevels'] === 10000 && cg.mod['rewards.maxRandomBonus'] === 16 && cg.mod['rewards.maxTotalItemCount'] === 4096, cg && cg.plugin);

  check('language zh_cn rejects pure English', validateNarrationLanguage('Go mine some iron now', 'zh_cn').ok === false);
  check('language zh_cn accepts Chinese with names', validateNarrationLanguage('Dev，去挖点铁吧，ClaudeBot 在等你。', 'zh_cn').ok === true);
  check('language zh_cn rejects mixed mostly-English', validateNarrationLanguage('Dev, please go and mine some iron ore right now 好', 'zh_cn').ok === false);
  check('language en_us rejects Chinese', validateNarrationLanguage('Dev，去挖点铁吧', 'en_us').ok === false);
  check('language en_us accepts English', validateNarrationLanguage('Dev, go mine some iron.', 'en_us').ok === true);
  check('validateNarrationArgsLanguage checks subtitle', validateNarrationArgsLanguage('title', { title: '黎明', subtitle: 'Morning has come' }, 'zh_cn').ok === false);

  // dialogue min interval: player_message wakes and records lastDialogueMs, then a follow-up is deferred.
  const st = { lastSeq: 0, sessionId: null, world: 'R26World', wokenQuestKeys: [], lastWakeMs: 0, lastDialogueMs: 0 };
  mod.state.world = 'R26World'; mod.state.latestSeq = 1;
  mod.events = [{ seq: 1, type: 'player_message', data: { player: 'Dev', message: '你在吗' } }];
  const c1 = makeClient();
  const r1 = await wakeOnce({ state: st, ...mctx, client: c1, wakeTypes: WAKE_TYPES, log: false, now: 1_000_000, minWakeIntervalMs: 0, dialogueMinIntervalMs: 0 });
  check('player_message wakes and records lastDialogueMs', r1.woke === true && st.lastDialogueMs === 1_000_000 && c1.prompts.length === 1, { r1, st });
  mod.events = [{ seq: 2, type: 'player_message', data: { player: 'Dev', message: '还有吗' } }];
  mod.state.latestSeq = 2;
  const r2 = await wakeOnce({ state: st, ...mctx, client: c1, wakeTypes: WAKE_TYPES, log: false, now: 1_010_000, minWakeIntervalMs: 0, dialogueMinIntervalMs: 60000 });
  check('dialogue min interval defers player_message', r2.woke === false && r2.deferred === true && st.lastSeq === 1 && st.lastDialogueMs === 1_000_000 && c1.prompts.length === 1, { r2, st });
  const r3 = await wakeOnce({ state: st, ...mctx, client: c1, wakeTypes: WAKE_TYPES, log: false, now: 1_070_000, minWakeIntervalMs: 0, dialogueMinIntervalMs: 60000 });
  check('dialogue wakes again after interval', r3.woke === true && st.lastSeq === 2 && st.lastDialogueMs === 1_070_000 && c1.prompts.length === 2, { r3, st });

  // prompt policy
  const pFalse = buildPrompt([{ seq: 1, type: 'player_join', data: { player: 'Dev' } }], { language: 'zh_cn', channels: ['chat'], keepSpecialTags: false }, { keepSpecialTags: false });
  const pTrue = buildPrompt([{ seq: 1, type: 'player_join', data: { player: 'Dev' } }], { language: 'zh_cn', channels: ['chat'], keepSpecialTags: true }, { keepSpecialTags: true });
  check('prompt mentions sanitizing when keepSpecialTags=false', pFalse.includes('纯文本正文') && pFalse.includes('[DS]'), pFalse.slice(0, 200));
  check('prompt omits sanitizing line when keepSpecialTags=true', !pTrue.includes('纯文本正文'), pTrue.slice(0, 200));
}

// ---------------------------------------------------------------- R29: quality gate, learning store, metrics, prompt injection
{
  const { validateChapter, categoryForIssues, DEFAULT_RULES } = await import('../lib/qualitygate.js');
  const {
    learningFileFor, loadLearningStore, saveLearningStore, addLearning, updateLearning,
    setLearningStatus, clearLearnings, compactLearnings, injectLearnings, runLearningAction,
  } = await import('../lib/learning.js');
  const { defaultMetricsFile, loadMetrics, bumpMetric, getMetrics, resetMetrics } = await import('../lib/metrics.js');
  const mctx = { modUrl, token: mod.token, runDir: 'x', snapshotRoot: 'y' };

  const valid = { filename: 'r29_test', title: '林间回声', quests: [{ title: '拾柴', tasks: [{ type: 'checkmark' }], rewards: [{ type: 'item', item: 'minecraft:bread', count: 2, autoclaim: 'enabled' }, { type: 'xp', xp: 30 }] }] };
  const g0 = validateChapter(valid, DEFAULT_RULES);
  check('quality gate accepts a valid chapter', g0.ok === true, g0.issues);
  const bad1 = validateChapter({ filename: 'x', title: 'X', quests: [{ title: 'A', tasks: [] }] }, DEFAULT_RULES);
  check('quality gate rejects empty tasks', bad1.ok === false && bad1.issues.some((i) => i.path === 'quests[0].tasks'), bad1.issues);
  const bad2 = validateChapter({ filename: 'x', title: 'X', quests: [{ title: 'A', tasks: [{ type: 'checkmark' }], rewards: [{ type: 'command', command: 'say hi' }] }] }, DEFAULT_RULES);
  check('quality gate rejects command rewards', bad2.ok === false && /not supported/.test(bad2.issues[0].reason) && categoryForIssues(bad2.issues) === 'rewards', bad2.issues);
  const bad3 = validateChapter({ filename: 'x', title: 'X', quests: [{ title: 'A', tasks: [{ type: 'checkmark' }], rewards: [{ type: 'item', item: 'minecraft:command_block' }] }] }, DEFAULT_RULES);
  check('quality gate rejects blacklisted items', bad3.ok === false && /blacklisted/.test(bad3.issues[0].reason), bad3.issues);
  const bad4 = validateChapter({ filename: 'x', title: 'X', quests: [{ title: 'A', tasks: [{ type: 'checkmark' }], rewards: [{ type: 'xp', xp: 9999 }, { type: 'item', item: 'minecraft:bread', count: 200 }] }] }, DEFAULT_RULES);
  check('quality gate rejects over-limit reward amounts', bad4.ok === false && bad4.issues.length === 2, bad4.issues);
  const bad5 = validateChapter({ filename: 'x', title: 'X', quests: [{ title: 'A', tasks: [{ type: 'checkmark' }], dependencies: ['NOKEY'] }, { title: 'A', tasks: [{ type: 'checkmark' }] }] }, DEFAULT_RULES);
  check('quality gate rejects unknown dependency + duplicate title', bad5.ok === false && bad5.issues.some((i) => /neither a 16-hex/.test(i.reason)) && bad5.issues.some((i) => /duplicate quest title/.test(i.reason)), bad5.issues);
  const bad6 = validateChapter({ filename: 'x', title: 'X', quests: [{ key: 'a', title: 'A', tasks: [{ type: 'checkmark' }], dependencies: ['a'] }] }, DEFAULT_RULES);
  check('quality gate rejects self dependency', bad6.ok === false && /depend on itself/.test(bad6.issues[0].reason), bad6.issues);
  const badGroup = validateChapter({ filename: 'x', title: 'X', group: 'NOTHEX', quests: [{ title: 'A', tasks: [{ type: 'checkmark' }] }] }, DEFAULT_RULES);
  check('quality gate rejects malformed group code', badGroup.ok === false && badGroup.issues.some((i) => i.path === 'group'), badGroup.issues);
  const badGroup2 = validateChapter({ filename: 'x', title: 'X', group: '47CBC273F99ABF08', groupTitle: '新大章', quests: [{ title: 'A', tasks: [{ type: 'checkmark' }] }] }, DEFAULT_RULES);
  check('quality gate rejects group + groupTitle together', badGroup2.ok === false && badGroup2.issues.some((i) => /mutually exclusive/.test(i.reason)), badGroup2.issues);
  const okGroup = validateChapter({ filename: 'x', title: 'X', groupTitle: '新大章', quests: [{ title: 'A', tasks: [{ type: 'checkmark' }] }] }, DEFAULT_RULES);
  check('quality gate accepts groupTitle', okGroup.ok === true, okGroup.issues);
  const appendGood = validateChapter({ appendTo: 'after_dawn', quests: [{ key: 'extra', title: '多留一盏灯', dependencies: ['13595E776D0E7DE5'], tasks: [{ type: 'checkmark' }] }] }, DEFAULT_RULES);
  check('quality gate accepts R40 append payload', appendGood.ok === true, appendGood.issues);
  const appendBadFields = validateChapter({ appendTo: 'after_dawn', filename: 'x', quests: [{ title: 'A', dependencies: ['13595E776D0E7DE5'], tasks: [{ type: 'checkmark' }] }] }, DEFAULT_RULES);
  check('quality gate rejects chapter fields in append mode', appendBadFields.ok === false && appendBadFields.issues.some((it) => it.path === 'filename'), appendBadFields.issues);
  const appendBadAnchor = validateChapter({ appendTo: 'after_dawn', quests: [{ title: 'A', dependencies: ['extra_key'], tasks: [{ type: 'checkmark' }] }] }, DEFAULT_RULES);
  check('quality gate rejects append nodes without an anchor 16-hex code', appendBadAnchor.ok === false && appendBadAnchor.issues.some((it) => it.path.endsWith('.dependencies')), appendBadAnchor.issues);
  const appendBadFlag = validateChapter({ appendTo: 'after_dawn', quests: [{ title: 'A', dependencies: ['13595E776D0E7DE5'], optional: false, hideUntilDepsComplete: false, tasks: [{ type: 'checkmark' }] }] }, DEFAULT_RULES);
  check('quality gate rejects append node optional/hide false flags', appendBadFlag.ok === false && appendBadFlag.issues.length >= 2, appendBadFlag.issues);
  const appendBadRewards = validateChapter({ appendTo: 'after_dawn', quests: [{ title: 'A', dependencies: ['13595E776D0E7DE5'], rewards: [{ type: 'xp', xp: 5 }], tasks: [{ type: 'checkmark' }] }] }, { ...DEFAULT_RULES, appendRewardsEnabled: false });
  check('quality gate rejects append rewards when disabled', appendBadRewards.ok === false && appendBadRewards.issues.some((it) => it.path.endsWith('.rewards')), appendBadRewards.issues);
  const appendBadCode = validateChapter({ appendTo: 'after_dawn', quests: [{ code: 'AAAAAAAAAAAAAAAA', title: 'A', dependencies: ['13595E776D0E7DE5'], tasks: [{ type: 'checkmark' }] }] }, DEFAULT_RULES);
  check('quality gate rejects code/id in append mode', appendBadCode.ok === false, appendBadCode.issues);

  const loTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-dsh-learn-'));
  const lf = learningFileFor(loTmp, 'LearnWorld');
  check('learningFileFor is world scoped', lf.includes(path.join('saves', 'LearnWorld', 'storyweaver', 'learnings.json')), lf);
  const st0 = loadLearningStore(lf);
  check('learning store defaults empty', st0.entries.length === 0 && st0.nextId === 1);
  const e1 = addLearning(st0, { kind: 'pitfall', text: 'Never use command rewards: the mod rejects them.', tags: ['rewards', 'rewards'], confidence: 0.7, evidence: 'quality gate rejection' }, { now: 1000 });
  const e2 = addLearning(st0, { kind: 'world_fact', text: 'Dev prefers short tasks before nightfall', tags: ['night'], confidence: 0.5 }, { now: 1001 });
  check('addLearning auto-status: normal kind active, high-impact low confidence pending', e1.status === 'active' && e2.status === 'pending' && e1.id !== e2.id, { e1, e2 });
  assert.throws(() => addLearning(st0, { kind: 'pitfall', text: 'Never use command rewards: the mod rejects them.', confidence: 0.9 }), /duplicate/);
  const inj1 = injectLearnings(st0, 'nightfall rewards command', { limit: 5 });
  check('injectLearnings includes active only and ranks relevant first', inj1.includes('command rewards') && !inj1.includes('nightfall'), inj1);
  setLearningStatus(st0, e2.id, 'active', { now: 1002 });
  check('setLearningStatus activates pending entry', st0.entries.find((x) => x.id === e2.id).status === 'active');
  updateLearning(st0, e1.id, { text: 'Never use command/custom/stage rewards.', confidence: 0.9 }, { now: 1003 });
  check('updateLearning edits text/confidence', st0.entries.find((x) => x.id === e1.id).text.includes('command/custom/stage'));
  const histBefore = st0.history.length;
  saveLearningStore(lf, st0);
  const again = loadLearningStore(lf);
  check('learning store round-trips through disk', again.entries.length === 2 && again.history.length === histBefore && again.entries[0].text.includes('command/custom/stage'));
  const res1 = runLearningAction(lf, { action: 'set_status', id: e2.id, status: 'disabled' });
  check('runLearningAction set_status persists', res1.ok === true && res1.entry.status === 'disabled' && loadLearningStore(lf).entries[1].status === 'disabled');
  runLearningAction(lf, { action: 'rollback' });
  check('rollback restores previous state', loadLearningStore(lf).entries[1].status === 'active');
  const clr = runLearningAction(lf, { action: 'clear' });
  check('clear archives entries', clr.ok === true && loadLearningStore(lf).entries.length === 0 && loadLearningStore(lf).archive.length === 2);
  runLearningAction(lf, { action: 'rollback' });
  check('rollback after clear restores entries', loadLearningStore(lf).entries.length === 2);
  const tiny = { version: 1, nextId: 1, entries: [], archive: [], history: [] };
  for (let i = 0; i < 6; i++) addLearning(tiny, { kind: 'pattern', text: 'pattern number ' + i, confidence: 0.5 + i * 0.05, source: 'test' }, { maxEntries: 4, now: 2000 + i });
  check('maxEntries evicts when over cap', tiny.entries.length === 4 && tiny.archive.length === 2, { entries: tiny.entries.length, archive: tiny.archive.length });
  const cmp = compactLearnings(tiny, { maxEntries: 3 });
  check('compactLearnings enforces cap', tiny.entries.length === 3 && cmp.active === 3, cmp);
  const badF = path.join(loTmp, 'bad.json'); fs.writeFileSync(badF, '{not json');
  assert.throws(() => loadLearningStore(badF), /not valid JSON/);
  const listRes = runLearningAction(lf, { action: 'list', kind: 'pitfall' });
  check('runLearningAction list filters by kind', listRes.entries.length === 1 && listRes.entries[0].kind === 'pitfall', listRes.entries);
  fs.rmSync(loTmp, { recursive: true, force: true });

  const mtTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-dsh-metrics-'));
  const mf = path.join(mtTmp, 'metrics.json');
  check('metrics file starts empty', loadMetrics(mf).counters.writeGateRejected === undefined);
  bumpMetric(mf, 'writeGateRejected', 1, 'rewards');
  bumpMetric(mf, 'writeAttempts', 1);
  bumpMetric(mf, 'writeGateRejected', 1, 'rewards');
  const mm = getMetrics(mf);
  check('bumpMetric accumulates counters and categories', mm.counters.writeGateRejected === 2 && mm.errorCategories.rewards === 2 && mm.counters.writeAttempts === 1, mm);
  resetMetrics(mf);
  check('resetMetrics clears counters', getMetrics(mf).counters.writeGateRejected === undefined);
  check('defaultMetricsFile respects DSH_HOME', defaultMetricsFile({ DSH_HOME: '/x/dsh' }, '/home/u') === path.join('/x/dsh', 'storyweaver', 'metrics.json'));
  fs.rmSync(mtTmp, { recursive: true, force: true });

  const pLearn = buildPrompt([{ seq: 1, type: 'player_message', data: { player: 'Dev', message: 'hi' } }], { language: 'zh_cn', channels: ['chat'] }, { learningEnabled: true }, '- [pitfall 0.90] No command rewards');
  check('buildPrompt injects learnings section', pLearn.includes('【经验库') && pLearn.includes('No command rewards') && pLearn.includes('storyweaver_learn'), pLearn.slice(0, 400));
  const pOff = buildPrompt([{ seq: 1, type: 'player_join', data: { player: 'Dev' } }], { language: 'zh_cn', channels: ['chat'] }, { learningEnabled: false }, 'SHOULD_NOT_APPEAR');
  check('buildPrompt respects learningEnabled=false', !pOff.includes('SHOULD_NOT_APPEAR') && pOff.includes('学习模式已关闭'), pOff.slice(0, 300));
  const stL = { lastSeq: 0, sessionId: null, world: 'LearnWorld2', wokenQuestKeys: [], lastWakeMs: 0 };
  mod.state.world = 'LearnWorld2'; mod.state.latestSeq = 1;
  mod.events = [{ seq: 1, type: 'player_join', data: { player: 'L' } }]; mod.nextSeq = 2;
  const cL = makeClient();
  const rL = await wakeOnce({ state: stL, ...mctx, client: cL, wakeTypes: ['player_join'], log: false, now: 7_000_000, minWakeIntervalMs: 0, policy: { learningEnabled: true }, learningProvider: () => '- [pattern 0.80] Wake injects learnings' });
  check('wakeOnce passes learningProvider text into prompt', rL.woke === true && cL.prompts[0].text.includes('Wake injects learnings'), cL.prompts[0]?.text?.slice(0, 300));

  // R37 worldbook + storybook (lib/codex.js)
  {
    const cxTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-codex-'));
    check('codexFileFor lives under saves/<world>/storyweaver', codexFileFor('/run', 'W').replace(/\\/g, '/').endsWith('/saves/W/storyweaver/codex.json'), codexFileFor('/run', 'W'));
    const known = new Set(['AAAAAAAAAAAAAAAA', 'BBBBBBBBBBBBBBBB']);
    const m1 = mergeCodex(cxTmp, 'W', {
      storybook: { mainline: [{ code: 'AAAAAAAAAAAAAAAA', title: '主线卷一', summary: '开场', keyNodes: ['1111111111111111'] }], tutorial: [{ code: 'BBBBBBBBBBBBBBBB', title: '教程' }] },
      worldbook: { entries: [
        { name: '拉普拉斯', type: 'faction', keys: ['拉普拉斯', '锚点'], text: '世界书的设定转述', sources: ['chapter:AAAAAAAAAAAAAAAA'] },
        { name: '终局真相', type: 'history', keys: ['真相'], text: '隐藏', sources: ['chapter:BBBBBBBBBBBBBBBB'], spoiler: { requires: ['1111111111111111'] } },
        { name: '总纲', type: 'rule', text: '常驻规则', sources: ['mod:ftbquests'], constant: true },
      ] }, notes: '初版',
    }, { knownChapters: known, now: 1000 });
    check('codex merge creates storybook volumes and worldbook entries', m1.report.volumesAdded === 2 && m1.report.entriesAdded === 3 && m1.codex.built && m1.codex.storybook.mainline.length === 1 && m1.codex.storybook.tutorial.length === 1 && m1.codex.worldbook.entries.length === 3, m1.report);
    check('codex source sets derive from volumes and entries', m1.codex.source.chapters.includes('AAAAAAAAAAAAAAAA') && m1.codex.source.quests.includes('1111111111111111') && m1.codex.source.mods.includes('ftbquests'), m1.codex.source);
    const loaded = loadCodex(cxTmp, 'W');
    check('codex persists atomically and reloads', loaded && loaded.world === 'W' && loaded.storybook.mainline[0].summary === '开场' && loaded.notes === '初版');
    const sum = codexSummary(loaded);
    check('codexSummary counts volumes and entries', sum.volumeCounts.mainline === 1 && sum.volumeCounts.tutorial === 1 && sum.entryCount === 3 && sum.constantEntryCount === 1, sum.volumeCounts);
    const prog = { quests: [{ code: '1111111111111111', completed: false, unlocked: false }, { code: '2222222222222222', completed: true }] };
    const unlock = computeUnlockedSet(prog);
    check('computeUnlockedSet collects completed or unlocked quest codes', unlock.has('2222222222222222') && !unlock.has('1111111111111111'), [...unlock]);
    const q1 = queryCodex(cxTmp, 'W', { query: '拉普拉斯 锚点', unlocked: unlock });
    check('codex query matches keyword entry and hides locked spoiler entry', q1.entries.some((e) => e.name === '拉普拉斯') && !q1.entries.some((e) => e.name === '终局真相') && q1.lockedEntries === 1 && q1.entries.every((e) => e.spoiler.requires.every((c) => unlock.has(c))), q1.entries.map((e) => e.name));
    const q2 = queryCodex(cxTmp, 'W', { query: '拉普拉斯 锚点 真相', unlocked: new Set(['1111111111111111']) });
    check('codex query reveals spoiler entry once required code unlocked', q2.entries.some((e) => e.name === '终局真相'), q2.entries.map((e) => e.name));
    check('codex query returns constant entry with empty query', queryCodex(cxTmp, 'W', { unlocked: unlock }).entries.some((e) => e.constant));
    assert.throws(() => mergeCodex(cxTmp, 'W', { storybook: { mainline: [{ code: 'CCCCCCCCCCCCCCCC' }] } }, { knownChapters: known }), /not in the loaded FTB book/);
    assert.throws(() => mergeCodex(cxTmp, 'W', { worldbook: { entries: [{ name: 'x', type: 'place', text: 'y', sources: ['chapter:AAAAAAAAAAAAAAAA'] }] } }), /needs keys unless constant/);
    const m2 = mergeCodex(cxTmp, 'W', { storybook: { mainline: [{ code: 'AAAAAAAAAAAAAAAA', summary: '更新后的摘要' }] }, worldbook: { entries: [{ name: '拉普拉斯', type: 'faction', keys: ['拉普拉斯'], text: '更新正文', sources: ['chapter:AAAAAAAAAAAAAAAA'] }] } }, { knownChapters: known, now: 2000 });
    check('codex merge upserts existing volume and entry', m2.report.volumesUpdated === 1 && m2.report.volumesAdded === 0 && m2.report.entriesUpdated === 1 && m2.report.entriesAdded === 0 && m2.codex.storybook.mainline[0].summary === '更新后的摘要' && m2.codex.worldbook.entries.filter((e) => e.name === '拉普拉斯').length === 1, m2.report);
    const m3 = mergeCodex(cxTmp, 'W', { replace: true, worldbook: { entries: [{ name: '唯一', type: 'concept', keys: ['唯一'], text: '新本', sources: ['mod:storyweaver'] }] } }, { knownChapters: known });
    check('codex replace rebuilds from scratch', m3.codex.storybook.mainline.length === 0 && m3.codex.worldbook.entries.length === 1 && m3.codex.worldbook.entries[0].name === '唯一');
    check('buildPrompt renders codex status section', buildPrompt([], {}, {}, '', 'codex ready block').includes('【世界书与剧情书（R37）】') && buildPrompt([], {}, {}, '', 'codex ready block').includes('codex ready block'));
    check('buildPrompt names R37 tools', buildPrompt([]).includes('storyweaver_ftb_book') && buildPrompt([]).includes('storyweaver_codex_write') && buildPrompt([]).includes('storyweaver_codex_query'));
    const m4 = mergeCodex(cxTmp, 'W', { readNextOffset: 16, notes: '读中' });
    check('codex tracks readNextOffset for resumable first read', m4.codex.readNextOffset === 16 && codexSummary(m4.codex).readNextOffset === 16 && codexPromptSummary(m4.codex).includes('offset=16') && codexPromptSummary(m4.codex).includes('通读尚未完成'), codexPromptSummary(m4.codex));
    const m5 = mergeCodex(cxTmp, 'W', { readNextOffset: 0 });
    check('codex clears readNextOffset when first read is done', m5.codex.readNextOffset === 0 && !codexPromptSummary(m5.codex).includes('通读尚未完成'));
    fs.rmSync(cxTmp, { recursive: true, force: true });
  }

  // workspace grouping (lib/workspace.js)
  check('projectKey matches DSH directory key', projectKey('D:\\JAVA项目\\拼好整合包') === '--D-JAVA~9879~76EE-~62FC~597D~6574~5408~5305--', projectKey('D:\\JAVA项目\\拼好整合包'));
  check('projectKey encodes plain posix path', projectKey('/home/me/proj') === '--home-me-proj--', projectKey('/home/me/proj'));
  const wsTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-dsh-ws-'));
  const cwdProject = path.join(wsTmp, 'proj');
  fs.mkdirSync(cwdProject);
  const sroot = path.join(wsTmp, 'sessions');
  const sessDir = path.join(sroot, projectKey(cwdProject));
  fs.mkdirSync(sessDir, { recursive: true });
  const wsAttached = [];
  let createdTitle = '';
  const fakeWs = {
    id: 'ws-1', title: 'x', path: cwdProject, sessionIds: ['session-a'],
    attachSession: async (id) => {
      if (id === 'session-bad') throw new Error('mismatch');
      wsAttached.push(id);
    },
  };
  let createdWith = null;
  const fakeReg = { resolveByPath: async () => undefined, create: async (p, t) => { createdTitle = t; createdWith = p; return fakeWs; } };
  check('ensureWorkspace creates missing workspace with title', (await ensureWorkspace(fakeReg, cwdProject)) === fakeWs && createdTitle === WORKSPACE_TITLE && createdWith === cwdProject, createdTitle);
  const fakeReg2 = { resolveByPath: async () => fakeWs, create: async () => { throw new Error('should not create'); } };
  check('ensureWorkspace reuses existing workspace', (await ensureWorkspace(fakeReg2, cwdProject)) === fakeWs);
  fs.mkdirSync(path.join(sessDir, 'session-a'));
  fs.mkdirSync(path.join(sessDir, 'session-b'));
  fs.mkdirSync(path.join(sessDir, 'session-bad'));
  fs.writeFileSync(path.join(sessDir, 'not-a-session'), 'x');
  const wsRes = await attachProjectSessions(fakeWs, cwdProject, sroot, () => {});
  check('attachProjectSessions attaches new sessions and skips failures', wsRes.total === 3 && wsRes.attached === 1 && wsRes.skipped === 1 && wsAttached.length === 1 && wsAttached[0] === 'session-b', wsRes);
  check('sessionsRoot respects DSH_HOME', sessionsRoot({ DSH_HOME: '/x/dsh' }, '/home/u') === path.join('/x/dsh', 'sessions'));
  check('workspaceDirFor puts storyweaver beside tacz inside instance dir', workspaceDirFor('/mc/versions/pack') === path.join('/mc/versions/pack', 'storyweaver'));
  const madeDir = ensureDir(path.join(wsTmp, 'inst', 'storyweaver'));
  check('ensureDir creates the workspace directory', fs.statSync(madeDir).isDirectory());
  fs.rmSync(wsTmp, { recursive: true, force: true });
}

// R38 memory palace (lib/memory.js)
{
  const memTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-mem-'));
  const mfile = memoryFileFor(memTmp, 'W');
  check('memoryFileFor lives under saves/<world>/storyweaver', mfile.replace(/\\/g, '/').endsWith('/saves/W/storyweaver/memory.json'), mfile);
  check('memory stats on missing store are zero', runMemoryAction(mfile, { action: 'stats' }, { world: 'W' }).long === 0);
  fs.mkdirSync(path.dirname(mfile), { recursive: true });
  fs.writeFileSync(path.join(path.dirname(mfile), 'learnings.json'), JSON.stringify({ version: 1, nextId: 3, entries: [
    { id: 'l1', kind: 'world_fact', text: '雪原的篝火由守夜人点燃', tags: ['雪原', '篝火'], confidence: 0.9, status: 'active' },
    { id: 'l2', kind: 'pitfall', text: '质量门会拒绝空 tasks', tags: ['质量门'], confidence: 0.9, status: 'pending' },
  ] }));
  fs.writeFileSync(path.join(path.dirname(mfile), 'story.json'), JSON.stringify({ summaries: [{ timeMs: 1000, text: '玩家来到了北极基地' }] }));
  let r = runMemoryAction(mfile, { action: 'migrate' }, { world: 'W' });
  check('migrate imports legacy learnings and story summaries', r.report.learningsAdded === 2 && r.report.storyAdded === 1 && r.stats.long === 2 && r.stats.medium === 1, r.report);
  r = runMemoryAction(mfile, { action: 'migrate' }, { world: 'W' });
  check('migrate is idempotent', r.report.learningsAdded === 0 && r.report.storyAdded === 0 && r.stats.long === 2, r.report);
  r = runMemoryAction(mfile, { action: 'add_long', kind: 'character', name: '拉普拉斯', text: '锚点计划的主持者', keys: ['拉普拉斯', '锚点'], confidence: 0.9, importance: 0.8, sources: ['chapter:373BB3CEC1E561AE'] }, { world: 'W' });
  const gid = r.entry.id;
  check('add_long active for high confidence', r.entry.status === 'active' && r.entry.kind === 'character' && r.entry.name === '拉普拉斯' && gid.startsWith('g'), r.entry);
  r = runMemoryAction(mfile, { action: 'add_long', kind: 'fact', text: '低置信观察', confidence: 0.3 }, { world: 'W' });
  const pendingId = r.entry.id;
  check('add_long low confidence goes pending', r.entry.status === 'pending', r.entry);
  let err = null;
  try { runMemoryAction(mfile, { action: 'add_long', kind: 'fact', text: '低置信观察', confidence: 0.3 }, { world: 'W' }); } catch (e) { err = e; }
  check('duplicate long entry is rejected', !!err && /duplicate/.test(err.message), err && err.message);
  r = runMemoryAction(mfile, { action: 'add_short', type: 'dialogue', text: 'Dev：火还亮着吗？', source: 'test' }, { world: 'W' });
  check('add_short stores dialogue entry', r.entry.type === 'dialogue' && r.stats.short === 1, r.entry);
  let st = loadMemory(mfile);
  const added = mergeShortEvents(st, [{ seq: 9, type: 'player_message', data: { player: 'Dev', message: '你好' }, timeMs: 2000 }, { seq: 10, type: 'chat', data: { message: 'skip' } }, { seq: 11, type: 'quest_completed', data: { title: '二次探针面包', code: 'AAAA', players: ['Dev'] }, timeMs: 3000 }], { now: 4000 });
  saveMemory(mfile, st);
  check('mergeShortEvents buffers events and skips chat', added === 2 && st.shortTerm.entries.length === 3 && st.shortTerm.entries.some((e) => e.type === 'dialogue' && e.text.includes('Dev：你好')) && st.shortTerm.entries.some((e) => e.type === 'quest_completed' && e.text.includes('二次探针面包')), st.shortTerm.entries);
  r = runMemoryAction(mfile, { action: 'consolidate', title: '第一夜', summary: '玩家与守夜人交谈并完成任务', kind: 'chapter' }, { world: 'W' });
  check('consolidate moves short buffer into medium summary', r.consumed === 3 && r.stats.short === 0 && r.stats.medium === 2 && r.medium.kind === 'chapter' && r.medium.source === 'short-term', r.medium);
  err = null;
  try { runMemoryAction(mfile, { action: 'consolidate', title: 'x', summary: 'y' }, { world: 'W' }); } catch (e) { err = e; }
  check('consolidate on empty short buffer is rejected', !!err && /empty/.test(err.message), err && err.message);
  r = runMemoryAction(mfile, { action: 'list_long', kind: 'character', query: '锚点' }, { world: 'W' });
  check('list_long filters by kind and query', r.entries.length === 1 && r.entries[0].id === gid, r.entries);
  r = runMemoryAction(mfile, { action: 'update', id: gid, importance: 0.95, keys: ['拉普拉斯', '锚点', '计划'] }, { world: 'W' });
  check('update modifies long entry', r.entry.importance === 0.95 && r.entry.keys.length === 3, r.entry);
  r = runMemoryAction(mfile, { action: 'set_status', id: pendingId, status: 'active' }, { world: 'W' });
  check('set_status promotes pending to active', r.entry.status === 'active', r.entry.status);
  r = runMemoryAction(mfile, { action: 'remove', id: pendingId }, { world: 'W' });
  check('remove archives long entry', r.removed.id === pendingId && r.stats.long === 3 && r.stats.archive.long === 1, r.stats);
  r = runMemoryAction(mfile, { action: 'rollback', steps: 1 }, { world: 'W' });
  check('rollback restores removed entry', r.stats.long === 4 && r.rolledBack === 1, r.stats);
  r = runMemoryAction(mfile, { action: 'clear', layer: 'medium' }, { world: 'W' });
  check('clear medium moves entries to archive', r.cleared.medium === 2 && r.stats.medium === 0 && r.stats.archive.medium === 2, r.cleared);
  r = runMemoryAction(mfile, { action: 'rollback', steps: 1 }, { world: 'W' });
  check('rollback restores cleared medium layer', r.stats.medium === 2, r.stats);
  r = runMemoryAction(mfile, { action: 'compact' }, { world: 'W' });
  check('compact trims archive', r.ok === true && typeof r.archiveTrimmed === 'number', r.archiveTrimmed);
  st = loadMemory(mfile);
  const promptText = memoryPromptSummary(st);
  check('memoryPromptSummary renders header and counts', promptText.includes('【记忆神殿（R38）】') && promptText.includes('长期 4 条') && promptText.includes('storyweaver_memory'), promptText);
  const pMem = buildPrompt([], {}, {}, '', 'codex block', 'memory block here');
  check('buildPrompt renders memory section', pMem.includes('memory block here') && pMem.includes('storyweaver_memory'), pMem.includes('memory block here'));
  fs.writeFileSync(mfile, '{bad json');
  err = null;
  try { loadMemory(mfile); } catch (e) { err = e; }
  check('corrupt memory store fails loudly', !!err && /not valid JSON/.test(err.message), err && err.message);
  check('memory store does not touch codex.json', !fs.existsSync(path.join(path.dirname(mfile), 'codex.json')));
  fs.rmSync(memTmp, { recursive: true, force: true });
  const stM = { lastSeq: 0, sessionId: null, world: 'MemWorld', wokenQuestKeys: [], lastWakeMs: 0 };
  mod.state.world = 'MemWorld'; mod.state.latestSeq = 1;
  mod.events = [{ seq: 1, type: 'player_join', data: { player: 'M' } }]; mod.nextSeq = 2;
  const cM = makeClient();
  const rM = await wakeOnce({ state: stM, modUrl, token: mod.token, client: cM, wakeTypes: ['player_join'], log: false, now: 8_000_000, minWakeIntervalMs: 0, policy: { learningEnabled: true }, memoryProvider: () => 'MEMORY-PROVIDER-TEXT' });
  check('wakeOnce passes memoryProvider text into prompt', rM.woke === true && cM.prompts[0].text.includes('MEMORY-PROVIDER-TEXT'), cM.prompts[0]?.text?.slice(0, 300));
}

// R39 worldbook-style retrieval (lib/recall.js)
{
  const codex = {
    built: true, world: 'RW',
    worldbook: { entries: [
      { id: 'e1', name: '拉普拉斯', type: 'character', keys: ['拉普拉斯'], text: '锚点计划的主持者', sources: ['chapter:AAA'], constant: false, enabled: true, priority: 0, spoiler: { requires: ['Q1'] } },
      { id: 'e2', name: '北极基地', type: 'place', keys: ['北极', '基地'], text: '雪原上的前哨站', sources: ['chapter:BBB'], constant: true, enabled: true, priority: 1, spoiler: { requires: [] } },
      { id: 'e3', name: '地底实验室', type: 'place', keys: ['拉普拉斯', '实验室'], text: '隐藏区域', sources: ['chapter:CCC'], constant: false, enabled: true, priority: 0, spoiler: { requires: ['Q2'] } },
      { id: 'e4', name: '废弃草稿', type: 'concept', keys: ['拉普拉斯'], text: 'disabled entry', enabled: false, constant: true, spoiler: { requires: [] } },
    ] },
    storybook: { mainline: [{}], sideline: [{}, {}], tutorial: [{}] },
  };
  const memory = {
    world: 'RW',
    longTerm: { entries: [
      { id: 'g1', kind: 'character', name: '拉普拉斯', text: 'AI 记忆中的拉普拉斯', keys: ['拉普拉斯'], status: 'active', importance: 0.9, confidence: 0.9, sources: ['e1'] },
      { id: 'g2', kind: 'fact', name: '', text: '拉普拉斯的隐藏事实', keys: ['拉普拉斯'], status: 'pending', importance: 0.9, confidence: 0.9, sources: ['x'] },
      { id: 'g3', kind: 'fact', name: '', text: '无关键词但重要', keys: [], status: 'active', importance: 0.8, confidence: 0.8, sources: ['y'] },
    ] },
    mediumTerm: { entries: [{ id: 'm1', kind: 'chapter', title: '第一夜', summary: '玩家与拉普拉斯交谈', refs: ['chapter:AAA'], importance: 0.8, source: 'ai' }] },
    shortTerm: { entries: [{ id: 's1', type: 'dialogue', text: 'Dev：拉普拉斯是谁', source: 'waker' }] },
  };
  const unlocked = new Set(['Q1']);
  const r = recall({ codex, memory, query: '拉普拉斯', unlocked, world: 'RW', limit: 10 });
  const wbNames = r.worldbook.map((w) => w.name);
  check('recall unlocks visible worldbook and drops locked/disabled', wbNames.includes('拉普拉斯') && wbNames.includes('北极基地') && !wbNames.includes('地底实验室') && !wbNames.includes('废弃草稿'), wbNames);
  check('recall counts locked entries', r.counts.entriesTotal === 4 && r.counts.lockedWorldbook === 1 && r.counts.constantEntries === 1, r.counts);
  check('recall labels origin and spoiler state', r.worldbook.some((w) => w.label.includes('作者世界书') && w.label.includes('已解锁')) && r.worldbook.some((w) => w.label.includes('常驻/无前置')), r.worldbook.map((w) => w.label));
  const memIds = r.memories.map((m) => m.id);
  check('recall injects active AI memories and excludes pending', memIds.includes('g1') && memIds.includes('m1') && memIds.includes('s1') && !memIds.includes('g2') && !memIds.includes('g3'), memIds);
  check('recall labels AI memory origin and layer', r.memories.some((m) => m.label.includes('AI 记忆') && m.label.includes('长期/character')) && r.memories.some((m) => m.label.includes('中期/chapter')) && r.memories.some((m) => m.label.includes('短期/dialogue')), r.memories.map((m) => m.label));
  check('recall text has header, overview and read-only/AI sections', r.text.includes('【检索注入（R39）】') && r.text.includes('1 主线 / 2 支线 / 1 教程') && r.text.includes('【作者世界书 / 剧情书 · 只读】') && r.text.includes('【AI 记忆 · 仅 active/近期】') && r.text.includes('已解锁 1 题'), r.text.slice(0, 300));
  check('recall text includes unlocked entry and omits locked text', r.text.includes('锚点计划的主持者') && r.text.includes('AI 记忆中的拉普拉斯') && !r.text.includes('隐藏区域') && !r.text.includes('拉普拉斯的隐藏事实'), r.text);
  const rNoQ = recall({ codex, memory, query: '', unlocked, world: 'RW' });
  check('recall without query keeps constants and high-importance memories', rNoQ.worldbook.some((w) => w.name === '北极基地') && !rNoQ.worldbook.some((w) => w.name === '拉普拉斯') && rNoQ.memories.some((m) => m.id === 'g3') && rNoQ.memories.some((m) => m.id === 'g1') && !rNoQ.memories.some((m) => m.id === 'g2'), { wb: rNoQ.worldbook.map((w) => w.name), mem: rNoQ.memories.map((m) => m.id) });
  const rLocked = recall({ codex, memory, query: '拉普拉斯', unlocked: new Set(), world: 'RW' });
  check('recall with nothing unlocked reclaims locked worldbook', !rLocked.worldbook.some((w) => w.name === '拉普拉斯') && rLocked.counts.lockedWorldbook === 2 && rLocked.unlockedCount === 0 && rLocked.text.includes('已解锁 0 题'), { wb: rLocked.worldbook.map((w) => w.name), c: rLocked.counts });
  const big = { built: true, world: 'RW', worldbook: { entries: Array.from({ length: 10 }, (_, i) => ({ id: 'b' + i, name: '长条目' + i, type: 'concept', keys: ['大'], text: '很长的文本'.repeat(120), sources: ['s'], constant: true, enabled: true, spoiler: { requires: [] } })) }, storybook: { mainline: [], sideline: [], tutorial: [] } };
  const rSmall = recall({ codex: big, memory: null, query: '大', unlocked: new Set(), world: 'RW', budget: 300 });
  check('recall trims entries by character budget', rSmall.counts.truncatedWorldbook > 0 && rSmall.worldbook.length < 10 && rSmall.budget === 300, { c: rSmall.counts, n: rSmall.worldbook.length });
  const rNoWb = recall({ codex, memory, query: '拉普拉斯', unlocked, world: 'RW', includeWorldbook: false, includeMemory: false });
  check('recall can exclude worldbook or memory sections', rNoWb.worldbook.length === 0 && rNoWb.memories.length === 0 && rNoWb.counts.worldbookCandidates === 0, { w: rNoWb.worldbook.length, m: rNoWb.memories.length });
  const rLimit = recall({ codex, memory, query: '拉普拉斯', unlocked, world: 'RW', limit: 1 });
  check('recall respects result limit', rLimit.worldbook.length <= 1 && rLimit.memories.length <= 1, { w: rLimit.worldbook.length, m: rLimit.memories.length });
  check('recall returns tokens for CJK queries', contextTokens('拉普拉斯').tokens.includes('拉普拉斯') && contextTokens('拉普拉斯').tokens.includes('拉普'), contextTokens('拉普拉斯').tokens);
  check('recallText returns rendered text', recallText({ codex, memory, query: '拉普拉斯', unlocked, world: 'RW' }).includes('【检索注入（R39）】'));
  const pRec = buildPrompt([], {}, {}, '', 'codex block', 'memory block here', 'recall block here');
  check('buildPrompt renders recall section', pRec.includes('recall block here') && pRec.includes('【检索注入'), pRec.includes('recall block here'));
  const stR = { lastSeq: 0, sessionId: null, world: 'RecWorld', wokenQuestKeys: [], lastWakeMs: 0 };
  mod.state.world = 'RecWorld'; mod.state.latestSeq = 2;
  mod.events = [{ seq: 2, type: 'player_join', data: { player: 'R' } }]; mod.nextSeq = 3;
  const cR = makeClient();
  const rR = await wakeOnce({ state: stR, modUrl, token: mod.token, client: cR, wakeTypes: ['player_join'], log: false, now: 9_000_000, minWakeIntervalMs: 0, policy: { learningEnabled: true }, recallProvider: () => 'RECALL-PROVIDER-TEXT' });
  check('wakeOnce passes recallProvider text into prompt', rR.woke === true && cR.prompts[0].text.includes('RECALL-PROVIDER-TEXT'), cR.prompts[0]?.text?.slice(0, 300));
}

// R41 seven role cards, style gate + spoiler gate + prompt role section
{
  const { ROLES, DEFAULT_ROLE, findRole, roleSummaries } = await import('../lib/roles.js');
  const { validateStyleText, validateChapterStyle, validateSpoilers, buildSpoilerTerms } = await import('../lib/stylegate.js');
  check('R41/R48 8 role cards with expected ids', ROLES.length === 8 && ['firekeeper', 'hearth', 'watcher', 'hardcore', 'webnovel', 'dev', 'blank', 'chuangge'].every((id) => findRole(id)), ROLES.map((r) => r.id));
  check('default role is dark-souls-3 firekeeper, not abstract', DEFAULT_ROLE === 'firekeeper' && /黑暗之魂3/.test(findRole('firekeeper').source || '') && !/抽象派/.test(findRole('firekeeper').persona), findRole('firekeeper').source);
  check('role cards carry 3 examples and 3 audition lines', ROLES.every((r) => r.audition.length === 3 && r.positive.length === 3 && r.negative.length === 3 && r.description));
  check('role summaries expose public fields', roleSummaries().length === 8 && roleSummaries().every((x) => x.id && x.name && x.audition.length === 3));
  const fs = validateStyleText('您回来了。……火还亮着，要不要歇息片刻？', { roleId: 'firekeeper', kind: 'say' });
  check('firekeeper style accepts quiet line', fs.ok === true, fs.issues);
  const long = validateStyleText('这'.repeat(130) + '。', { roleId: 'firekeeper', kind: 'say' });
  check('firekeeper style rejects line over limit', long.ok === false && long.issues.some((i) => i.rule === 'length'), long.issues);
  const ex = validateStyleText('火亮了！', { roleId: 'hardcore', kind: 'say' });
  check('hardcore style rejects exclamation mark', ex.ok === false && ex.issues.some((i) => i.rule === 'exclamation'), ex.issues);
  const cl = validateStyleText('作为AI，我将带你冒险。', { roleId: 'hearth', kind: 'say' });
  check('style gate rejects template cliches', cl.ok === false && cl.issues.some((i) => i.rule === 'cliches'), cl.issues);
  const rep = validateStyleText('火还亮着。……火还亮着。', { roleId: 'firekeeper', kind: 'say' });
  check('style gate rejects repeated sentences and recent lines', rep.ok === false && rep.issues.some((i) => i.rule === 'repetition') && validateStyleText('晚上好。', { roleId: 'firekeeper', kind: 'say', recent: ['晚上好。'] }).ok === false, rep.issues);
  check('dev role bypasses style gate', validateStyleText('作为AI ' + 'x'.repeat(100), { roleId: 'dev', kind: 'say' }).ok === true);
  check('blank role accepts any quiet line', validateStyleText('你来了。', { roleId: 'blank', kind: 'say' }).ok === true);
  // R48: 创哥 card (wild but bounded) + firekeeper prompt rework + 理赔 option + prompt rules.
  const cgRole = findRole('chuangge');
  check('R48 chuangge card is wild yet bounded', cgRole && cgRole.style.gate === true && cgRole.style.cliches === false && cgRole.style.maxExclamations === 20 && cgRole.style.maxChars === 420 && validateStyleText('兄弟，这波直接起飞！！', { roleId: 'chuangge', kind: 'say' }).ok === true && validateStyleText('这'.repeat(500) + '。', { roleId: 'chuangge', kind: 'say' }).ok === false, cgRole && cgRole.style);
  const fkCard = findRole('firekeeper');
  check('R48 firekeeper prompt avoids repeated ellipsis and mentions it', /省略号/.test(fkCard.persona) && fkCard.positive.every((x) => !x.includes('……')) && fkCard.audition.every((x) => !x.includes('……')), fkCard.positive);
  const claimItem = (await import('../lib/catalog.js')).catalogItem('rewardRulePreset');
  check('R48 claim reward scale is selectable as 理赔', claimItem.options.some((o) => o.value === 'claim' && o.label === '理赔'), claimItem.options);
  const pClaim = buildPrompt([{ seq: 1, type: 'player_join', data: { player: 'Dev' } }], { language: 'zh_cn', channels: ['chat'] }, { learningEnabled: false, styleRole: 'chuangge', rewardRulePreset: 'claim' });
  check('R51 prompt includes 理赔 scale (safe caps), dev-item rule and next-step broadcast rule', pClaim.includes('理赔') && pClaim.includes('总量不超过 4096') && pClaim.includes('单份物品最多 128') && pClaim.includes('下一步任务建议') && pClaim.includes('不剧透') && pClaim.includes('创哥') && pClaim.includes('开发中/占位/未翻译物品'), pClaim.includes('理赔'));
  const guideR48 = (await import('../lib/ftbguide.js')).FTB_GUIDE || (await import('../lib/ftbguide.js')).GUIDE || '';
  check('R48 ftb guide documents claim reward scale and next-step advice', guideR48.includes('claim（理赔）') && guideR48.includes('下一步任务建议'), guideR48.length);
  const ch = validateChapterStyle({ title: '第一夜', quests: [{ title: '拾柴', description: '去林子里拾些柴。', tasks: [{ title: '木柴' }] }] }, { roleId: 'watcher' });
  check('chapter style accepts valid watcher chapter', ch.ok === true, ch.issues);
  const chBad = validateChapterStyle({ title: '作为AI的第一夜！', quests: [] }, { roleId: 'hardcore' });
  check('chapter style rejects cliche and exclamation', chBad.ok === false && chBad.issues.some((i) => i.rule === 'exclamation') && chBad.issues.some((i) => i.rule === 'cliches'), chBad.issues);
  const codexR = {
    worldbook: { entries: [
      { name: '拉普拉斯', type: 'character', keys: ['拉普拉斯', '锚点'], enabled: true, constant: true, spoiler: { requires: [] } },
      { name: '地底实验室', type: 'place', keys: ['地底'], enabled: true, constant: false, spoiler: { requires: ['Q2'] } },
    ] },
    storybook: { mainline: [{ title: '终局之门', keyNodes: ['Q3'] }], sideline: [], tutorial: [] },
  };
  const unlockedR = new Set(['Q1']);
  const terms = buildSpoilerTerms(codexR, unlockedR);
  check('spoiler terms include locked names/keys and storybook titles', terms.some((t) => t.term === '地底实验室') && terms.some((t) => t.term === '终局之门') && !terms.some((t) => t.term === '拉普拉斯'), terms.map((t) => t.term));
  const sp = validateSpoilers('你将进入地底实验室。', { codex: codexR, unlocked: unlockedR });
  check('spoiler gate rejects locked worldbook mention', sp.ok === false && sp.issues.some((i) => i.rule === 'spoiler') && sp.issues[0].reason.includes('地底实验室'), sp.issues);
  const sp2 = validateSpoilers('我们正前往终局之门。', { codex: codexR, unlocked: unlockedR });
  check('spoiler gate rejects locked storybook title', sp2.ok === false && sp2.issues[0].reason.includes('终局之门'), sp2.issues);
  check('spoiler gate allows unlocked known terms', validateSpoilers('拉普拉斯在等我们。', { codex: codexR, unlocked: unlockedR }).ok === true);
  const stG = { lastSeq: 0, sessionId: null, world: 'R41World', wokenQuestKeys: [], lastWakeMs: 0 };
  mod.state.world = 'R41World'; mod.state.latestSeq = 3;
  mod.events = [{ seq: 3, type: 'player_join', data: { player: 'R' } }]; mod.nextSeq = 4;
  const cG = makeClient();
  const rG = await wakeOnce({ state: stG, modUrl, token: mod.token, client: cG, wakeTypes: ['player_join'], log: false, now: 10_000_000, minWakeIntervalMs: 0, policy: { learningEnabled: true, styleRole: 'webnovel', persona: '少用语气词' } });
  check('buildPrompt includes role card and persona for selected role', rG.woke === true && cG.prompts[0].text.includes('【角色卡（R41）】') && cG.prompts[0].text.includes('网文系统风') && cG.prompts[0].text.includes('少用语气词') && cG.prompts[0].text.includes('剧透门'), cG.prompts[0]?.text?.slice(0, 400));
}

// R42: shared player-facing catalog + scope switches in the waker prompt
{
  const { CATALOG, catalogFor, catalogDefaults, catalogItem } = await import('../lib/catalog.js');
  const { ROLES } = await import('../lib/roles.js');
  check('R42/R49/R50 catalog has nine player-facing categories', CATALOG.length === 9 && CATALOG.map((c) => c.id).join(',') === 'connection,role,voice,writing,commands,pack,narration,memory,advanced', CATALOG.map((c) => c.id));
  const flat = CATALOG.flatMap((c) => c.items);
  const keys = flat.map((it) => it.key);
  check('R42 catalog keys are unique and every item has label/desc', new Set(keys).size === keys.length && flat.every((it) => it.label && it.desc && it.surface), { n: keys.length });
  check('R42 catalog covers all plugin defaults', Object.keys(catalogDefaults('plugin')).every((k) => keys.includes(k)) && catalogDefaults('plugin').writeAiChapters === true && catalogDefaults('plugin').appendAuthorMain === true && catalogDefaults('plugin').appendAuthorSide === true && catalogDefaults('plugin').mapViewEnabled === true && catalogDefaults('plugin').loreStrictness === 'standard', catalogDefaults('plugin'));
  check('R42/R51 catalog covers mod surface defaults incl. events/rewards/chat/maxTotalItemCount', ['settings.narration', 'settings.language', 'settings.channels', 'narration.cooldownSeconds', 'narration.maxPerMinute', 'chat.responseMode', 'chat.triggerPrefix', 'chat.ignoredPlayers', 'events.chat', 'events.player_join', 'events.block_break', 'events.sampleWindowSeconds', 'rewards.maxPerQuest', 'rewards.maxItemCount', 'rewards.maxXp', 'rewards.maxXpLevels', 'rewards.maxRandomBonus', 'rewards.maxTotalItemCount', 'rewards.autoclaimDefault', 'rewards.itemWhitelist', 'rewards.itemBlacklist', 'ftb.writePermission'].every((k) => catalogDefaults('mod')[k] !== undefined), catalogDefaults('mod'));
  check('R42 role catalog options match the eight role cards', JSON.stringify(catalogItem('styleRole').options.map((o) => o.value)) === JSON.stringify(ROLES.map((r) => r.id)));
  check('R42 two surfaces keep their own item lists', catalogFor('plugin').every((c) => c.items.every((it) => it.surface === 'plugin')) && catalogFor('mod').every((c) => c.items.every((it) => it.surface === 'mod')));
  const pScope = buildPrompt([{ seq: 1, type: 'player_join', data: { player: 'Dev' } }], { language: 'zh_cn', channels: ['chat'] }, { learningEnabled: false, styleRole: 'dev', writeAiChapters: false, appendAuthorMain: false, mapViewEnabled: false, loreStrictness: 'strict', appendRewardsEnabled: false });
  check('R42 prompt renders scope switches', pScope.includes('【写作范围与尊重整合包（R42）】') && pScope.includes('AI 自写支线章节：关闭') && pScope.includes('作者主线章节追加节点：关闭') && pScope.includes('作者支线/教程章节追加节点：开启') && pScope.includes('地图查看：关闭') && pScope.includes('考据严格度：严格') && pScope.includes('appendRewardsEnabled=false'), pScope.slice(0, 800));
  const pScopeDefault = buildPrompt([{ seq: 1, type: 'player_join', data: { player: 'Dev' } }], { language: 'zh_cn', channels: ['chat'] }, { learningEnabled: false, styleRole: 'dev' });
  check('R42 prompt defaults keep all writing scopes open', pScopeDefault.includes('AI 自写支线章节：开启') && pScopeDefault.includes('地图查看：开启') && pScopeDefault.includes('考据严格度：标准'), pScopeDefault.slice(0, 800));
  const stS = { lastSeq: 0, sessionId: null, world: 'R42World', wokenQuestKeys: [], lastWakeMs: 0 };
  mod.state.world = 'R42World'; mod.state.latestSeq = 5;
  mod.events = [{ seq: 5, type: 'player_join', data: { player: 'R' } }]; mod.nextSeq = 6;
  const cS = makeClient();
  const rS = await wakeOnce({ state: stS, modUrl, token: mod.token, client: cS, wakeTypes: ['player_join'], log: false, now: 20_000_000, minWakeIntervalMs: 0, policy: { learningEnabled: false, writeAiChapters: false, mapViewEnabled: false, loreStrictness: 'strict' } });
  check('wakeOnce passes R42 scope policy into the prompt', rS.woke === true && cS.prompts[0].text.includes('AI 自写支线章节：关闭') && cS.prompts[0].text.includes('地图查看：关闭'), cS.prompts[0]?.text?.slice(0, 400));
}

// R43: memory admin actions used by the manage panel (edit / status / remove / clear / rollback / compact / migrate)
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-r43-'));
  const file = path.join(tmp, 'memory.json');
  const world = 'R43World';
  runMemoryAction(file, { action: 'add_short', text: '炉火边的第一夜，玩家在门口点起了灯。', type: 'dialogue' }, { world, now: 1000 });
  const added = runMemoryAction(file, { action: 'add_long', kind: 'fact', name: '守夜约定', text: '每晚守夜人会添一次柴。', keys: ['守夜', '约定'] }, { world, now: 2000 });
  const id = added.entry && added.entry.id;
  check('R43 add_long creates an active long-term memory', !!id && added.entry.status === 'active', added);
  runMemoryAction(file, { action: 'update', id, text: '每晚守夜人会添一次柴，并在炉边留一盏灯。' }, { world, now: 3000 });
  check('R43 memory update edits long text', loadMemory(file).longTerm.entries[0].text.includes('一盏灯'));
  runMemoryAction(file, { action: 'set_status', id, status: 'disabled' }, { world, now: 4000 });
  check('R43 memory set_status disables the entry', loadMemory(file).longTerm.entries[0].status === 'disabled');
  runMemoryAction(file, { action: 'rollback', steps: 1 }, { world, now: 5000 });
  check('R43 memory rollback restores active status', loadMemory(file).longTerm.entries[0].status === 'active');
  runMemoryAction(file, { action: 'remove', id }, { world, now: 6000 });
  check('R43 memory remove drops the entry', loadMemory(file).longTerm.entries.length === 0);
  runMemoryAction(file, { action: 'rollback', steps: 1 }, { world, now: 7000 });
  check('R43 memory rollback restores removed entry', loadMemory(file).longTerm.entries.length === 1 && loadMemory(file).longTerm.entries[0].id === id);
  runMemoryAction(file, { action: 'clear', layer: 'short' }, { world, now: 8000 });
  check('R43 memory clear short empties short layer', loadMemory(file).shortTerm.entries.length === 0);
  runMemoryAction(file, { action: 'rollback', steps: 1 }, { world, now: 9000 });
  check('R43 memory rollback restores short layer', loadMemory(file).shortTerm.entries.length === 1);
  const compacted = runMemoryAction(file, { action: 'compact' }, { world, now: 10000 });
  check('R43 memory compact returns stats', compacted.ok === true && compacted.stats != null);
  const migrated = runMemoryAction(file, { action: 'migrate' }, { world, now: 11000 });
  check('R43 memory migrate is idempotent without legacy files', migrated.ok === true && migrated.report.learningsAdded === 0 && migrated.report.storyAdded === 0, migrated.report);
  fs.rmSync(tmp, { recursive: true, force: true });
}


// R46: API mode (OpenAI-compatible host, multi-turn tool loop, limits, humanized errors, no key echo)
{
  const { createApiClient, testApiConnection, humanizeApiError, normalizeApiBaseUrl } = await import('../lib/api-host.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-r46-'));
  const mock = { mode: 'script', requests: [] };
  const mockServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.method !== 'POST' || !req.url.endsWith('/chat/completions')) {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end('{}');
        return;
      }
      let parsed = {};
      try { parsed = JSON.parse(body); } catch { parsed = {}; }
      mock.requests.push({ url: req.url, auth: req.headers.authorization || '', body: parsed });
      const auth = String(req.headers.authorization || '');
      if (mock.mode === '401' || !auth.startsWith('Bearer ')) {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Incorrect API key provided: ' + auth.replace(/^Bearer\s+/i, '') } }));
        return;
      }
      if (mock.mode === '429') {
        res.writeHead(429, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'rate limit exceeded' } }));
        return;
      }
      if (mock.mode === '500') {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end('{"error":{"message":"upstream exploded"}}');
        return;
      }
      if (mock.mode === '404') {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end('{"error":{"message":"model not found"}}');
        return;
      }
      if (mock.mode === 'badjson') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('not json');
        return;
      }
      if (mock.mode === 'hang') {
        setTimeout(() => { try { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); } catch { /* test over */ } }, 1700);
        return;
      }
      const msgs = Array.isArray(parsed.messages) ? parsed.messages : [];
      const hasTool = msgs.some((m) => m.role === 'tool');
      res.writeHead(200, { 'content-type': 'application/json' });
      if (mock.mode === 'script' && !hasTool) {
        res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '', tool_calls: [{ id: 'call_say_1', type: 'function', function: { name: 'storyweaver_say', arguments: '{"message":"火还亮着。"}' } }] } }] }));
      } else if (mock.mode === 'loop') {
        res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '', tool_calls: [{ id: 'call_loop_' + msgs.length, type: 'function', function: { name: 'storyweaver_say', arguments: '{"message":"又一句"}' } }] } }] }));
      } else {
        res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: mock.mode === 'script' ? '已播报。' : 'OK' } }] }));
      }
    });
  });
  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const mockBase = 'http://127.0.0.1:' + mockServer.address().port + '/v1';
  const apiTools = [{ name: 'storyweaver_say', description: 'say', parameters: { type: 'object', properties: { message: { type: 'string' } } } }];
  const calls = [];
  const executeTool = async (name, args) => { calls.push({ name, args }); return JSON.stringify({ ok: true, delivered: 1 }); };
  const makeApi = (over = {}) => createApiClient(Object.assign({ baseUrl: mockBase, apiKey: 'sk-test-r46', model: 'mock-model', maxSteps: 5, tools: apiTools, executeTool, stateDir: tmp }, over));

  calls.length = 0; mock.requests.length = 0; mock.mode = 'script';
  const api = makeApi();
  const sid = await api.createSession({ cwd: '/tmp', agentPreset: 'storyweaver' });
  const r1 = await api.promptSession(sid, '系统提示：把火点起来。');
  check('R46 API host runs a tool-call turn and returns the final answer', r1.ok === true && r1.steps === 2 && r1.toolCalls === 1 && r1.lastAssistant === '已播报。', r1);
  check('R46 API host executes the requested storyweaver tool with parsed args', calls.length === 1 && calls[0].name === 'storyweaver_say' && calls[0].args.message === '火还亮着。', calls);
  check('R46 API request carries Bearer key, model, tools and the system prompt', mock.requests.length === 2 && mock.requests[0].auth === 'Bearer sk-test-r46' && mock.requests[0].url === '/v1/chat/completions' && mock.requests[0].body.model === 'mock-model' && mock.requests[0].body.tools[0].function.name === 'storyweaver_say' && mock.requests[0].body.messages[0].content === '系统提示：把火点起来。', mock.requests[0]);
  check('R46 API transcript and summary files are named api-* and omit the API key', path.basename(r1.recordFile).startsWith('api-') && fs.existsSync(r1.recordFile) && fs.existsSync(r1.summaryFile) && path.basename(r1.summaryFile).startsWith('api-') && !fs.readFileSync(r1.recordFile, 'utf8').includes('sk-test-r46') && !fs.readFileSync(r1.summaryFile, 'utf8').includes('sk-test-r46') && fs.readFileSync(r1.recordFile, 'utf8').includes('火还亮着'), { rec: r1.recordFile, sum: r1.summaryFile });
  const sum1 = JSON.parse(fs.readFileSync(r1.summaryFile, 'utf8'));
  check('R46 API summary records wake count, steps and tool count', sum1.sessionId === sid && sum1.wakes === 1 && sum1.lastWake.steps === 2 && sum1.lastWake.toolCalls === 1 && sum1.model === 'mock-model', sum1);
  const r2 = await api.promptSession(sid, '第二轮唤醒。');
  const sum2 = JSON.parse(fs.readFileSync(r1.summaryFile, 'utf8'));
  check('R46 API summary accumulates wake count', r2.ok === true && sum2.wakes === 2 && sum2.sessionId === sid, sum2);

  calls.length = 0; mock.requests.length = 0; mock.mode = 'loop';
  const limited = await makeApi({ maxSteps: 2 }).promptSession('api-limit-test', '无限工具调用。');
  check('R46 API host stops at the step limit and reports limitReached', limited.ok === true && limited.steps === 2 && limited.limitReached === true && mock.requests.length === 2 && limited.toolCalls === 1, limited);

  mock.mode = 'hang';
  let timeoutErr = null;
  try { await makeApi({ maxSteps: 1, timeoutMs: 1000 }).promptSession('api-timeout-test', '超时测试。'); } catch (e) { timeoutErr = e; }
  check('R46 API host turns a timeout into a humanized Chinese error', timeoutErr != null && timeoutErr.code === 'timeout' && /API 请求超时/.test(timeoutErr.message) && /秒/.test(timeoutErr.message), timeoutErr && timeoutErr.message);

  mock.mode = 'simple';
  const missing = await testApiConnection({ baseUrl: mockBase, apiKey: '', model: 'mock-model' });
  check('R46 API test connection reports missing key in plain language', missing.ok === false && /还没有填写 API Key/.test(missing.error), missing);
  let noKeyErr = null;
  try { await makeApi({ apiKey: '   ', maxSteps: 1 }).promptSession('api-nokey', 'x'); } catch (e) { noKeyErr = e; }
  check('R46 API host rejects an empty key before any request', noKeyErr != null && noKeyErr.code === 'missing_key' && /还没有填写 API Key/.test(noKeyErr.message), noKeyErr && noKeyErr.message);
  mock.mode = '401';
  const wrong = await testApiConnection({ baseUrl: mockBase, apiKey: 'sk-wrong-r46', model: 'mock-model' });
  check('R46 API test connection reports a wrong key in plain language without echoing it', wrong.ok === false && /API Key 无效或已过期/.test(wrong.error) && !JSON.stringify(wrong).includes('sk-wrong-r46'), wrong);
  let wrongErr = null;
  try { await makeApi({ apiKey: 'sk-wrong-r46', maxSteps: 1 }).promptSession('api-wrong', 'x'); } catch (e) { wrongErr = e; }
  check('R46 API host surfaces 401 without leaking the wrong key', wrongErr != null && /API Key 无效或已过期/.test(wrongErr.message) && !wrongErr.message.includes('sk-wrong-r46'), wrongErr && wrongErr.message);
  for (const [mode, re] of [['429', /请求太频繁|额度用完了/], ['500', /服务端暂时出错/], ['404', /API 地址或模型不存在/]]) {
    mock.mode = mode;
    const t = await testApiConnection({ baseUrl: mockBase, apiKey: 'sk-test-r46', model: 'mock-model' });
    check('R46 API error ' + mode + ' is humanized', t.ok === false && re.test(t.error), t);
  }
  mock.mode = 'simple';
  const good = await testApiConnection({ baseUrl: mockBase, apiKey: 'sk-test-r46', model: 'mock-model' });
  check('R46 API test connection succeeds and never returns the key', good.ok === true && good.reply === 'OK' && good.model === 'mock-model' && good.baseUrl === mockBase && !JSON.stringify(good).includes('sk-test-r46'), good);
  const h = humanizeApiError({ code: 'network', body: 'ECONNREFUSED 127.0.0.1:1234' }, { baseUrl: mockBase });
  check('R46 network failure is humanized with the API address', /连不上 API 服务/.test(h) && h.includes(mockBase), h);
  check('R46 API base URL normalization rejects non-http schemes', normalizeApiBaseUrl('https://api.example.com/v1///') === 'https://api.example.com/v1' && (() => { try { normalizeApiBaseUrl('ftp://x'); return false; } catch { return true; } })());

  let wState = null;
  const apiCalls = [];
  const fakeApi = { async createSession() { return 'api-tick-session'; }, async selectModel() {}, async promptSession(id, text) { apiCalls.push({ id, text, diskWakeMs: wState ? loadState(wState).lastWakeMs : 0 }); } };
  let stopWaker = null;
  mod.state.world = 'R46World'; mod.state.latestSeq = 7;
  mod.events = [{ seq: 7, type: 'player_join', data: { player: 'R' } }]; mod.nextSeq = 8;
  wState = path.join(tmp, 'waker-state.json');
  saveState(wState, { lastSeq: 0, sessionId: null, world: 'R46World', wokenQuestKeys: [], lastWakeMs: 0 });
  try {
    await new Promise((resolve) => {
      stopWaker = startWakerLoop({
        stateFile: wState,
        client: { async createSession() { throw new Error('DSH session must not be used in API mode'); } },
        resolveClient: (cfg) => (cfg.modelSource === 'api' ? fakeApi : { async createSession() { throw new Error('wrong client'); } }),
        cwd: '/tmp',
        getConfig: () => ({ modUrl, token: mod.token, wakerEnabled: true, wakeTypes: ['player_join'], pollMs: 60000, minWakeIntervalMs: 0, modelSource: 'api', learningEnabled: false }),
        log: false, logError: () => {},
      });
      const timer = setInterval(() => {
        const st = loadState(wState);
        if (st.lastSeq >= 7) { clearInterval(timer); resolve(); }
      }, 50);
      setTimeout(() => { clearInterval(timer); resolve(); }, 4000);
    });
  } finally { if (stopWaker) stopWaker(); }
  const stW = loadState(wState);
  check('R46 startWakerLoop uses resolveClient for API mode', apiCalls.length === 1 && apiCalls[0].text.includes('【StoryWeaver 事件】') && stW.lastSeq === 7 && stW.sessionId === 'api-tick-session', { apiCalls: apiCalls.length, lastSeq: stW.lastSeq, sessionId: stW.sessionId });
  check('R46 wake epoch is persisted before the prompt so tools see the new wake', apiCalls[0].diskWakeMs > 0 && stW.lastWakeMs === apiCalls[0].diskWakeMs, { diskWakeMs: apiCalls[0].diskWakeMs, lastWakeMs: stW.lastWakeMs });

  // R49: command mode — default-off catalog, run_command tool, prompt status, /execute hints.
  const CATALOG49 = (await import('../lib/catalog.js')).CATALOG;
  const commandsCat = CATALOG49.find((c) => c.id === 'commands');
  const cmdEnabled = commandsCat && commandsCat.items.find((it) => it.key === 'commands.enabled');
  const cmdWhite = commandsCat && commandsCat.items.find((it) => it.key === 'commands.whitelist');
  const cmdBlack = commandsCat && commandsCat.items.find((it) => it.key === 'commands.blacklist');
  check('R49 catalog exposes command mode default off', !!cmdEnabled && cmdEnabled.surface === 'mod' && cmdEnabled.kind === 'bool' && cmdEnabled.def === false, cmdEnabled);
  check('R49 catalog whitelist defaults empty and blacklist lists dangerous roots', !!cmdWhite && Array.isArray(cmdWhite.def) && cmdWhite.def.length === 0 && !!cmdBlack && Array.isArray(cmdBlack.def) && cmdBlack.def.length === 14 && cmdBlack.def.includes('stop') && cmdBlack.def.includes('op') && cmdBlack.def.includes('ban-ip') && !cmdBlack.def.includes('ftbquests') && !cmdBlack.def.includes('weather'), cmdBlack && cmdBlack.def);
  const runCmdTool = MOD_TOOLS.find((t) => t.name === 'run_command');
  check('R49 run_command tool is exported with a required command arg', !!runCmdTool && runCmdTool.parameters && runCmdTool.parameters.required && runCmdTool.parameters.required.includes('command') && /commands\.blacklist/.test(runCmdTool.description || '') && /refused/.test(runCmdTool.description || ''), runCmdTool && runCmdTool.parameters);
  const cmdHitsR49 = [];
  const cmdMock = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      cmdHitsR49.push({ url: req.url, auth: req.headers.authorization || '', body: body ? JSON.parse(body) : null });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'command mode is disabled (commands.enabled=false)' }));
    });
  });
  await new Promise((r) => cmdMock.listen(0, '127.0.0.1', r));
  let cmdErr = null;
  try {
    await runCmdTool.call({ modUrl: 'http://127.0.0.1:' + cmdMock.address().port, token: 'tok-r49' }, { command: '/weather clear' });
  } catch (e) { cmdErr = e; }
  await new Promise((r) => cmdMock.close(r));
  check('R49 run_command posts to /tool/command and surfaces a refusal', cmdHitsR49.length === 1 && cmdHitsR49[0].url === '/tool/command' && cmdHitsR49[0].auth === 'Bearer tok-r49' && cmdHitsR49[0].body.command === 'weather clear' && cmdErr != null && /command mode is disabled/.test(cmdErr.message), { hits: cmdHitsR49, err: cmdErr && cmdErr.message });
  const cmdEvt = [{ seq: 1, type: 'player_message', data: { player: 'P', message: 'hi' } }];
  const pCmdOn = buildPrompt(cmdEvt, { world: 'W', language: 'zh_cn', channels: ['chat'], commands: { enabled: true, whitelist: ['weather'], blacklist: ['stop'] } }, { styleRole: 'firekeeper' });
  check('R49 prompt announces command mode on with whitelist/blacklist/execute rules', pCmdOn.includes('【指令模式（R49）】') && pCmdOn.includes('已开启') && pCmdOn.includes('storyweaver_run_command') && pCmdOn.includes('weather') && pCmdOn.includes('stop') && pCmdOn.includes('/execute') && pCmdOn.includes('ftbquests'), pCmdOn.includes('【指令模式（R49）】'));
  const pCmdOff = buildPrompt(cmdEvt, { world: 'W', language: 'zh_cn', channels: ['chat'], commands: { enabled: false, whitelist: [], blacklist: ['stop'] } }, { styleRole: 'firekeeper' });
  check('R49 prompt states command mode off by default', pCmdOff.includes('【指令模式（R49）】') && pCmdOff.includes('当前关闭') && pCmdOff.includes('不要调用 storyweaver_run_command'), pCmdOff.includes('不要调用 storyweaver_run_command'));

  // R51: safe reward totals (≤4096 items per quest, XP unchanged) and dev/placeholder item guard.
  const qg51 = await import('../lib/qualitygate.js');
  check('R51 default rules cap total rewarded items at 4096', qg51.DEFAULT_RULES.maxTotalItemCount === 4096 && qg51.DEFAULT_RULES.maxItemCount === 128 && qg51.DEFAULT_RULES.maxXp === 1000 && qg51.DEFAULT_RULES.maxXpLevels === 50, qg51.DEFAULT_RULES);
  check('R51 suspicious item ids are flagged while legit smithing/upgrade templates stay allowed', qg51.isSuspiciousItemId('test:dummy_wand') === true && qg51.isSuspiciousItemId('minecraft:test_item') === true && qg51.isSuspiciousItemId('mod:debug_sword') === true && qg51.isSuspiciousItemId('minecraft:netherite_upgrade_smithing_template') === false && qg51.isSuspiciousItemId('modulargolems:metal_golem_template') === false && qg51.isSuspiciousItemId('minecraft:bread') === false, [qg51.isSuspiciousItemId('minecraft:netherite_upgrade_smithing_template'), qg51.isSuspiciousItemId('modulargolems:metal_golem_template')]);
  const r51rules = { ...qg51.DEFAULT_RULES, maxPerQuest: 32, maxTotalItemCount: 4096 };
  const makeRewards = (n, extraBonus) => Array.from({ length: n }, (_, i) => ({ type: 'item', item: 'minecraft:diamond', count: 128, ...(extraBonus ? { randomBonus: 16 } : {}) }));
  const ok4096 = qg51.validateChapter({ filename: 'r51_total_ok', title: '上限内', quests: [{ title: '满打满算', tasks: [{ type: 'checkmark' }], rewards: makeRewards(32, false) }] }, r51rules);
  check('R51 32 rewards x 128 items = 4096 passes the per-quest total cap', ok4096.ok === true, ok4096.issues);
  const badTotal = qg51.validateChapter({ filename: 'r51_total_bad', title: '超量', quests: [{ title: '炸了', tasks: [{ type: 'checkmark' }], rewards: makeRewards(32, true) }] }, r51rules);
  check('R51 total item count above maxTotalItemCount is rejected', badTotal.ok === false && badTotal.issues.some((i) => /too many total rewarded items \(max 4096 per quest\): 4608/.test(i.reason)), badTotal.issues);
  const badItem = qg51.validateChapter({ filename: 'r51_dev_item', title: '残次品', quests: [{ title: '测试', tasks: [{ type: 'checkmark' }], rewards: [{ type: 'item', item: 'test:dummy_wand', count: 1 }] }] }, r51rules);
  check('R51 dev/placeholder item id is rejected by the quality gate', badItem.ok === false && badItem.issues.some((i) => /looks like a development\/placeholder item: test:dummy_wand/.test(i.reason)), badItem.issues);
  const okTemplate = qg51.validateChapter({ filename: 'r51_legit_template', title: '锻造模板', quests: [{ title: '升级', tasks: [{ type: 'checkmark' }], rewards: [{ type: 'item', item: 'minecraft:netherite_upgrade_smithing_template', count: 1 }] }] }, r51rules);
  check('R51 legit upgrade smithing template is accepted as a reward', okTemplate.ok === true, okTemplate.issues);

  mockServer.closeAllConnections();
  await new Promise((resolve) => mockServer.close(resolve));
  fs.rmSync(tmp, { recursive: true, force: true });
}

server.close();
console.log(`\n${passed} checks passed` + (process.exitCode ? ' (with failures)' : ''));

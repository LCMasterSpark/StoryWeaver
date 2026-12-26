// Self-check for the StoryWeaver bridge (no test framework):
//  1) MCP server round trip against a stub mod HTTP bridge (legacy initialize handshake,
//     discover probe rejected, tools/list, tools/call for every tool, notifications -> 202)
//  2) Event waker round trip against stub mod + stub DSH Web API (cookie, session/create with preset,
//     session/prompt, reuse of the stored sessionId, no wake without new events)
import http from 'node:http';
import { startMcpServer } from './mcp-server.mjs';
import { wakeOnce, buildPrompt, WAKE_TYPES, MIN_WAKE_INTERVAL_MS, loadState, saveState } from './waker.mjs';
import { DshApi } from './dsh-api.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let failed = 0;
function check(name, cond, detail = '') {
  if (cond) console.log('PASS ' + name);
  else { failed++; console.log('FAIL ' + name + (detail ? ' — ' + detail : '')); }
}
const listen = (s) => new Promise((resolve) => s.listen(0, '127.0.0.1', () => resolve(s.address().port)));
function readBody(req) { return new Promise((resolve) => { const c = []; req.on('data', (x) => c.push(x)); req.on('end', () => resolve(Buffer.concat(c).toString('utf8'))); }); }
const json = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

// ---------- stub mod HTTP bridge ----------
const modCalls = [];
let storyBook = { version: 1, worldview: '', tone: '', chapters: [], summaries: [], nextChapterId: 1, lastEventSeq: 3, updatedAt: 0 };
const allEvents = [
  { seq: 1, timeMs: 1, type: 'player_join', data: { player: 'Dev' } },
  { seq: 2, timeMs: 2, type: 'chat', data: { player: 'Dev', message: 'hi' } },
  { seq: 3, timeMs: 3, type: 'quest_completed', data: { player: 'Dev', questId: 2, code: '0000000000000002', title: 'First Fire', chapterId: 1 } },
];
let modState = { world: 'TestWorld', latestSeq: 3, playerCount: 1, dayTime: 42, players: [{ name: 'Dev' }], language: 'zh_cn', channels: ['chat'] };
let modEvents = allEvents;
const modServer = http.createServer(async (req, res) => {
  const body = await readBody(req);
  const url = new URL(req.url, 'http://x');
  modCalls.push({ method: req.method, url: req.url, auth: req.headers.authorization || '', body });
  if (req.headers.authorization !== 'Bearer testtoken') return json(res, 401, { ok: false, error: 'unauthorized' });
  if (req.method === 'GET' && url.pathname === '/state') return json(res, 200, modState);
  if (req.method === 'GET' && url.pathname === '/events') {
    const since = Number(url.searchParams.get('since') || 0);
    const limit = Number(url.searchParams.get('limit') || 100);
    return json(res, 200, { events: modEvents.filter((e) => e.seq > since).slice(0, limit), latestSeq: modState.latestSeq });
  }
  if (req.method === 'POST' && url.pathname === '/tool/say') return json(res, 200, { ok: true, delivered: 1 });
  if (req.method === 'POST' && url.pathname === '/tool/title') return json(res, 200, { ok: true, delivered: 1 });
  if (req.method === 'GET' && url.pathname === '/ftb/chapters') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"ok":true,"chapters":[{"id":1940414554505888877,"code":"0000000000000001","title":"Test Chapter","questCount":1}]}'); }
  if (req.method === 'GET' && url.pathname === '/ftb/quests') return json(res, 200, { ok: true, chapter: url.searchParams.has('chapter') ? Number(url.searchParams.get('chapter')) : null, code: url.searchParams.has('code') ? url.searchParams.get('code') : null, quests: [{ id: 2, code: '0000000000000002', title: 'Test Quest', chapterId: 1, tasks: [{ id: 3, type: 'item', title: 'Logs', maxProgress: 4 }] }] });
  if (req.method === 'GET' && url.pathname === '/ftb/progress') return json(res, 200, { ok: true, player: url.searchParams.get('player') || 'Dev', quests: [{ id: 2, code: '0000000000000002', title: 'Test Quest', chapterId: 1, started: true, completed: false, completionCount: 0, relativeProgress: 50, tasks: [{ id: 3, code: '0000000000000003', title: 'Logs', progress: 2, maxProgress: 4 }] }] });
  if (req.method === 'POST' && url.pathname === '/ftb/chapters') {
    const b = JSON.parse(body || '{}');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(b.filename || '')) return json(res, 400, { ok: false, error: 'filename must match [A-Za-z0-9_-]{1,64}' });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end('{"ok":true,"filename":"' + b.filename + '","path":"chapters/' + b.filename + '.snbt","chapter":{"id":9000000000000000001,"code":"7CE66C50E2840001"},"quests":[{"id":2,"code":"0000000000000002","title":"Test Quest","tasks":[{"id":3,"type":"item"}]}],"reloaded":false}');
  }
  if (req.method === 'POST' && url.pathname === '/ftb/reload') {
    const b = JSON.parse(body || '{}');
    if (b.fail) return json(res, 500, { ok: false, error: 'ftbquests reload failed (result=0, success=false)' });
    return json(res, 200, { ok: true, command: 'ftbquests reload', result: 1, chapters: 2, quests: 5 });
  }
  if (req.method === 'POST' && url.pathname === '/story/reload') return json(res, 200, storyBook);
  if (req.method === 'GET' && url.pathname === '/story') return json(res, 200, storyBook);
  if (req.method === 'POST' && url.pathname === '/story/worldview') {
    const b = JSON.parse(body || '{}');
    storyBook = { ...storyBook, worldview: b.worldview || '', tone: b.tone ?? storyBook.tone };
    return json(res, 200, storyBook);
  }
  if (req.method === 'POST' && url.pathname === '/story/chapter') {
    const b = JSON.parse(body || '{}');
    if (!b.title) return json(res, 400, { ok: false, error: 'missing non-empty string field: title' });
    const chapters = storyBook.chapters.map((c) => c.status === 'active' ? { ...c, status: 'finished' } : c);
    chapters.push({ id: storyBook.nextChapterId, title: b.title, summary: b.summary || '', status: 'active', openedAtMs: 7 });
    storyBook = { ...storyBook, chapters, nextChapterId: storyBook.nextChapterId + 1 };
    return json(res, 200, storyBook);
  }
  if (req.method === 'POST' && url.pathname === '/story/summary') {
    const b = JSON.parse(body || '{}');
    if (!b.text) return json(res, 400, { ok: false, error: 'missing non-empty string field: text' });
    storyBook = { ...storyBook, summaries: [...storyBook.summaries, { timeMs: 9, text: b.text }] };
    return json(res, 200, storyBook);
  }
  return json(res, 404, { ok: false, error: 'not found' });
});
const modPort = await listen(modServer);
const modUrl = 'http://127.0.0.1:' + modPort;

// ---------- MCP server ----------
const tmpRun = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-test-run-'));
const liveStory = path.join(tmpRun, 'saves', 'TestWorld', 'storyweaver', 'story.json');
const liveQuests = path.join(tmpRun, 'config', 'ftbquests', 'quests');
const liveConfig = path.join(tmpRun, 'config', 'storyweaver-common.toml');
fs.mkdirSync(path.dirname(liveStory), { recursive: true });
fs.writeFileSync(liveStory, JSON.stringify({ version: 1, worldview: 'original world', tone: '', chapters: [], summaries: [], nextChapterId: 1, lastEventSeq: 0, updatedAt: 0 }));
fs.mkdirSync(path.join(liveQuests, 'chapters'), { recursive: true });
fs.writeFileSync(path.join(liveQuests, 'chapters', 'orig.snbt'), '{orig:1}\n');
fs.writeFileSync(path.join(liveQuests, 'data.snbt'), '{version:13}\n');
fs.writeFileSync(liveConfig, 'token = "testtoken"\n');
const mcp = await startMcpServer({ port: 0, modUrl, token: 'testtoken', snapshotRoot: path.join(tmpRun, '.snapshots'), runDir: tmpRun });
const mcpUrl = 'http://127.0.0.1:' + mcp.port + '/mcp';
async function rpc(body) {
  const res = await fetch(mcpUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, text, json: text ? JSON.parse(text) : null };
}
const id = () => Math.floor(Math.random() * 1e9);

const discover = await rpc({ jsonrpc: '2.0', id: id(), method: 'server/discover', params: {} });
check('discover probe answered with JSON-RPC -32601', discover.status === 200 && discover.json?.error?.code === -32601, discover.text);

const init = await rpc({ jsonrpc: '2.0', id: id(), method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'bridge-test', version: '1.0.0' } } });
check('initialize negotiates protocol + advertises tools', init.json?.result?.protocolVersion === '2025-11-25' && init.json?.result?.capabilities?.tools !== undefined, init.text);

const note = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
check('notification gets 202 with empty body', note.status === 202 && note.text === '', note.status + ' ' + note.text);

const listed = await rpc({ jsonrpc: '2.0', id: id(), method: 'tools/list' });
const toolNames = (listed.json?.result?.tools || []).map((t) => t.name).sort().join(',');
check('tools/list exposes state/events/say/title + story + FTB + snapshot tools', toolNames === 'ftb_get_progress,ftb_list_chapters,ftb_list_quests,ftb_reload,ftb_write_chapter,get_events,get_state,say,snapshot_create,snapshot_list,snapshot_restore,story_add_summary,story_get,story_open_chapter,story_set_worldview,title', toolNames);
check('every tool has an inputSchema', (listed.json?.result?.tools || []).every((t) => t.inputSchema?.type === 'object'));

const call = (name, args) => rpc({ jsonrpc: '2.0', id: id(), method: 'tools/call', params: { name, arguments: args ?? {} } });
const stateCall = await call('get_state');
check('tools/call get_state hits mod /state with bearer token', JSON.parse(stateCall.json.result.content[0].text).world === 'TestWorld' && modCalls.some((c) => c.method === 'GET' && c.url === '/state' && c.auth === 'Bearer testtoken'), stateCall.text);

const evCall = await call('get_events', { since: 1, limit: 5 });
check('tools/call get_events forwards since/limit', modCalls.some((c) => c.url.startsWith('/events?since=1&limit=5')) && JSON.parse(evCall.json.result.content[0].text).events.length === 2 && JSON.parse(evCall.json.result.content[0].text).events[1].type === 'quest_completed', evCall.text);

const sayCall = await call('say', { message: 'hello players' });
const sayMod = modCalls.filter((c) => c.url === '/tool/say').pop();
check('tools/call say forwards message to /tool/say', sayCall.json.result.isError === false && JSON.parse(sayCall.json.result.content[0].text).ok === true && JSON.parse(sayMod.body).message === 'hello players', sayCall.text);

const titleCall = await call('title', { title: 'T', subtitle: 'S', stay: 50 });
check('tools/call title forwards to /tool/title', JSON.parse(titleCall.json.result.content[0].text).ok === true && modCalls.some((c) => c.url === '/tool/title'), titleCall.text);

const chaptersCall = await call('ftb_list_chapters');
check('tools/call ftb_list_chapters hits /ftb/chapters with bearer token', JSON.parse(chaptersCall.json.result.content[0].text).chapters[0].title === 'Test Chapter' && modCalls.some((c) => c.url === '/ftb/chapters' && c.auth === 'Bearer testtoken'), chaptersCall.text);

check('tools/call ftb_list_chapters preserves 64-bit ids exactly', chaptersCall.json.result.content[0].text.includes('1940414554505888877'), chaptersCall.text);

const questsCall = await call('ftb_list_quests', { chapter: 1 });
check('tools/call ftb_list_quests forwards chapter id', modCalls.some((c) => c.url === '/ftb/quests?chapter=1') && JSON.parse(questsCall.json.result.content[0].text).quests[0].title === 'Test Quest', questsCall.text);

const questsAll = await call('ftb_list_quests');
check('tools/call ftb_list_quests without chapter asks for all chapters', modCalls.some((c) => c.url === '/ftb/quests') && questsAll.json.result.isError === false, questsAll.text);

const questsByCode = await call('ftb_list_quests', { code: '0000000000000001' });
check('tools/call ftb_list_quests by code forwards code instead of rounded id', modCalls.some((c) => c.url === '/ftb/quests?code=0000000000000001') && questsByCode.json.result.isError === false, questsByCode.text);

const progressCall = await call('ftb_get_progress', { player: 'Dev' });
check('tools/call ftb_get_progress forwards player', modCalls.some((c) => c.url === '/ftb/progress?player=Dev') && JSON.parse(progressCall.json.result.content[0].text).quests[0].relativeProgress === 50, progressCall.text);

const writeCall = await call('ftb_write_chapter', { filename: 'ember', title: 'Ember', quests: [{ title: 'Light it', tasks: [{ type: 'item', item: 'minecraft:coal', count: 2 }] }] });
const writeReq = modCalls.find((c) => c.method === 'POST' && c.url === '/ftb/chapters');
check('tools/call ftb_write_chapter posts the chapter JSON to /ftb/chapters', writeCall.json.result.isError === false && JSON.parse(writeCall.json.result.content[0].text).ok === true && JSON.parse(writeReq.body).filename === 'ember' && JSON.parse(writeReq.body).quests[0].tasks[0].item === 'minecraft:coal', writeCall.text);
check('tools/call ftb_write_chapter preserves 64-bit ids in the response', writeCall.json.result.content[0].text.includes('9000000000000000001'), writeCall.text);
const writeBad = await call('ftb_write_chapter', { filename: 'bad name!' });
check('ftb_write_chapter validation failure comes back as a tool error', writeBad.json.result.isError === true && /filename/.test(writeBad.json.result.content[0].text), writeBad.text);
const reloadCall = await call('ftb_reload');
check('tools/call ftb_reload posts to /ftb/reload', reloadCall.json.result.isError === false && JSON.parse(reloadCall.json.result.content[0].text).quests === 5 && modCalls.some((c) => c.method === 'POST' && c.url === '/ftb/reload'), reloadCall.text);
const reloadBad = await call('ftb_reload', { fail: true });
check('ftb_reload failure comes back as a tool error', reloadBad.json.result.isError === true && /reload failed/.test(reloadBad.json.result.content[0].text), reloadBad.text);

const badSay = await call('say', {});
check('tools/call say without message returns isError', badSay.json.result.isError === true && /non-empty/.test(badSay.json.result.content[0].text), badSay.text);


const storyCall = await call('story_get');
check('tools/call story_get hits GET /story', JSON.parse(storyCall.json.result.content[0].text).version === 1 && modCalls.some((c) => c.method === 'GET' && c.url === '/story' && c.auth === 'Bearer testtoken'), storyCall.text);
const wvCall = await call('story_set_worldview', { worldview: 'A world where stories write themselves.', tone: 'mythic' });
const wvReq = modCalls.filter((c) => c.url === '/story/worldview').pop();
check('tools/call story_set_worldview posts worldview + tone', wvCall.json.result.isError === false && JSON.parse(wvCall.json.result.content[0].text).worldview === 'A world where stories write themselves.' && JSON.parse(wvReq.body).tone === 'mythic', wvCall.text);
const chCall = await call('story_open_chapter', { title: 'The Awakening', summary: 'Dev woke up.' });
const chReq = modCalls.filter((c) => c.url === '/story/chapter').pop();
check('tools/call story_open_chapter posts title + summary', chCall.json.result.isError === false && JSON.parse(chReq.body).title === 'The Awakening' && JSON.parse(chReq.body).summary === 'Dev woke up.' && JSON.parse(chCall.json.result.content[0].text).chapters.length === 1, chCall.text);
const sumCall = await call('story_add_summary', { text: 'First Fire was completed.' });
const sumReq = modCalls.filter((c) => c.url === '/story/summary').pop();
check('tools/call story_add_summary posts text and returns summaries', sumCall.json.result.isError === false && JSON.parse(sumReq.body).text === 'First Fire was completed.' && JSON.parse(sumCall.json.result.content[0].text).summaries.length === 1, sumCall.text);
const sumBad = await call('story_add_summary', {});
check('story_add_summary without text returns isError', sumBad.json.result.isError === true && /text/.test(sumBad.json.result.content[0].text), sumBad.text);
const unknown = await call('nope');
check('tools/call unknown tool returns isError', unknown.json.result.isError === true, unknown.text);

// ---------- snapshots ----------
const snapText = (r) => r.json.result.content[0].text;
const snapCreate = await call('snapshot_create', { name: 'pre-r17' });
const snapCreateData = JSON.parse(snapText(snapCreate));
check('snapshot_create copies story + ftb + config into the world snapshot folder', snapCreate.json.result.isError === false && snapCreateData.ok === true && snapCreateData.world === 'TestWorld' && snapCreateData.scopes.join(',') === 'story,ftb,config' && fs.existsSync(path.join(tmpRun, '.snapshots', 'TestWorld', 'pre-r17', 'manifest.json')) && fs.existsSync(path.join(tmpRun, '.snapshots', 'TestWorld', 'pre-r17', 'story', 'story.json')) && fs.existsSync(path.join(tmpRun, '.snapshots', 'TestWorld', 'pre-r17', 'ftb', 'quests', 'chapters', 'orig.snbt')), snapText(snapCreate));
const snapDup = await call('snapshot_create', { name: 'pre-r17' });
check('snapshot_create refuses to overwrite an existing snapshot', snapDup.json.result.isError === true && /already exists/.test(snapText(snapDup)), snapText(snapDup));
const snapBadName = await call('snapshot_create', { name: '../escape' });
check('snapshot_create rejects unsafe names', snapBadName.json.result.isError === true && /must match/.test(snapText(snapBadName)), snapText(snapBadName));
const snapList = await call('snapshot_list');
const snapListData = JSON.parse(snapText(snapList));
check('snapshot_list shows the created snapshot', snapListData.ok === true && snapListData.snapshots.length === 1 && snapListData.snapshots[0].name === 'pre-r17' && snapListData.snapshots[0].valid === true, snapText(snapList));
const snapMissing = await call('snapshot_restore', { snapshot: 'nope' });
check('snapshot_restore reports unknown snapshots', snapMissing.json.result.isError === true && /snapshot not found/.test(snapText(snapMissing)), snapText(snapMissing));
const snapBadRestoreName = await call('snapshot_restore', { snapshot: '../escape' });
check('snapshot_restore rejects unsafe names', snapBadRestoreName.json.result.isError === true && /must match/.test(snapText(snapBadRestoreName)), snapText(snapBadRestoreName));
const snapBadScopes = await call('snapshot_restore', { snapshot: 'pre-r17', scopes: ['bogus'] });
check('snapshot_restore rejects unknown scopes', snapBadScopes.json.result.isError === true && /scopes must be/.test(snapText(snapBadScopes)), snapText(snapBadScopes));

fs.writeFileSync(liveStory, JSON.stringify({ version: 1, worldview: 'changed world', tone: '', chapters: [], summaries: [], nextChapterId: 1, lastEventSeq: 0, updatedAt: 0 }));
fs.rmSync(path.join(liveQuests, 'chapters', 'orig.snbt'));
fs.writeFileSync(path.join(liveQuests, 'chapters', 'new.snbt'), '{new:1}\n');
fs.writeFileSync(liveConfig, 'token = "changed"\n');
const ftbReloadsBefore = modCalls.filter((c) => c.method === 'POST' && c.url === '/ftb/reload').length;
const snapRestoreStory = await call('snapshot_restore', { snapshot: 'pre-r17', scopes: ['story'] });
const snapRestoreStoryData = JSON.parse(snapText(snapRestoreStory));
check('snapshot_restore story scope restores story.json and asks the mod to reload only the story book', snapRestoreStory.json.result.isError === false && snapRestoreStoryData.restored.join(',') === 'story' && JSON.parse(fs.readFileSync(liveStory, 'utf8')).worldview === 'original world' && fs.existsSync(path.join(liveQuests, 'chapters', 'new.snbt')) && fs.readFileSync(liveConfig, 'utf8').includes('changed') && modCalls.some((c) => c.method === 'POST' && c.url === '/story/reload') && modCalls.filter((c) => c.method === 'POST' && c.url === '/ftb/reload').length === ftbReloadsBefore, snapText(snapRestoreStory));
const snapRestoreAll = await call('snapshot_restore', { snapshot: 'pre-r17' });
const snapRestoreAllData = JSON.parse(snapText(snapRestoreAll));
check('snapshot_restore restores ftb quests + config too and triggers ftb reload', snapRestoreAll.json.result.isError === false && snapRestoreAllData.restored.join(',') === 'story,ftb,config' && fs.existsSync(path.join(liveQuests, 'chapters', 'orig.snbt')) && !fs.existsSync(path.join(liveQuests, 'chapters', 'new.snbt')) && fs.readFileSync(liveConfig, 'utf8').includes('"testtoken"') && modCalls.filter((c) => c.method === 'POST' && c.url === '/ftb/reload').length === ftbReloadsBefore + 1, snapText(snapRestoreAll));

fs.writeFileSync(liveStory, '{ broken json');
const snapBrokenLive = await call('snapshot_create', { name: 'broken-live' });
check('snapshot_create refuses a live story.json that is not valid JSON', snapBrokenLive.json.result.isError === true && /not valid JSON/.test(snapText(snapBrokenLive)) && !fs.existsSync(path.join(tmpRun, '.snapshots', 'TestWorld', 'broken-live')), snapText(snapBrokenLive));
fs.rmSync(path.join(tmpRun, '.snapshots', 'TestWorld', 'pre-r17', 'story', 'story.json'));
const snapMissingStory = await call('snapshot_restore', { snapshot: 'pre-r17' });
check('snapshot_restore refuses a snapshot without story/story.json', snapMissingStory.json.result.isError === true && /no story/.test(snapText(snapMissingStory)), snapText(snapMissingStory));

const batch = await rpc([
  { jsonrpc: '2.0', id: 1001, method: 'tools/list' },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 1002, method: 'ping' },
]);
check('batch request returns responses for requests only', Array.isArray(batch.json) && batch.json.length === 2 && batch.json[0].id === 1001 && batch.json[1].result !== undefined, batch.text);

// ---------- stub DSH Web API ----------
const dshCalls = [];
let dshSeq = 0;
let promptFailRemaining = 0;
const dshServer = http.createServer(async (req, res) => {
  const body = JSON.parse((await readBody(req)) || '{}');
  dshCalls.push({ url: req.url, cookie: req.headers.cookie || '', body });
  if (!String(req.headers.cookie || '').startsWith('dsh-auth-')) return json(res, 401, { error: 'unauthorized' });
  const ok = (value) => json(res, 200, { type: 'server-response', rpcId: body.rpcId, result: { ok: true, value } });
  if (req.url === '/api/session/create') return ok({ sessionId: 'sess-test' });
  if (req.url === '/api/models/catalog') return ok({ default: { provider: 'stub-provider', model: 'stub-model', reasoningEffort: 'high' } });
  if (req.url === '/api/session/selectModel') return ok({ selected: body.payload?.args?.request });
  if (req.url === '/api/session/prompt') {
    if (promptFailRemaining > 0) {
      promptFailRemaining--;
      return json(res, 200, { type: 'server-response', rpcId: body.rpcId, result: { ok: false, error: { code: 'session-lost', message: 'stub prompt failure' } } });
    }
    return ok({ accepted: true });
  }
  return json(res, 404, { error: 'not found' });
});
const dshPort = await listen(dshServer);
const dsh = new DshApi('http://127.0.0.1:' + dshPort, { secret: Buffer.from('0123456789abcdef0123456789abcdef', 'utf8') });

const state = { lastSeq: 0, sessionId: null };
const r1 = await wakeOnce({ minWakeIntervalMs: 0, state, modUrl, token: 'testtoken', wakeTypes: ['player_join'], dsh, cwd: 'D:/cwd', preset: 'storyweaver' });
check('waker wakes on player_join and advances lastSeq past all events', r1.woke === true && state.lastSeq === 3 && state.sessionId === 'sess-test', JSON.stringify({ r1, state }));
const createCall = dshCalls.find((c) => c.url === '/api/session/create');
check('waker created DSH session with preset + cwd', createCall?.body?.payload?.args?.request?.agentPreset === 'storyweaver' && createCall?.body?.payload?.args?.request?.cwd === 'D:/cwd', JSON.stringify(createCall?.body));
const promptCall = dshCalls.find((c) => c.url === '/api/session/prompt');
const promptReq = promptCall?.body?.payload?.args?.request;
check('waker prompts that session with the events', promptReq?.sessionId === 'sess-test' && /player_join/.test(promptReq?.content?.[0]?.text || '') && /Dev/.test(promptReq?.content?.[0]?.text || ''), JSON.stringify(promptCall?.body));
const catalogCall = dshCalls.find((c) => c.url === '/api/models/catalog');
check('waker reads models/catalog default', catalogCall?.body?.payload?.args !== undefined, JSON.stringify(catalogCall?.body));
const selectCall = dshCalls.find((c) => c.url === '/api/session/selectModel');
const selectReq = selectCall?.body?.payload?.args?.request;
check('waker selects a model on the new session', selectReq?.sessionId === 'sess-test' && selectReq?.provider === 'stub-provider' && selectReq?.model === 'stub-model' && selectReq?.reasoningEffort === 'high', JSON.stringify(selectCall?.body));
check('waker minted a browser-session cookie', dshCalls.every((c) => c.cookie.startsWith('dsh-auth-')));
check('waker prompt carries a requestId', typeof promptReq?.requestId === 'string' && promptReq.requestId.length > 10);
check('buildPrompt mentions the MCP tools', buildPrompt(r1.events).includes('mcp__storyweaver__get_state'));
check('waker prompt carries language and enabled channels from /state', /zh_cn/.test(promptReq?.content?.[0]?.text || '') && /启用的播报频道：chat/.test(promptReq?.content?.[0]?.text || ''), promptReq?.content?.[0]?.text);
check('buildPrompt reflects language and empty channels', (() => { const p = buildPrompt([], { language: 'en_us', channels: [] }); return p.includes('en_us') && p.includes('没有启用的播报频道'); })());

const before = dshCalls.length;
const r2 = await wakeOnce({ minWakeIntervalMs: 0, state, modUrl, token: 'testtoken', wakeTypes: ['player_join'], dsh, cwd: 'D:/cwd', preset: 'storyweaver' });
check('second wake with no new events does nothing', r2.woke === false && dshCalls.length === before, JSON.stringify(r2));

const state2 = { lastSeq: 0, sessionId: 'existing-session' };
const r3 = await wakeOnce({ minWakeIntervalMs: 0, state: state2, modUrl, token: 'testtoken', wakeTypes: ['player_join'], dsh, cwd: 'D:/cwd', preset: 'storyweaver' });
const promptsNow = dshCalls.filter((c) => c.url === '/api/session/prompt');
check('existing sessionId is reused (no second session/create)', r3.woke === true && promptsNow.length === 2 && promptsNow[1].body.payload.args.request.sessionId === 'existing-session', JSON.stringify(r3));

check('default wake types include quest_completed', WAKE_TYPES.includes('quest_completed'), WAKE_TYPES.join(','));
check('default wake types include player_message and MIN_WAKE_INTERVAL_MS defaults to 30000', WAKE_TYPES.includes('player_message') && MIN_WAKE_INTERVAL_MS === 30000, WAKE_TYPES.join(',') + ' / ' + MIN_WAKE_INTERVAL_MS);
check('buildPrompt mentions player_message and the narration rate limit', buildPrompt([]).includes('player_message') && buildPrompt([]).includes('narration rate limited'));
const state4 = { lastSeq: 0, sessionId: 'quest-session' };
const r4 = await wakeOnce({ minWakeIntervalMs: 0, state: state4, modUrl, token: 'testtoken', wakeTypes: ['quest_completed'], dsh, cwd: 'D:/cwd', preset: 'storyweaver' });
const promptsAfter = dshCalls.filter((c) => c.url === '/api/session/prompt');
const questPrompt = promptsAfter[promptsAfter.length - 1]?.body?.payload?.args?.request?.content?.[0]?.text || '';
check('waker wakes on quest_completed with the completed quest in the prompt', r4.woke === true && r4.events.length === 1 && r4.events[0].type === 'quest_completed' && /quest_completed/.test(questPrompt) && /First Fire/.test(questPrompt) && r4.sessionId === 'quest-session', JSON.stringify(r4));

// ---------- R18: waker hardening (epoch reset, world change, paging, dedupe, retry, state) ----------
const resetStub = () => {
  modState = { world: 'TestWorld', latestSeq: 3, playerCount: 1, dayTime: 42, players: [{ name: 'Dev' }], language: 'zh_cn', channels: ['chat'] };
  modEvents = allEvents;
};
const promptCount = () => dshCalls.filter((c) => c.url === '/api/session/prompt').length;
const createCount = () => dshCalls.filter((c) => c.url === '/api/session/create').length;

resetStub();
modState.world = 'EpochWorld';
modState.latestSeq = 2;
modEvents = [
  { seq: 1, timeMs: 1, type: 'chat', data: { player: 'Dev', message: 'a' } },
  { seq: 2, timeMs: 2, type: 'player_join', data: { player: 'Dev' } },
];
const stateEpoch = { lastSeq: 10, sessionId: 'epoch-session', world: 'EpochWorld', wokenQuestKeys: ['stale-key'] };
const promptsBeforeEpoch = promptCount();
const rEpoch = await wakeOnce({ minWakeIntervalMs: 0, state: stateEpoch, modUrl, token: 'testtoken', wakeTypes: ['player_join'], dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
check('epoch reset: latestSeq < lastSeq restarts from 0 and wakes on the new epoch events',
  rEpoch.woke === true && stateEpoch.lastSeq === 2 && stateEpoch.sessionId === 'epoch-session' && stateEpoch.wokenQuestKeys.length === 0 && rEpoch.events.length === 1 && rEpoch.events[0].seq === 2 && promptCount() === promptsBeforeEpoch + 1,
  JSON.stringify({ rEpoch, stateEpoch }));

resetStub();
modState.world = 'OtherWorld';
const stateWorld = { lastSeq: 3, sessionId: 'old-world-session', world: 'TestWorld', wokenQuestKeys: ['old-key'] };
const createsBeforeWorld = createCount();
const promptsBeforeWorld = promptCount();
const rWorld = await wakeOnce({ minWakeIntervalMs: 0, state: stateWorld, modUrl, token: 'testtoken', wakeTypes: ['player_join'], dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
check('world change resets seq + quest keys and creates a fresh DSH session',
  rWorld.woke === true && stateWorld.world === 'OtherWorld' && stateWorld.sessionId === 'sess-test' && createCount() === createsBeforeWorld + 1 && promptCount() === promptsBeforeWorld + 1 && stateWorld.lastSeq === 3 && stateWorld.wokenQuestKeys.length === 0,
  JSON.stringify({ rWorld, stateWorld }));

resetStub();
modState.world = 'PageWorld';
modState.latestSeq = 1100;
modEvents = Array.from({ length: 1100 }, (_, i) => ({ seq: i + 1, timeMs: i + 1, type: i === 1099 ? 'player_join' : 'chat', data: { player: 'Dev', message: 'm' + i } }));
const evCallsBefore = modCalls.filter((c) => c.url.startsWith('/events?')).length;
const statePage = { lastSeq: 0, sessionId: 'page-session', world: 'PageWorld', wokenQuestKeys: [] };
const rPage = await wakeOnce({ minWakeIntervalMs: 0, state: statePage, modUrl, token: 'testtoken', wakeTypes: ['player_join'], dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
const evCalls = modCalls.filter((c) => c.url.startsWith('/events?')).slice(evCallsBefore);
check('paging: fetches /events in 512-event pages until the feed is drained',
  rPage.woke === true && statePage.lastSeq === 1100 && rPage.events.length === 1 && rPage.events[0].seq === 1100 && evCalls.length === 3 && evCalls.every((c) => c.url.includes('limit=512')) && evCalls[0].url.includes('since=0') && evCalls[1].url.includes('since=512') && evCalls[2].url.includes('since=1024'),
  JSON.stringify({ rPage, evCalls: evCalls.map((c) => c.url) }));

resetStub();
modState.world = 'QuestWorld';
modState.latestSeq = 2;
modEvents = [
  { seq: 1, timeMs: 1, type: 'quest_completed', data: { player: 'ClaudeBot', players: ['ClaudeBot'], questId: 5, code: 'AAAAAAAAAAAAAAAA', title: 'Q', chapterId: 1 } },
  { seq: 2, timeMs: 2, type: 'quest_completed', data: { player: 'ClaudeBot', players: ['ClaudeBot'], questId: 5, code: 'AAAAAAAAAAAAAAAA', title: 'Q', chapterId: 1 } },
];
const stateDedupe = { lastSeq: 0, sessionId: 'dedupe-session', world: 'QuestWorld', wokenQuestKeys: [] };
const promptsBeforeDedupe = promptCount();
const rDedupe = await wakeOnce({ minWakeIntervalMs: 0, state: stateDedupe, modUrl, token: 'testtoken', wakeTypes: ['quest_completed'], dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
check('quest dedupe: duplicate quest_completed in one batch wakes once and records the quest key',
  rDedupe.woke === true && rDedupe.events.length === 1 && rDedupe.events[0].seq === 1 && stateDedupe.lastSeq === 2 && stateDedupe.wokenQuestKeys.length === 1 && stateDedupe.wokenQuestKeys[0] === 'AAAAAAAAAAAAAAAA|ClaudeBot' && promptCount() === promptsBeforeDedupe + 1,
  JSON.stringify({ rDedupe, stateDedupe }));
const stateDedupe2 = { lastSeq: 1, sessionId: 'dedupe-session', world: 'QuestWorld', wokenQuestKeys: ['AAAAAAAAAAAAAAAA|ClaudeBot'] };
const promptsBeforeDedupe2 = promptCount();
const rDedupe2 = await wakeOnce({ minWakeIntervalMs: 0, state: stateDedupe2, modUrl, token: 'testtoken', wakeTypes: ['quest_completed'], dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
check('quest dedupe: a duplicate quest_completed in a later tick does not wake (seq still advances)',
  rDedupe2.woke === false && stateDedupe2.lastSeq === 2 && promptCount() === promptsBeforeDedupe2, JSON.stringify({ rDedupe2, stateDedupe2 }));
modEvents = [{ seq: 2, timeMs: 2, type: 'quest_completed', data: { players: ['ClaudeBot', 'Dev'], code: 'BBBBBBBBBBBBBBBB', title: 'Q2' } }];
const stateDedupe3 = { lastSeq: 1, sessionId: 'dedupe-session', world: 'QuestWorld', wokenQuestKeys: ['BBBBBBBBBBBBBBBB|ClaudeBot,Dev'] };
const rDedupe3 = await wakeOnce({ minWakeIntervalMs: 0, state: stateDedupe3, modUrl, token: 'testtoken', wakeTypes: ['quest_completed'], dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
check('quest dedupe key sorts players (order-insensitive)', rDedupe3.woke === false && stateDedupe3.lastSeq === 2, JSON.stringify({ rDedupe3, stateDedupe3 }));

resetStub();
modState.world = 'RetryWorld';
modState.latestSeq = 3;
modEvents = [{ seq: 3, timeMs: 3, type: 'player_join', data: { player: 'Dev' } }];
const stateRetry = { lastSeq: 2, sessionId: 'lost-session', world: 'RetryWorld', wokenQuestKeys: [] };
const promptsBeforeRetry = promptCount();
const createsBeforeRetry = createCount();
promptFailRemaining = 1;
const rRetry = await wakeOnce({ minWakeIntervalMs: 0, state: stateRetry, modUrl, token: 'testtoken', wakeTypes: ['player_join'], dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
const retryPrompts = dshCalls.filter((c) => c.url === '/api/session/prompt').slice(promptsBeforeRetry).map((c) => c.body.payload.args.request.sessionId);
check('prompt failure on a stored session rebuilds the session and retries once',
  rRetry.woke === true && stateRetry.sessionId === 'sess-test' && stateRetry.lastSeq === 3 && createCount() === createsBeforeRetry + 1 && retryPrompts.length === 2 && retryPrompts[0] === 'lost-session' && retryPrompts[1] === 'sess-test',
  JSON.stringify({ rRetry, stateRetry, retryPrompts }));

const stateFail = { lastSeq: 2, sessionId: 'fail-session', world: 'RetryWorld', wokenQuestKeys: [] };
promptFailRemaining = 2;
let failThrew = null;
try {
  await wakeOnce({ minWakeIntervalMs: 0, state: stateFail, modUrl, token: 'testtoken', wakeTypes: ['player_join'], dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
} catch (e) {
  failThrew = e;
}
check('both prompt attempts failing throws and leaves lastSeq + quest keys untouched',
  failThrew !== null && /stub prompt failure/.test(String(failThrew?.message || failThrew)) && stateFail.lastSeq === 2 && stateFail.wokenQuestKeys.length === 0,
  JSON.stringify({ stateFail, err: String(failThrew?.message || failThrew) }));
promptFailRemaining = 0;
const rAfterFail = await wakeOnce({ minWakeIntervalMs: 0, state: stateFail, modUrl, token: 'testtoken', wakeTypes: ['player_join'], dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
check('the failed tick is retried on the next wake and then advances lastSeq', rAfterFail.woke === true && stateFail.lastSeq === 3, JSON.stringify({ rAfterFail, stateFail }));


// ---------- R19: player_message wake + min wake interval coalescing ----------
resetStub();
modState.world = 'MsgWorld';
modState.latestSeq = 2;
modEvents = [
  { seq: 1, timeMs: 10, type: 'player_message', data: { player: 'Dev', message: 'hello host' } },
  { seq: 2, timeMs: 11, type: 'player_join', data: { player: 'Dev' } },
];
const stateMsg = { lastSeq: 0, sessionId: 'msg-session' };
const promptsBeforeMsg = promptCount();
const rMsg = await wakeOnce({ minWakeIntervalMs: 30000, now: 1000000, state: stateMsg, modUrl, token: 'testtoken', wakeTypes: WAKE_TYPES, dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
const msgPrompt = dshCalls.filter((c) => c.url === '/api/session/prompt').slice(-1)[0]?.body?.payload?.args?.request?.content?.[0]?.text || '';
check('waker wakes on player_message by default and puts it in the prompt',
  rMsg.woke === true && rMsg.events.some((e) => e.type === 'player_message') && /hello host/.test(msgPrompt) && promptCount() === promptsBeforeMsg + 1 && stateMsg.lastSeq === 2 && stateMsg.lastWakeMs === 1000000,
  JSON.stringify({ rMsg, stateMsg }));

modState.latestSeq = 4;
modEvents = [
  { seq: 1, timeMs: 10, type: 'player_message', data: { player: 'Dev', message: 'hello host' } },
  { seq: 2, timeMs: 11, type: 'player_join', data: { player: 'Dev' } },
  { seq: 3, timeMs: 20, type: 'player_message', data: { player: 'Dev', message: 'are you there' } },
  { seq: 4, timeMs: 21, type: 'advancement', data: { player: 'Dev', title: 'Stone Age' } },
];
const promptsBeforeDefer = promptCount();
const rDefer = await wakeOnce({ minWakeIntervalMs: 30000, now: 1010000, state: stateMsg, modUrl, token: 'testtoken', wakeTypes: WAKE_TYPES, dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
check('wake within min interval is deferred and keeps events pending',
  rDefer.woke === false && rDefer.deferred === true && promptCount() === promptsBeforeDefer && stateMsg.lastSeq === 2 && rDefer.events.length === 2,
  JSON.stringify({ rDefer, stateMsg }));
const rMerged = await wakeOnce({ minWakeIntervalMs: 30000, now: 1030000, state: stateMsg, modUrl, token: 'testtoken', wakeTypes: WAKE_TYPES, dsh, cwd: 'D:/cwd', preset: 'storyweaver', log: false });
const mergedPrompt = dshCalls.filter((c) => c.url === '/api/session/prompt').slice(-1)[0]?.body?.payload?.args?.request?.content?.[0]?.text || '';
check('events deferred inside the window are merged into one wake after the interval',
  rMerged.woke === true && rMerged.events.length === 2 && /are you there/.test(mergedPrompt) && /Stone Age/.test(mergedPrompt) && stateMsg.lastSeq === 4 && stateMsg.lastWakeMs === 1030000,
  JSON.stringify({ rMerged, stateMsg }));

const stateFile = path.join(tmpRun, 'waker-state.json');
saveState(stateFile, { lastSeq: 7, sessionId: 's', world: 'W', wokenQuestKeys: ['k1', 'k2'] });
const loaded = loadState(stateFile);
check('saveState writes atomically (no leftover .tmp) and loadState round-trips',
  !fs.existsSync(stateFile + '.tmp') && loaded.lastSeq === 7 && loaded.sessionId === 's' && loaded.world === 'W' && loaded.wokenQuestKeys.join(',') === 'k1,k2', JSON.stringify(loaded));
check('loadState returns defaults for a missing state file', JSON.stringify(loadState(path.join(tmpRun, 'nope-state.json'))) === JSON.stringify({ lastSeq: 0, sessionId: null, world: null, wokenQuestKeys: [], lastWakeMs: 0 }));
fs.writeFileSync(stateFile, '{ broken state');
check('loadState returns defaults for a corrupt state file', loadState(stateFile).lastSeq === 0 && loadState(stateFile).sessionId === null);

await new Promise((r) => mcp.server.close(r));
await new Promise((r) => modServer.close(r));
await new Promise((r) => dshServer.close(r));
fs.rmSync(tmpRun, { recursive: true, force: true });
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall bridge checks passed');
process.exitCode = failed ? 1 : 0;

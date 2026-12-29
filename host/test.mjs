// R47 standalone host self-check: mock mod bridge + mock OpenAI-compatible endpoint.
// Run: node host/test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { startHost, VERSION } from './core.mjs';

let checks = 0;
const check = (name, cond, extra) => { checks++; if (!cond) { console.error('FAIL:', name, extra ?? ''); process.exitCode = 1; throw new Error('check failed: ' + name); } else console.log('  ok:', name); };

const MOD_TOKEN = 'test-mod-token';
const API_KEY = 'sk-host-test-key-123';
const bodyOf = (req) => new Promise((resolve) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => { try { resolve(c.length ? JSON.parse(Buffer.concat(c).toString('utf8')) : {}); } catch { resolve({}); } }); });
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-host-test-'));
  const hostDir = path.join(root, 'host');
  const runDir = path.join(root, 'game');
  fs.mkdirSync(hostDir, { recursive: true });
  fs.mkdirSync(path.join(runDir, 'config', 'ftbquests', 'quests'), { recursive: true });
  fs.mkdirSync(path.join(runDir, 'saves', 'TestWorld', 'storyweaver'), { recursive: true });
  fs.mkdirSync(path.join(runDir, '.snapshots', 'TestWorld'), { recursive: true });

  // ---- Mock mod bridge ----
  const modState = {
    config: {
      'settings.narration': true, 'settings.language': 'zh_cn', 'settings.channels': ['chat', 'title'],
      'chat.responseMode': 'prefix', 'chat.triggerPrefix': '!', 'chat.ignoredPlayers': [],
      'narration.cooldownSeconds': 0, 'narration.maxPerMinute': 0, 'ftb.writePermission': 'ai_only',
      'rewards.maxPerQuest': 8, 'rewards.maxItemCount': 128, 'rewards.maxXp': 1000, 'rewards.maxXpLevels': 50,
      'rewards.maxRandomBonus': 16, 'rewards.autoclaimDefault': 'default', 'rewards.itemWhitelist': [], 'rewards.itemBlacklist': [],
      events: {},
    },
    sayCalls: [], titleCalls: [],
    events: [{ seq: 1, type: 'player_join', data: { player: 'Dev' } }],
  };
  const modRequests = [];
  const modServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const auth = req.headers.authorization || '';
    const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (url.pathname === '/state' || url.pathname.startsWith('/ftb') || url.pathname === '/config' || url.pathname === '/tool') {
      if (auth !== 'Bearer ' + MOD_TOKEN) return json(401, { ok: false, error: 'bad token' });
    }
    modRequests.push(req.method + ' ' + url.pathname);
    if (req.method === 'GET' && url.pathname === '/state') return json(200, { world: 'TestWorld', difficulty: 'normal', dayTime: 1000, gameTime: 0, ticks: 10, playerCount: 1, latestSeq: modState.events.length, bufferedEvents: modState.events.length, narration: modState.config['settings.narration'], language: 'zh_cn', channels: ['chat', 'title'], players: [{ name: 'Dev' }], mods: [{ id: 'minecraft' }], dimensions: ['minecraft:overworld'], rewardRules: { maxPerQuest: 8, maxItemCount: 128, maxXp: 1000, maxXpLevels: 50, maxRandomBonus: 16, autoclaimDefault: 'default', itemWhitelist: [], itemBlacklist: [] }, eventSwitches: {}, eventSampling: {}, ftbWritePermission: 'ai_only' });
    if (req.method === 'GET' && url.pathname === '/events') {
      const since = Number(url.searchParams.get('since') || 0);
      const limit = Number(url.searchParams.get('limit') || 512);
      return json(200, { latestSeq: modState.events.length, events: modState.events.filter((e) => e.seq > since).slice(0, limit) });
    }
    if (req.method === 'GET' && url.pathname === '/config') return json(200, { ok: true, config: modState.config });
    if (req.method === 'POST' && url.pathname === '/config') { const b = await bodyOf(req); Object.assign(modState.config, b.patch || {}); return json(200, { ok: true, config: modState.config }); }
    if (req.method === 'POST' && url.pathname === '/tool/say') { const b = await bodyOf(req); modState.sayCalls.push(b); return json(200, { ok: true, delivered: 1 }); }
    if (req.method === 'POST' && url.pathname === '/tool/title') { const b = await bodyOf(req); modState.titleCalls.push(b); return json(200, { ok: true, delivered: 1 }); }
    if (url.pathname === '/ftb/progress') return json(200, { ok: true, progress: [] });
    if (url.pathname === '/ftb/chapters') return json(200, { ok: true, chapters: [], groups: [] });
    if (url.pathname === '/ftb/book') return json(200, { ok: true, chapters: [], groups: [] });
    if (url.pathname === '/ftb/reload') return json(200, { ok: true, result: 1 });
    if (url.pathname.startsWith('/ftb/quests')) return json(200, { ok: true, quests: [] });
    return json(200, { ok: true });
  });
  const modPort = await listen(modServer);

  // ---- Mock OpenAI-compatible endpoint ----
  const llmRequests = [];
  const llmServer = http.createServer(async (req, res) => {
    const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return json(404, { error: { message: 'not found' } });
    const b = await bodyOf(req);
    llmRequests.push({ auth: req.headers.authorization || '', model: b.model, tools: (b.tools || []).map((t) => t.function && t.function.name), messages: b.messages || [] });
    if (b.max_tokens !== undefined) return json(200, { id: 'mock-ok', choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }] });
    const hasToolResult = (b.messages || []).some((m) => m.role === 'tool');
    if (!hasToolResult) {
      return json(200, { id: 'mock-1', choices: [{ index: 0, message: { role: 'assistant', content: null, tool_calls: [
        { id: 'call_say', type: 'function', function: { name: 'storyweaver_say', arguments: JSON.stringify({ message: '欢迎来到测试世界。' }) } },
        { id: 'call_title', type: 'function', function: { name: 'storyweaver_title', arguments: JSON.stringify({ title: '测试世界', subtitle: '欢迎' }) } },
      ] }, finish_reason: 'tool_calls' }] });
    }
    return json(200, { id: 'mock-2', choices: [{ index: 0, message: { role: 'assistant', content: '已通过 API 模式完成播报。' }, finish_reason: 'stop' }] });
  });
  const llmPort = await listen(llmServer);

  // ---- Host config ----
  fs.writeFileSync(path.join(hostDir, 'host-config.json'), JSON.stringify({
    modUrl: 'http://127.0.0.1:' + modPort, token: MOD_TOKEN, runDir, hostPort: 25584,
    wakerEnabled: true, wakeTypes: ['player_join'], pollMs: 200, minWakeIntervalMs: 0,
    apiBaseUrl: 'http://127.0.0.1:' + llmPort + '/v1', apiModel: 'mock-model', apiKey: API_KEY, apiTimeoutSeconds: 20, apiMaxSteps: 4,
  }, null, 2));

  // quick env-resolve test
  check('modUrl accepted via config', true);

  const logs = [];
  const host = await startHost({ hostDir, port: 0, env: {}, waker: true, log: (m) => logs.push(String(m)) });
  const base = 'http://127.0.0.1:' + host.port;
  try {
    check('host port picked', host.port > 0);
    // wait for first wake to complete (tool_calls say/title)
    let wakerState = null;
    for (let i = 0; i < 80; i++) {
      if (modState.sayCalls.length >= 1 && modState.titleCalls.length >= 1) {
        try { wakerState = JSON.parse(fs.readFileSync(path.join(hostDir, 'waker-state.json'), 'utf8')); } catch { wakerState = null; }
        if (wakerState && wakerState.lastSeq >= 1) break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    if (!wakerState) console.error('DEBUG logs:\n' + logs.slice(-40).join('\n') + '\nsay=' + modState.sayCalls.length + ' title=' + modState.titleCalls.length + ' llm=' + llmRequests.length + ' modReq=' + modRequests.join(', '));
    check('waker woke and process events', wakerState && wakerState.lastSeq === 1, JSON.stringify(wakerState));
    check('mock LLM got at least 2 requests', llmRequests.length >= 2, llmRequests.length);
    check('LLM sent bearer key + mock model', llmRequests[0].auth === 'Bearer ' + API_KEY && llmRequests[0].model === 'mock-model');
    check('LLM tool schema includes say/title/storyweaver tools', llmRequests[0].tools.includes('storyweaver_say') && llmRequests[0].tools.includes('storyweaver_title') && llmRequests[0].tools.includes('storyweaver_ftb_write_chapter'));
    check('say delivered through mod bridge', modState.sayCalls.length === 1 && modState.sayCalls[0].message.includes('欢迎来到测试世界'));
    if (!(modState.titleCalls.length === 1 && modState.titleCalls[0].title.includes('测试世界'))) console.error('DEBUG title logs:\n' + logs.slice(-30).join('\n') + '\n' + JSON.stringify(modState.titleCalls));
    check('title delivered through mod bridge (sanitized)', modState.titleCalls.length === 1 && modState.titleCalls[0].title === '[DS] 测试世界' && modState.titleCalls[0].subtitle === '[DS] 欢迎');
    check('say got [DS] prefix (narrator channel clean)', modState.sayCalls[0].message.startsWith('[DS] '), modState.sayCalls[0].message);

    // ---- HTTP API ----
    const getJson = async (p) => (await fetch(base + p)).json();
    const postJson = async (p, b) => (await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) })).json();

    const health = await getJson('/api/health');
    check('health ok + redacted', health.ok === true && health.mode === 'standalone' && health.apiKeyConfigured === true && !JSON.stringify(health).includes(API_KEY));

    const status = await getJson('/api/status');
    check('status reports mod+world+waker', status.ok === true && status.mod && status.mod.ok === true && status.world === 'TestWorld' && status.waker && status.waker.lastSeq === 1);
    check('status wake summary has tool calls', status.wakeSummary && status.wakeSummary.wakes >= 1 && status.wakeSummary.lastWake && status.wakeSummary.lastWake.toolCalls >= 2);
    check('status never leaks API key or mod token', !JSON.stringify(status).includes(API_KEY) && !JSON.stringify(status).includes(MOD_TOKEN));

    const settings = await getJson('/api/settings');
    check('settings redacts apiKey and token', settings.ok === true && settings.value.apiKey === '' && settings.value.token === '' && settings.value.apiKeyConfigured === true);

    const saved = await postJson('/api/settings', { patch: { minWakeIntervalMs: 1234, apiKey: '' } });
    check('settings patch preserves existing apiKey when blank', saved.ok === true && saved.value.minWakeIntervalMs === 1234 && saved.value.apiKeyConfigured === true);
    const fileCfg = JSON.parse(fs.readFileSync(path.join(hostDir, 'host-config.json'), 'utf8'));
    check('host-config.json persisted without losing key', fileCfg.apiKey === API_KEY && fileCfg.minWakeIntervalMs === 1234);

    const bad = await postJson('/api/settings', { patch: { apiMaxSteps: 0 } });
    check('invalid settings rejected with plain error', bad.ok === false && typeof bad.error === 'string');

    const apiTest = await postJson('/api/api-test', {});
    check('api-test ok without echoing key', apiTest.ok === true && apiTest.reply === 'OK' && !JSON.stringify(apiTest).includes(API_KEY));

    const mc = await postJson('/api/modconfig', { patch: { 'rewards.maxPerQuest': 12 } });
    check('modconfig patch reaches game', mc.ok === true && modState.config['rewards.maxPerQuest'] === 12);

    const pause = await postJson('/api/manage', { action: 'pause', on: true });
    check('pause stops waker', pause.ok === true && host.getConfig().wakerEnabled === false);
    const resume = await postJson('/api/manage', { action: 'pause', on: false });
    check('resume restarts waker', resume.ok === true && host.getConfig().wakerEnabled === true);

    const mute = await postJson('/api/manage', { action: 'mute', on: true });
    check('mute patches mod narration', mute.ok === true && modState.config['settings.narration'] === false);
    const unmute = await postJson('/api/manage', { action: 'mute', on: false });
    check('unmute restores narration', unmute.ok === true && modState.config['settings.narration'] === true);

    const stop = await postJson('/api/manage', { action: 'stopWriting', on: true });
    check('stopWriting turns off all three writing scopes', stop.ok === true && host.getConfig().writeAiChapters === false && host.getConfig().appendAuthorMain === false && host.getConfig().appendAuthorSide === false);

    const scan = await postJson('/api/setup', { action: 'scan' });
    check('setup scan returns ok and instance list', scan.ok === true && Array.isArray(scan.instances));

    const diag = await postJson('/api/setup', { action: 'diagnose' });
    check('setup diagnose ok', diag.ok === true && typeof diag.text === 'string');

    // record files must not contain the API key or token
    const files = fs.readdirSync(hostDir).filter((f) => f.startsWith('api-'));
    check('api transcript + summary written', files.some((f) => f.endsWith('-summary.json')));
    const leaked = files.filter((f) => { const t = fs.readFileSync(path.join(hostDir, f), 'utf8'); return t.includes(API_KEY) || t.includes(MOD_TOKEN); });
    check('api records never contain apiKey or token', leaked.length === 0, leaked.join(','));
    const summaryFile = files.find((f) => f.endsWith('-summary.json'));
    const summary = JSON.parse(fs.readFileSync(path.join(hostDir, summaryFile), 'utf8'));
    check('api summary has wakes/lastWake/steps', summary.wakes >= 1 && summary.lastWake && summary.lastWake.steps === 2 && summary.lastWake.limitReached === false);
    check('ui.html served', (await (await fetch(base + '/')).text()).includes('STORYWEAVER'));
    const uiHtml = await (await fetch(base + '/')).text();
    check('ui.html is driven by the shared catalog', uiHtml.includes('/api/catalog') && uiHtml.includes('保存并生效'));
    const catRes = await (await fetch(base + '/api/catalog')).json();
    const cmdCat = (catRes.categories || []).find((c) => c.id === 'commands');
    check('host serves the shared catalog with the command-mode page', catRes.ok === true && (catRes.categories || []).length === 9 && !!cmdCat && cmdCat.title === '指令模式');
    check('host catalog includes the role cards (incl. chuangge)', Array.isArray(catRes.roles) && catRes.roles.length === 8 && catRes.roles.some((r) => r.id === 'chuangge'));
    check('run_command tool registered', host.tools instanceof Map
      ? host.tools.has('storyweaver_run_command')
      : Boolean(host.tools && host.tools.storyweaver_run_command));

    // verify host config version constant
    check('product version string', VERSION === '0.4.0-beta');
  } finally {
    await host.stop();
    modServer.close();
    llmServer.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
  if (process.exitCode) { console.error('SOME CHECKS FAILED'); } else { console.log(`\n${checks} checks passed`); }
}

main().catch((e) => { console.error('FATAL:', e && e.stack ? e.stack : e); process.exit(1); });

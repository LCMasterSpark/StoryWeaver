// StoryWeaver · AI 导演 — standalone host core (R47). Plain Node, no DSH dependency.
// Settings, tools, gates, waker and setup wizard are shared semantically with the DSH plugin.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = fs.existsSync(path.join(HERE, 'lib', 'waker.js'))
  ? path.join(HERE, 'lib')
  : path.resolve(HERE, '..', 'dsh-plugin', 'storyweaver-dsh', 'lib');
const imp = (name) => import(pathToFileURL(path.join(LIB, name)).href);

const { MOD_TOOLS, modCall, normalizeModUrl } = await imp('modtools.js');
const { SNAPSHOT_TOOLS, autoSnapshotName, snapshotCreate } = await imp('snapshots.js');
const { loadState, saveState, startWakerLoop, WAKE_TYPES } = await imp('waker.js');
const { createApiClient, testApiConnection, apiKeyConfigured, API_HOST_DEFAULTS } = await imp('api-host.js');
const { validateChapter, categoryForIssues } = await imp('qualitygate.js');
const { validateStyleText, validateChapterStyle, chapterText, validateSpoilers } = await imp('stylegate.js');
const { findRole, DEFAULT_ROLE, roleSummaries } = await imp('roles.js');
const { CATALOG } = await imp('catalog.js');
const { sanitizeNarrationArgs, validateNarrationArgsLanguage } = await imp('narration.js');
const { loadCodex, saveCodex, codexSummary, codexPromptSummary, computeUnlockedSet, queryCodex, mergeCodex, emptyCodex } = await imp('codex.js');
const { memoryFileFor, emptyMemory, loadMemory, saveMemory, mergeShortEvents, memoryPromptSummary, memoryStats, runMemoryAction } = await imp('memory.js');
const { learningFileFor, loadLearningStore, injectLearnings, runLearningAction } = await imp('learning.js');
const { recall, RECALL_DEFAULT_BUDGET } = await imp('recall.js');
const { getMetrics, resetMetrics } = await imp('metrics.js');
const r44 = await imp('r44.js');

export const PRODUCT = 'StoryWeaver · AI 导演';
export const VERSION = '0.4.0-beta';
const MAX_BODY = 64 * 1024;
const isStr = (v) => typeof v === 'string';
const isBool = (v) => typeof v === 'boolean';
const isInt = (v) => Number.isInteger(v);

export const DEFAULTS = {
  modUrl: 'http://127.0.0.1:25585',
  token: '',
  runDir: '',
  hostPort: 25584,
  wakerEnabled: true,
  wakeTypes: WAKE_TYPES.slice(),
  pollMs: 5000,
  minWakeIntervalMs: 30000,
  dialogueMinIntervalSeconds: 0,
  newTaskCooldownSeconds: 120,
  maxNewTasksPerWake: 2,
  maxNewTasksPerHour: 6,
  keepSpecialTags: false,
  styleRole: DEFAULT_ROLE,
  persona: '',
  writeAiChapters: true,
  appendAuthorMain: true,
  appendAuthorSide: true,
  mapViewEnabled: true,
  loreStrictness: 'standard',
  appendRewardsEnabled: true,
  rewardRulePreset: 'standard',
  learningEnabled: true,
  learningMaxEntries: 80,
  learningInjectLimit: 5,
  qualityGateRetries: 2,
  codexAutoBuild: true,
  modelSource: 'api',
  apiBaseUrl: API_HOST_DEFAULTS.apiBaseUrl,
  apiModel: API_HOST_DEFAULTS.apiModel,
  apiKey: '',
  apiTimeoutSeconds: 60,
  apiMaxSteps: 8,
};

const ENUMS = {
  loreStrictness: ['strict', 'standard', 'loose'],
  rewardRulePreset: ['none', 'standard', 'generous', 'strict', 'claim'],
};

// R48/R51: 理赔 raises the mod reward caps to a generous but safe ceiling (总量 ≤4096，不卡死；XP 不变；blacklist kept).
const REIMBURSE_REWARD_PATCH = {
  'rewards.maxPerQuest': 32,
  'rewards.maxItemCount': 128,
  'rewards.maxXp': 100000,
  'rewards.maxXpLevels': 10000,
  'rewards.maxRandomBonus': 16,
  'rewards.maxTotalItemCount': 4096,
};

export function mergeConfig(current, patch, { hostPortLocked = false } = {}) {
  const next = { ...DEFAULTS, ...current };
  const p = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  const bad = (key, why) => { throw new Error(`设置项 ${key} 无效：${why}`); };
  for (const [key, val] of Object.entries(p)) {
    switch (key) {
      case 'token':
      case 'runDir':
      case 'apiBaseUrl':
      case 'apiModel':
      case 'persona': {
        if (!isStr(val)) bad(key, '需要文字');
        if (key === 'apiBaseUrl' && val.trim() && !/^https?:\/\/[^\s]+$/i.test(val.trim())) bad(key, '需要 http(s) 地址');
        next[key] = key === 'apiBaseUrl' ? val.trim().replace(/\/+$/, '') : val.trim();
        break;
      }
      case 'apiKey': {
        if (!isStr(val)) bad(key, '需要文字');
        if (val.trim()) next.apiKey = val.trim(); // empty = keep existing (write-only)
        break;
      }
      case 'modUrl': {
        if (!isStr(val)) bad(key, '需要文字');
        try { next.modUrl = normalizeModUrl(val); } catch (e) { bad(key, e.message); }
        break;
      }
      case 'hostPort': {
        if (hostPortLocked) break;
        if (!isInt(val) || val < 1024 || val > 65535) bad(key, '端口需为 1024-65535 的整数');
        next.hostPort = val;
        break;
      }
      case 'modelSource': {
        if (val !== 'api') bad(key, '独立宿主只支持 API 模式（自己填 Key）');
        next.modelSource = 'api';
        break;
      }
      case 'wakerEnabled':
      case 'keepSpecialTags':
      case 'writeAiChapters':
      case 'appendAuthorMain':
      case 'appendAuthorSide':
      case 'mapViewEnabled':
      case 'appendRewardsEnabled':
      case 'learningEnabled':
      case 'codexAutoBuild': {
        if (!isBool(val)) bad(key, '需要 开/关');
        next[key] = val;
        break;
      }
      case 'pollMs':
      case 'minWakeIntervalMs':
      case 'newTaskCooldownSeconds': {
        if (!isInt(val) || val < 0 || val > 3600000) bad(key, '需要 0-3600000 的整数');
        next[key] = val;
        break;
      }
      case 'dialogueMinIntervalSeconds':
      case 'learningMaxEntries':
      case 'qualityGateRetries': {
        if (!isInt(val) || val < 0 || val > 100000) bad(key, '需要非负整数');
        next[key] = val;
        break;
      }
      case 'learningInjectLimit':
      case 'maxNewTasksPerWake':
      case 'maxNewTasksPerHour':
      case 'apiTimeoutSeconds':
      case 'apiMaxSteps': {
        if (!isInt(val) || val < 1 || val > 3600) bad(key, '需要正整数');
        next[key] = val;
        break;
      }
      case 'styleRole': {
        if (!isStr(val) || !findRole(val)) bad(key, '未知角色卡');
        next.styleRole = val;
        break;
      }
      case 'loreStrictness':
      case 'rewardRulePreset': {
        if (!ENUMS[key].includes(val)) bad(key, '可选值 ' + ENUMS[key].join('/'));
        next[key] = val;
        break;
      }
      case 'wakeTypes': {
        if (!Array.isArray(val) || val.some((x) => !WAKE_TYPES.includes(x))) bad(key, '需要唤醒类型列表');
        next.wakeTypes = [...new Set(val)];
        break;
      }
      default:
        bad(key, '未知设置项');
    }
  }
  return next;
}

function loadJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
function saveJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

export async function startHost(opts = {}) {
  const hostDir = path.resolve(opts.hostDir || process.env.STORYWEAVER_HOST_DIR || process.cwd());
  fs.mkdirSync(hostDir, { recursive: true });
  const configFile = path.join(hostDir, 'host-config.json');
  const stateFile = path.join(hostDir, 'waker-state.json');
  const metricsFile = path.join(hostDir, 'metrics.json');
  const uiFile = path.join(HERE, 'ui.html');
  const env = opts.env || process.env;
  const log = opts.log || ((m) => console.log(`[${new Date().toISOString()}] [storyweaver-host] ${m}`));
  let cfg = mergeConfig(DEFAULTS, loadJson(configFile) || {});
  cfg.modelSource = 'api';
  const envRunDir = env.STORYWEAVER_RUN_DIR ? String(env.STORYWEAVER_RUN_DIR) : '';
  if (envRunDir) cfg.runDir = envRunDir;
  const envModUrl = env.STORYWEAVER_MOD_URL ? normalizeModUrl(String(env.STORYWEAVER_MOD_URL)) : '';
  if (envModUrl) cfg.modUrl = envModUrl;
  const lanPort = Number(env.STORYWEAVER_HOST_PORT || 0) || 0;
  const port = opts.port !== undefined ? Number(opts.port) : (lanPort || cfg.hostPort);
  try { saveJsonAtomic(configFile, cfg); } catch { /* ignore */ }

  const value = () => cfg;
  const persist = () => saveJsonAtomic(configFile, cfg);
  const effectiveToken = () => {
    if (env.STORYWEAVER_MOD_TOKEN) return String(env.STORYWEAVER_MOD_TOKEN);
    if (cfg.token) return cfg.token;
    if (cfg.runDir) return r44.parseModToml(path.join(cfg.runDir, 'config', 'storyweaver-common.toml')).token || '';
    return '';
  };
  const publicConfig = () => ({ ...cfg, token: '', apiKey: '', apiKeyConfigured: apiKeyConfigured(cfg), keyConfigured: apiKeyConfigured(cfg) });
  const snapshotRoot = () => path.join(cfg.runDir || hostDir, '.snapshots');
  const mctx = () => ({ modUrl: cfg.modUrl, token: effectiveToken(), runDir: cfg.runDir, snapshotRoot: snapshotRoot() });
  const bridge = async (method, urlPath, body) => {
    const m = mctx();
    const base = normalizeModUrl(m.modUrl);
    const headers = {};
    if (m.token) headers.Authorization = 'Bearer ' + m.token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + urlPath, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('mod bridge HTTP ' + res.status + ': ' + text.slice(0, 160)); }
    if (!res.ok || data.ok === false) throw new Error('mod bridge HTTP ' + res.status + ': ' + (data.error || text.slice(0, 160)));
    return data;
  };
  const modJson = (method, urlPath, body) => bridge(method, urlPath, body);
  const currentWorld = async () => {
    try { const st = await bridge('GET', '/state'); if (st && st.world) return String(st.world); } catch { /* offline */ }
    const s = loadState(stateFile);
    return s.world || '';
  };
  const currentPlayer = async () => {
    try {
      const st = await bridge('GET', '/state');
      const p = Array.isArray(st.players) && st.players[0];
      if (p) return typeof p === 'string' ? p : (p.name || p.player || p.username || null);
    } catch { /* offline */ }
    return null;
  };
  const modConfig = async () => { try { return (await bridge('GET', '/config')).config || {}; } catch { return null; } };

  function loadGateContext() {
    // Returns { world, runDir, roleId, codex, unlocked, chapters } using live mod state when possible.
    return (async () => {
      const world = await currentWorld();
      if (!world || !cfg.runDir) return null;
      let codex = null;
      try { const c = loadCodex(cfg.runDir, world); if (c && c.built) codex = c; } catch { codex = null; }
      let unlocked = null;
      try {
        const player = await currentPlayer();
        if (player) unlocked = computeUnlockedSet(await bridge('GET', '/ftb/progress?player=' + encodeURIComponent(player)));
      } catch { unlocked = null; }
      let chapters = [];
      try { chapters = (await bridge('GET', '/ftb/chapters')).chapters || []; } catch { chapters = []; }
      return { world, runDir: cfg.runDir, roleId: cfg.styleRole || DEFAULT_ROLE, codex, unlocked, chapters };
    })();
  }
  const fail = (msg) => { throw new Error(msg); };
  const bump = (name, amount = 1, cat = null) => { try { const m = getMetrics(metricsFile); // keep host metrics light
      m.counters = m.counters || {}; m.counters[name] = (Number(m.counters[name]) || 0) + amount; m.updatedAtMs = Date.now(); saveJsonAtomic(metricsFile, m);
    } catch { /* ignore */ } };

  // ---- Local (plugin-parity) tools ----
  const worldNow = async () => await currentWorld();
  const runDirNow = () => cfg.runDir || fail('还没有找到游戏运行目录（请先在向导里安装或进入世界）');
  const memFileNow = async () => memoryFileFor(runDirNow(), await worldNow());
  const loadStoreFor = async () => {
    const world = await worldNow();
    const file = memoryFileFor(runDirNow(), world);
    let store;
    try { store = fs.existsSync(file) ? loadMemory(file) : emptyMemory(world); } catch { store = emptyMemory(world); }
    return { world, file, store };
  };
  const LOCAL_TOOLS = [
    {
      name: 'codex_write',
      description: '世界书 + 剧情书（codex，saves/<world>/storyweaver/codex.json）。先 storyweaver_ftb_book 通读，再写入 storybook/worldbook（增量 upsert，replace=true 全量重建）。',
      parameters: { type: 'object', properties: { replace: { type: 'boolean' }, storybook: { type: 'object' }, worldbook: { type: 'object' }, notes: { type: 'string' }, readNextOffset: { type: 'integer' } } },
      run: async ({ mctx: m, args }) => {
        const world = await worldNow();
        let knownChapters = null;
        try { knownChapters = new Set(((await bridge('GET', '/ftb/chapters')).chapters || []).map((c) => String(c.code || '').toUpperCase())); } catch { knownChapters = null; }
        const r = mergeCodex(m.runDir, world, args || {}, { knownChapters });
        return JSON.stringify({ ok: true, world, file: r.file, ...r.report, ...codexSummary(r.codex) });
      },
    },
    {
      name: 'codex_query',
      description: 'R37 查询世界书/剧情书：按关键词或 keys 匹配已启用条目，只返回已解锁（或常驻）的条目，同时返回剧情书卷列表。',
      parameters: { type: 'object', properties: { query: { type: 'string' }, keys: { type: 'array', items: { type: 'string' } }, limit: { type: 'integer' }, includeLocked: { type: 'boolean' } } },
      run: async ({ mctx: m, args }) => {
        const a = args || {};
        const world = await worldNow();
        let unlocked = null;
        try { const p = await currentPlayer(); if (p) unlocked = computeUnlockedSet(await bridge('GET', '/ftb/progress?player=' + encodeURIComponent(p))); } catch { unlocked = null; }
        return JSON.stringify(queryCodex(m.runDir, world, { query: a.query, keys: a.keys, limit: a.limit, includeLocked: a.includeLocked === true, unlocked }));
      },
    },
    {
      name: 'recall',
      description: 'R39 世界书式检索：按关键词从作者世界书/剧情书（仅已解锁）+ 记忆取回带标签文本，按预算裁剪。',
      parameters: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'integer' }, budget: { type: 'integer' }, includeWorldbook: { type: 'boolean' }, includeMemory: { type: 'boolean' } } },
      run: async ({ mctx: m, args }) => {
        const a = args || {};
        const world = await worldNow();
        const g = (await loadGateContext()) || {};
        const st = await loadStoreFor();
        const res = recall({ codex: g.codex || null, memory: st.store, query: a.query || '', unlocked: g.unlocked || null, world, limit: a.limit, budget: a.budget, includeMemory: a.includeMemory, includeWorldbook: a.includeWorldbook });
        bump('recallCalls', 1);
        return JSON.stringify({ ...res, file: { memory: st.file } });
      },
    },
    {
      name: 'memory',
      description: 'R38 记忆神殿（saves/<world>/storyweaver/memory.json）。action: stats/list/add_*/consolidate/update/set_status/remove/clear/rollback/compact/migrate。',
      parameters: { type: 'object', properties: { action: { type: 'string' }, id: { type: 'string' }, kind: { type: 'string' }, name: { type: 'string' }, text: { type: 'string' }, title: { type: 'string' }, summary: { type: 'string' }, type: { type: 'string' }, source: { type: 'string' }, keys: { type: 'array', items: { type: 'string' } }, sources: { type: 'array', items: { type: 'string' } }, related: { type: 'array', items: { type: 'string' } }, refs: { type: 'array', items: { type: 'string' } }, confidence: { type: 'number' }, importance: { type: 'number' }, status: { type: 'string' }, layer: { type: 'string' }, steps: { type: 'integer' }, limit: { type: 'integer' }, query: { type: 'string' } } },
      run: async ({ args }) => {
        const a = args || {};
        const world = await worldNow();
        const file = memoryFileFor(runDirNow(), world);
        const result = runMemoryAction(file, a, { world });
        if ((a.action || 'stats') !== 'stats' && !String(a.action || 'stats').startsWith('list_')) bump('memoryWrites', 1);
        return JSON.stringify({ ...result, world, file });
      },
    },
    {
      name: 'learn',
      description: 'R29 经验库（saves/<world>/storyweaver/learnings.json）。action: add/list/update/set_status/remove/clear/rollback/compact/inject_preview。',
      parameters: { type: 'object', properties: { action: { type: 'string' }, id: { type: 'string' }, kind: { type: 'string' }, text: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } }, evidence: { type: 'string' }, confidence: { type: 'number' }, status: { type: 'string' }, limit: { type: 'integer' }, context: { type: 'string' }, steps: { type: 'integer' } } },
      run: async ({ args }) => {
        const world = await worldNow();
        const file = learningFileFor(runDirNow(), world);
        const result = runLearningAction(file, args || {}, { maxEntries: Number(cfg.learningMaxEntries) || DEFAULTS.learningMaxEntries });
        return JSON.stringify({ ...result, world });
      },
    },
    {
      name: 'metrics',
      description: 'R29 指标：读取或重置宿主侧指标（metrics.json）。',
      parameters: { type: 'object', properties: { action: { type: 'string', enum: ['get', 'reset'] } } },
      run: async ({ args }) => {
        const action = (args && args.action) || 'get';
        if (action === 'reset') return JSON.stringify({ ok: true, ...resetMetrics(metricsFile) });
        if (action !== 'get') throw new Error('action must be get or reset');
        return JSON.stringify({ ok: true, file: metricsFile, ...getMetrics(metricsFile) });
      },
    },
  ];
  const ALL_TOOLS = [...MOD_TOOLS.map((d) => ({ ...d, type: 'mod' })), ...SNAPSHOT_TOOLS.map((d) => ({ ...d, type: 'snapshot' })), ...LOCAL_TOOLS.map((d) => ({ ...d, type: 'local' }))];

  function makeTool(def) {
    let styleState = { wakeMs: null, roleId: null, say: 0, title: 0 };
    const narrationRecent = [];
    let gateState = { wakeMs: null, failures: 0 };
    return {
      name: 'storyweaver_' + def.name,
      description: def.description || '',
      parameters: def.parameters || { type: 'object', properties: {} },
      async execute(rawArgs) {
        let a = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
        const v = value();
        let pendingNarration = null;
        if ((def.name === 'say' || def.name === 'title') && !v.keepSpecialTags) a = sanitizeNarrationArgs(def.name, a);
        if ((def.name === 'ftb_book' || def.name === 'ftb_list_chapters' || def.name === 'ftb_list_quests') && v.mapViewEnabled === false) {
          fail('map view disabled: quest map viewing is turned off by settings (mapViewEnabled=false); rely on storyweaver_codex_query and storyweaver_memory, or ask the player');
        }
        if (def.name === 'say' || def.name === 'title') {
          let language = null;
          try { const c = await modConfig(); language = (c && (c['settings.language'] || c.language)) || null; } catch { language = null; }
          const langCheck = validateNarrationArgsLanguage(def.name, a, language);
          if (!langCheck.ok) fail(langCheck.reason);
          const roleId = v.styleRole || DEFAULT_ROLE;
          const role = findRole(roleId) || findRole(DEFAULT_ROLE);
          const text = def.name === 'say' ? String(a.message || '') : [a.title, a.subtitle].filter((x) => typeof x === 'string' && x.trim()).join(' ');
          const wakeMs = loadState(stateFile).lastWakeMs || 0;
          if (styleState.wakeMs !== wakeMs || styleState.roleId !== roleId) styleState = { wakeMs, roleId, say: 0, title: 0 };
          const perWake = def.name === 'say' ? Number(role.style.maxSayPerWake) : Number(role.style.maxTitlePerWake);
          const used = def.name === 'say' ? styleState.say : styleState.title;
          if (Number.isFinite(perWake) && perWake >= 0 && used >= perWake) {
            bump('styleGateRejected', 1, 'style');
            throw new Error(`style gate rejected ${def.name} (per-wake limit reached: ${used}/${perWake} for role ${role.name}); stay silent until the next wake`);
          }
          const verdict = validateStyleText(text, { roleId, kind: def.name, recent: narrationRecent });
          if (!verdict.ok) {
            bump('styleGateRejected', 1, 'style');
            throw new Error(`style gate rejected ${def.name} (role ${role.name}); rewrite it and call storyweaver_${def.name} again:\n${verdict.issues.map((it) => `- ${it.rule}: ${it.reason}`).join('\n')}`);
          }
          const gateCtx = await loadGateContext().catch(() => null);
          if (gateCtx && gateCtx.codex && gateCtx.unlocked) {
            const sp = validateSpoilers(text, { codex: gateCtx.codex, unlocked: gateCtx.unlocked, roleId });
            if (!sp.ok) {
              bump('spoilerGateRejected', 1, 'spoiler');
              throw new Error(`spoiler gate rejected ${def.name} (role ${role.name}); rewrite without unlocking-progress leaks:\n${sp.issues.map((it) => `- ${it.rule}: ${it.reason}`).join('\n')}`);
            }
          }
          pendingNarration = { kind: def.name, text };
        }
        let gatePassedFirst = false;
        if (def.name === 'ftb_write_chapter') {
          bump('writeAttempts', 1);
          let modState = null;
          try { modState = await bridge('GET', '/state'); } catch { modState = null; }
          if (modState && modState.rewardRules) {
            const gate = validateChapter(a, { ...modState.rewardRules, appendRewardsEnabled: v.appendRewardsEnabled !== false });
            const extra = [];
            try {
              const roleId = v.styleRole || DEFAULT_ROLE;
              const sv = validateChapterStyle(a, { roleId });
              for (const it of sv.issues || []) extra.push({ path: it.path || 'style', rule: it.rule || 'style', reason: it.reason || 'style violation' });
              const gateCtx = await loadGateContext().catch(() => null);
              if (gateCtx && gateCtx.codex && gateCtx.unlocked) {
                const sp = validateSpoilers(chapterText(a), { codex: gateCtx.codex, unlocked: gateCtx.unlocked, roleId });
                for (const it of sp.issues || []) extra.push({ path: 'spoilers', rule: 'spoiler', reason: it.reason });
              }
              if (gateCtx) {
                const norm = (s) => String(s || '').toUpperCase();
                const appendTo = typeof a.appendTo === 'string' ? a.appendTo.trim() : '';
                if (!appendTo) {
                  if (v.writeAiChapters === false) extra.push({ path: 'scope', rule: 'writing scope', reason: 'AI-written side chapters are turned off (writeAiChapters=false); enable it in Writing scope settings or only append to author chapters' });
                } else if (Array.isArray(gateCtx.chapters)) {
                  const target = gateCtx.chapters.find((c) => c && (norm(c.filename) === norm(appendTo) || norm(c.code) === norm(appendTo)));
                  if (target) {
                    const layer = String(target.layer || target.origin || '');
                    const owner = target.origin ? String(target.origin) : (layer === 'ai_side' ? 'ai' : 'author');
                    if (owner === 'ai') {
                      if (v.writeAiChapters === false) extra.push({ path: 'scope', rule: 'writing scope', reason: `AI-written chapters are turned off (writeAiChapters=false); cannot append to AI-owned chapter ${appendTo}` });
                    } else {
                      const code = norm(target.code);
                      const sb = gateCtx.codex && gateCtx.codex.storybook ? gateCtx.codex.storybook : null;
                      const hasVol = (arr) => Array.isArray(arr) && arr.some((x) => norm(x && x.code) === code);
                      const isMain = sb ? (hasVol(sb.mainline) || (!hasVol(sb.sideline) && !hasVol(sb.tutorial))) : true;
                      if (isMain && v.appendAuthorMain === false) extra.push({ path: 'scope', rule: 'writing scope', reason: 'appending to author main-line chapters is turned off (appendAuthorMain=false)' });
                      else if (!isMain && v.appendAuthorSide === false) extra.push({ path: 'scope', rule: 'writing scope', reason: 'appending to author side-line chapters is turned off (appendAuthorSide=false)' });
                    }
                  }
                }
              }
              if (v.loreStrictness === 'strict' && modState && Array.isArray(modState.mods)) {
                const loaded = new Set(modState.mods.map((m) => String((m && m.id) || '').toLowerCase()).filter(Boolean));
                loaded.add('minecraft');
                for (const q of Array.isArray(a.quests) ? a.quests : []) {
                  if (!q || typeof q !== 'object') continue;
                  const ids = [];
                  for (const t of Array.isArray(q.tasks) ? q.tasks : []) if (t && typeof t.item === 'string') ids.push(t.item);
                  for (const r of Array.isArray(q.rewards) ? q.rewards : []) { if (r && typeof r.item === 'string') ids.push(r.item); for (const it of Array.isArray(r && r.items) ? r.items : []) if (it && typeof it.item === 'string') ids.push(it.item); }
                  for (const id of ids) {
                    const ns = String(id).includes(':') ? String(id).split(':')[0].toLowerCase() : 'minecraft';
                    if (!loaded.has(ns)) extra.push({ path: 'lore', rule: 'lore strictness', reason: `strict lore: item "${id}" is not from a loaded modpack namespace (${ns})` });
                  }
                }
              }
            } catch (e) { log('style/spoiler gate failed: ' + (e && e.message ? e.message : e)); }
            if (extra.length) {
              const seen = new Set(gate.issues.map((it) => it.path));
              gate.issues = [...gate.issues, ...extra.filter((it) => !seen.has(it.path))];
              gate.ok = false;
            }
            const wakeMs = loadState(stateFile).lastWakeMs || 0;
            if (gateState.wakeMs !== wakeMs) gateState = { wakeMs, failures: 0 };
            if (!gate.ok) {
              gateState.failures++;
              bump('writeGateRejected', 1, categoryForIssues(gate.issues));
              const maxAttempts = 1 + Math.max(0, Number(v.qualityGateRetries ?? DEFAULTS.qualityGateRetries));
              const lines = gate.issues.slice(0, 20).map((it) => `- ${it.path || '(chapter)'}: ${it.reason}`).join('\n');
              if (gateState.failures >= maxAttempts) {
                bump('writeGateExhausted', 1);
                throw new Error(`quality gate rejected chapter (attempt ${gateState.failures}/${maxAttempts} - retry budget exhausted; stop retrying this wake and report):\n${lines}`);
              }
              throw new Error(`quality gate rejected chapter (attempt ${gateState.failures}/${maxAttempts}; fix the listed fields and call storyweaver_ftb_write_chapter again):\n${lines}`);
            }
            gatePassedFirst = gateState.failures === 0;
          }
          // auto snapshot before every chapter write (abort if it fails)
          const baseName = (typeof a.appendTo === 'string' && a.appendTo.trim()) ? a.appendTo.trim() : a.filename;
          let snapName = null; let snapErr = null;
          for (let attempt = 1; attempt <= 5; attempt++) {
            const candidate = autoSnapshotName(baseName, attempt);
            try {
              await snapshotCreate({ ...mctx() }, { name: candidate }, (mm, uu, bb) => modCall(mctx(), mm, uu, bb));
              snapName = candidate; break;
            } catch (error) {
              snapErr = error;
              if (!/snapshot already exists/.test(String(error && error.message ? error.message : error))) break;
            }
          }
          if (!snapName) throw new Error('auto snapshot before ftb_write_chapter failed, write aborted: ' + (snapErr && snapErr.message ? snapErr.message : snapErr));
          a = { ...a, snapshot: snapName };
        }
        let result;
        try {
          if (def.type === 'mod' || def.type === 'snapshot') result = await def.call(mctx(), a);
          else result = await def.run({ mctx: mctx(), value: v, args: a });
        } catch (error) {
          if (def.name === 'ftb_write_chapter') bump('writeModError', 1, 'mod_bridge');
          throw error;
        }
        if (def.name === 'ftb_write_chapter') {
          bump('writeSuccess', 1);
          if (gatePassedFirst) bump('writeFirstTrySuccess', 1);
          gateState.failures = 0;
        }
        if (pendingNarration) {
          narrationRecent.unshift(pendingNarration.text);
          if (narrationRecent.length > 12) narrationRecent.length = 12;
          if (pendingNarration.kind === 'say') styleState.say += 1; else styleState.title += 1;
        }
        return result;
      },
    };
  }
  const toolMap = new Map(ALL_TOOLS.map((def) => { const t = makeTool(def); return [t.name, t]; }));
  const toolSchemas = [...toolMap.values()].map((t) => ({ name: t.name, description: t.description || '', parameters: t.parameters || { type: 'object', properties: {} } }));
  const executeToolForApi = async (name, args) => {
    const tool = toolMap.get(name);
    if (!tool) throw new Error('unknown tool: ' + name);
    const out = await tool.execute(args);
    return typeof out === 'string' ? out : JSON.stringify(out ?? null);
  };

  // ---- Waker (always API mode in standalone host) ----
  const apiClient = () => createApiClient({
    baseUrl: cfg.apiBaseUrl, apiKey: cfg.apiKey, model: cfg.apiModel,
    timeoutMs: Math.max(1000, (Number(cfg.apiTimeoutSeconds) || 60) * 1000),
    maxSteps: Number(cfg.apiMaxSteps) || 8,
    tools: toolSchemas, executeTool: executeToolForApi, stateDir: hostDir, log: (m) => log('api: ' + m),
  });
  const wakerConfig = () => {
    const v = cfg;
    return {
      modUrl: v.modUrl, token: effectiveToken(), wakerEnabled: v.wakerEnabled && apiKeyConfigured(v),
      wakeTypes: v.wakeTypes, pollMs: v.pollMs, minWakeIntervalMs: v.minWakeIntervalMs,
      dialogueMinIntervalSeconds: v.dialogueMinIntervalSeconds, keepSpecialTags: v.keepSpecialTags,
      styleRole: v.styleRole, persona: v.persona, writeAiChapters: v.writeAiChapters, appendAuthorMain: v.appendAuthorMain,
      appendAuthorSide: v.appendAuthorSide, mapViewEnabled: v.mapViewEnabled, loreStrictness: v.loreStrictness,
      appendRewardsEnabled: v.appendRewardsEnabled, rewardRulePreset: v.rewardRulePreset,
      maxNewTasksPerWake: v.maxNewTasksPerWake, newTaskCooldownSeconds: v.newTaskCooldownSeconds,
      maxNewTasksPerHour: v.maxNewTasksPerHour, learningEnabled: v.learningEnabled, learningInjectLimit: v.learningInjectLimit,
      modelSource: 'api', apiBaseUrl: v.apiBaseUrl, apiModel: v.apiModel, apiKey: v.apiKey,
      apiTimeoutSeconds: v.apiTimeoutSeconds, apiMaxSteps: v.apiMaxSteps,
    };
  };
  const worldFor = (stateInfo, events) => {
    if (stateInfo && typeof stateInfo.world === 'string' && stateInfo.world) return stateInfo.world;
    const s = loadState(stateFile);
    if (s.world) return s.world;
    for (const e of events || []) { const d = (e && e.data) || {}; if (typeof d.world === 'string' && d.world) return d.world; }
    return '';
  };
  const providers = {
    learningProvider: async (stateInfo, events) => {
      if (cfg.learningEnabled === false) return '';
      const world = worldFor(stateInfo, events);
      if (!world || !cfg.runDir) return '';
      try {
        const store = loadLearningStore(learningFileFor(cfg.runDir, world));
        const ctx = world + ' ' + (events || []).map((e) => e.type + ' ' + JSON.stringify(e.data || {})).join(' ');
        return injectLearnings(store, ctx, { limit: Number(cfg.learningInjectLimit) || DEFAULTS.learningInjectLimit });
      } catch (e) { log('learning injection failed: ' + (e && e.message ? e.message : e)); return ''; }
    },
    firstReadProvider: async (stateInfo, state) => {
      if (cfg.codexAutoBuild === false) return null;
      const world = worldFor(stateInfo, []);
      if (!world || !cfg.runDir) return null;
      const key = 'world:' + world;
      if (state && state.autoFirstReadKey === key) return null;
      try {
        const cx = loadCodex(cfg.runDir, world);
        if (cx) {
          const entries = cx.worldbook && Array.isArray(cx.worldbook.entries) ? cx.worldbook.entries.length : 0;
          const sb = cx.storybook || {};
          const vols = ['mainline', 'sideline', 'tutorial'].reduce((n, k) => n + (Array.isArray(sb[k]) ? sb[k].length : 0), 0);
          const started = (Number(cx.readNextOffset) || 0) > 0 || entries > 0 || vols > 0 || cx.built === true || (typeof cx.notes === 'string' && cx.notes.includes('跳过'));
          if (started) return null;
        }
        return { key, event: { seq: 0, type: 'first_read', data: { world, note: '首次进入这个世界：先用一两句向玩家问好（storyweaver_say），然后调用 storyweaver_ftb_book 分页阅读全部章节，建立世界书/剧情书；不想现在做可先告知玩家可在管理面板跳过或重建。' } } };
      } catch (e) { log('first read provider failed: ' + (e && e.message ? e.message : e)); return null; }
    },
    codexProvider: async (stateInfo) => {
      const world = worldFor(stateInfo, []); if (!world || !cfg.runDir) return '';
      try {
        const cx = loadCodex(cfg.runDir, world);
        if (!cx) return cfg.codexAutoBuild === false ? '世界书/剧情书自动建立已关闭；如需引用可用 storyweaver_ftb_book 与 storyweaver_codex_query。' : codexPromptSummary(null);
        if (!cx.built) {
          const e0 = cx.worldbook && Array.isArray(cx.worldbook.entries) ? cx.worldbook.entries.length : 0;
          const sb0 = cx.storybook || {}; const v0 = ['mainline', 'sideline', 'tutorial'].reduce((n, k) => n + (Array.isArray(sb0[k]) ? sb0[k].length : 0), 0);
          if (e0 > 0 || v0 > 0 || (Number(cx.readNextOffset) || 0) > 0) return codexPromptSummary(cx);
          return '世界书/剧情书尚未建立；首次进世界会自动通读，也可由玩家在管理面板跳过或重建。';
        }
        const eb = cx.worldbook && Array.isArray(cx.worldbook.entries) ? cx.worldbook.entries.length : 0;
        const sbB = cx.storybook || {}; const vb = ['mainline', 'sideline', 'tutorial'].reduce((n, k) => n + (Array.isArray(sbB[k]) ? sbB[k].length : 0), 0);
        if ((typeof cx.notes === 'string' && cx.notes.includes('跳过')) || eb + vb === 0) return '世界书/剧情书已跳过首次通读（可在管理面板「重建通读」）。';
        return codexPromptSummary(cx);
      } catch (e) { log('codex provider failed: ' + (e && e.message ? e.message : e)); return ''; }
    },
    memoryProvider: async (stateInfo, events) => {
      const world = worldFor(stateInfo, events); if (!world || !cfg.runDir) return '';
      try {
        const file = memoryFileFor(cfg.runDir, world);
        const store = fs.existsSync(file) ? loadMemory(file) : emptyMemory(world);
        const added = mergeShortEvents(store, events || [], { maxShort: 60 });
        if (added > 0) { store.updatedAtMs = Date.now(); saveMemory(file, store); }
        return memoryPromptSummary(store);
      } catch (e) { log('memory provider failed: ' + (e && e.message ? e.message : e)); return ''; }
    },
    recallProvider: async (stateInfo, events) => {
      const world = worldFor(stateInfo, events); if (!world || !cfg.runDir) return '';
      try {
        const g = (await loadGateContext()) || {};
        const st = await loadStoreFor();
        const ctxText = (events || []).map((e) => { const d = (e && e.data) || {}; return [e && e.type, d.player || '', Array.isArray(d.players) ? d.players.join(' ') : '', d.message || '', d.title || '', d.name || '', d.entity || '', d.code || ''].filter(Boolean).join(' '); }).join(' ');
        const res = recall({ codex: g.codex || null, memory: st.store, query: ctxText, unlocked: g.unlocked || null, world, budget: RECALL_DEFAULT_BUDGET });
        if (res.worldbook.length + res.memories.length > 0) bump('recallInjected', 1);
        return res.text;
      } catch (e) { log('recall provider failed: ' + (e && e.message ? e.message : e)); return ''; }
    },
  };
  let stopWaker = null;
  if (opts.waker !== false) {
    log('waker loop starting; state file ' + stateFile);
    stopWaker = startWakerLoop({
      stateFile, client: { async createSession() { return 'standalone-host'; }, async selectModel() {}, async promptSession() {} },
      resolveClient: () => apiClient(),
      getConfig: wakerConfig, cwd: cfg.runDir || hostDir, preset: 'standalone-host',
      ...providers,
      log: (m) => log(m), logError: (m) => console.error(m),
    });
  }

  // ---- Diagnostics / setup helpers ----
  async function diagnoseReport() {
    let modOk = false; let modError = ''; let state = null;
    try { state = await bridge('GET', '/state'); modOk = true; } catch (e) { modError = e && e.message ? e.message : String(e); }
    const world = state?.world || loadState(stateFile).world || '';
    let codex = {}; let memory = {};
    if (world && cfg.runDir) {
      try { const cx = loadCodex(cfg.runDir, world); if (cx) codex = codexSummary(cx); } catch { /* ignore */ }
      try { memory = memoryStats(await loadStoreFor()); } catch { /* ignore */ }
    }
    const checks = [
      { name: 'AI 思考来源', ok: apiKeyConfigured(cfg) && !!cfg.apiBaseUrl, detail: cfg.apiModel },
      { name: '游戏连接', ok: modOk, detail: modOk ? '正常' : (modError || '连不上') },
      { name: '游戏运行目录', ok: !!cfg.runDir && fs.existsSync(cfg.runDir), detail: cfg.runDir || '未设置' },
      { name: '世界书与剧情书', ok: !!codex.built, detail: codex.built ? `${codex.entryCount} 条` : '尚未建立' },
      { name: '唤醒与播报', ok: cfg.wakerEnabled === true, detail: cfg.wakerEnabled ? '开启' : '已暂停' },
      { name: '播报开关', ok: (await modConfig() || {})['settings.narration'] !== false, detail: (await modConfig() || {})['settings.narration'] === false ? '已在游戏内静音' : '正常' },
    ];
    return { ok: true, product: PRODUCT, version: VERSION, summary: checks.every((c) => c.ok) ? '一切正常' : '有几项需要检查', checks, mod: { ok: modOk, error: modError }, world, codex, memory, settings: publicConfig() };
  }

  // ---- HTTP ----
  const send = (res, status, body, type = 'application/json; charset=utf-8') => {
    const data = type.startsWith('application/json') ? JSON.stringify(body) : body;
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': 'http://127.0.0.1', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  };
  const readBody = (req) => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(new Error('body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { resolve(undefined); } });
    req.on('error', reject);
  });
  const localRequest = (req) => {
    const addr = String(req.socket.remoteAddress || '');
    return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
  };
  const server = http.createServer(async (req, res) => {
    try {
      if (!localRequest(req)) return send(res, 403, { ok: false, error: '仅本机可访问' });
      const url = new URL(req.url, 'http://127.0.0.1');
      const p = url.pathname;
      if (req.method === 'GET' && (p === '/' || p === '/index.html' || p === '/ui')) {
        const html = fs.readFileSync(uiFile, 'utf8');
        return send(res, 200, html, 'text/html; charset=utf-8');
      }
      if (req.method === 'GET' && p === '/api/health') {
        return send(res, 200, { ok: true, product: PRODUCT, version: VERSION, mode: 'standalone', apiKeyConfigured: apiKeyConfigured(cfg), port });
      }
      if (req.method === 'GET' && p === '/api/catalog') {
        return send(res, 200, { ok: true, product: PRODUCT, version: VERSION, categories: CATALOG, roles: roleSummaries() });
      }
      if (req.method === 'GET' && p === '/api/status') {
        let modOk = false; let modError = ''; let st = null;
        try { st = await bridge('GET', '/state'); modOk = true; } catch (e) { modError = e && e.message ? e.message : String(e); }
        const world = st?.world || loadState(stateFile).world || '';
        let codex = null; let memory = null; let metrics = null; let wstate = loadState(stateFile);
        try { if (world && cfg.runDir) { const cx = loadCodex(cfg.runDir, world); if (cx) codex = codexSummary(cx); } } catch { /* ignore */ }
        try { memory = memoryStats(await loadStoreFor()); } catch { /* ignore */ }
        try { const m = getMetrics(metricsFile); metrics = m.counters || {}; } catch { /* ignore */ }
        let modCfg = null; try { modCfg = await modConfig(); } catch { modCfg = null; }
        let wakeSummary = null;
        try { const sid = String(wstate.sessionId || '').replace(/[^A-Za-z0-9._-]/g, '_'); if (sid) wakeSummary = loadJson(path.join(hostDir, `api-${sid}-summary.json`)); } catch { wakeSummary = null; }
        return send(res, 200, {
          ok: true, product: PRODUCT, version: VERSION, mode: 'standalone', hostDir, port, config: publicConfig(),
          mod: { ok: modOk, error: modError, state: st }, world, codex, memory, metrics, modConfig: modCfg,
          waker: { lastSeq: wstate.lastSeq, lastWakeMs: wstate.lastWakeMs, sessionId: wstate.sessionId, autoFirstReadKey: wstate.autoFirstReadKey, paused: cfg.wakerEnabled !== true },
          wakeSummary: wakeSummary ? { wakes: wakeSummary.wakes, lastWake: wakeSummary.lastWake } : null,
        });
      }
      if (req.method === 'GET' && p === '/api/settings') {
        let modCfg = null; try { modCfg = await modConfig(); } catch { modCfg = null; }
        return send(res, 200, { ok: true, product: PRODUCT, version: VERSION, value: publicConfig(), modConfig: modCfg, jar: r44.findModJar([path.resolve(HERE, '..', '..', 'dist'), path.resolve(HERE, '..', '..', 'mod', 'build', 'libs')]) });
      }
      if (req.method === 'POST' && p === '/api/settings') {
        const body = await readBody(req);
        if (!body || typeof body !== 'object' || !body.patch || typeof body.patch !== 'object') return send(res, 400, { ok: false, error: '需要 patch 对象' });
        const next = mergeConfig(cfg, body.patch, { hostPortLocked: true });
        cfg = next;
        persist();
        if (body.patch.rewardRulePreset === 'claim') {
          try { await bridge('POST', '/config', { patch: REIMBURSE_REWARD_PATCH }); } catch (e) { log('raise reward caps failed: ' + (e && e.message ? e.message : e)); }
        }
        return send(res, 200, { ok: true, value: publicConfig() });
      }
      if (req.method === 'POST' && p === '/api/api-test') {
        const body = (await readBody(req)) || {};
        const baseUrl = typeof body.apiBaseUrl === 'string' && body.apiBaseUrl.trim() ? body.apiBaseUrl.trim() : cfg.apiBaseUrl;
        const model = typeof body.apiModel === 'string' && body.apiModel.trim() ? body.apiModel.trim() : cfg.apiModel;
        const apiKey = typeof body.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : cfg.apiKey;
        const r = await testApiConnection({ baseUrl, apiKey, model, timeoutMs: Math.max(3000, (Number(cfg.apiTimeoutSeconds) || 60) * 1000) });
        return send(res, 200, { ...r, apiKey: undefined });
      }
      if (req.method === 'POST' && p === '/api/modconfig') {
        const body = (await readBody(req)) || {};
        try {
          if (body.patch && typeof body.patch === 'object') {
            const r = await bridge('POST', '/config', { patch: body.patch });
            return send(res, 200, { ok: true, config: r.config });
          }
          const r = await bridge('GET', '/config');
          return send(res, 200, { ok: true, config: r.config });
        } catch (e) { return send(res, 200, { ok: false, error: r44.humanizeError(e, cfg.modUrl) }); }
      }
      if (req.method === 'POST' && p === '/api/setup') {
        const body = (await readBody(req)) || {};
        const action = body.action || 'status';
        try {
          if (action === 'scan') {
            const instances = r44.scanInstances(cfg.runDir ? [cfg.runDir] : []);
            const modJarEnv = process.env.STORYWEAVER_MOD_JAR;
            const jar = (modJarEnv && fs.existsSync(modJarEnv) ? modJarEnv : null) || r44.findModJar([
              path.resolve(HERE, '..', '..', 'dist'),
              path.resolve(HERE, '..', '..', 'mod', 'build', 'libs'),
              path.resolve(HERE, '..', 'mod'),
              ...(cfg.runDir ? [path.join(cfg.runDir, 'mods')] : []),
            ]);
            return send(res, 200, { ok: true, instances, jar, runDir: cfg.runDir });
          }
          if (action === 'install') {
            if (!body.runDir) throw new Error('请选择一个整合包实例');
            const modJarEnv = process.env.STORYWEAVER_MOD_JAR;
            const jar = body.jarPath || (modJarEnv && fs.existsSync(modJarEnv) ? modJarEnv : null) || r44.findModJar([
              path.resolve(HERE, '..', '..', 'dist'),
              path.resolve(HERE, '..', '..', 'mod', 'build', 'libs'),
              path.resolve(HERE, '..', 'mod'),
              ...(cfg.runDir ? [path.join(cfg.runDir, 'mods')] : []),
            ]);
            const r = r44.installToInstance(body.runDir, jar);
            cfg.runDir = r.runDir; cfg.modUrl = normalizeModUrl(r.modUrl); if (r.token) cfg.token = r.token; persist();
            return send(res, 200, { ok: true, ...r, jarPath: r.jarPath, runDir: r.runDir });
          }
          if (action === 'baseline') {
            if (!cfg.runDir) throw new Error('还没有游戏运行目录');
            const world = body.world || await currentWorld();
            const r = r44.createBaseline(cfg.runDir, world);
            return send(res, 200, r);
          }
          if (action === 'cleanup') {
            if (!cfg.runDir) throw new Error('还没有游戏运行目录');
            const world = body.world || await currentWorld();
            const r = await r44.cleanupToBaseline(cfg.runDir, world, (u, b) => bridge('POST', u, b));
            return send(res, 200, r);
          }
          if (action === 'diagnose') {
            const d = await diagnoseReport();
            const r = r44.exportDiagnostics({ ...d, pluginDir: hostDir, runDir: cfg.runDir, modOk: d.mod.ok, modError: d.mod.error, players: d.mod?.state?.players?.length || 0, role: findRole(cfg.styleRole)?.name || cfg.styleRole, paused: cfg.wakerEnabled !== true, muted: false, writingStopped: cfg.writeAiChapters === false || cfg.appendAuthorMain === false, exportDir: cfg.runDir || hostDir });
            return send(res, 200, { ...r, checks: d.checks, summary: d.summary });
          }
          const d = await diagnoseReport();
          return send(res, 200, d);
        } catch (e) { return send(res, 200, { ok: false, error: r44.humanizeError(e, cfg.modUrl) }); }
      }
      if (req.method === 'POST' && p === '/api/manage') {
        const body = (await readBody(req)) || {};
        const action = body.action || 'status';
        try {
          if (action === 'pause') { cfg.wakerEnabled = !body.on; persist(); return send(res, 200, { ok: true, wakerEnabled: cfg.wakerEnabled }); }
          if (action === 'mute') { const r = await bridge('POST', '/config', { patch: { 'settings.narration': !body.on } }); return send(res, 200, { ok: true, narration: r.config?.['settings.narration'] }); }
          if (action === 'stopWriting') { cfg.writeAiChapters = cfg.appendAuthorMain = cfg.appendAuthorSide = !body.on; persist(); return send(res, 200, { ok: true }); }
          if (action === 'codex_skip') {
            const world = await currentWorld(); if (!world || !cfg.runDir) throw new Error('需要先进入世界');
            const cx = emptyCodex(world); cx.built = true; cx.builtAtMs = Date.now(); cx.notes = '已跳过首次通读（可随时在管理面板「重建通读」）';
            saveCodex(cfg.runDir, world, cx); return send(res, 200, { ok: true, notes: cx.notes });
          }
          if (action === 'codex_rebuild') {
            const world = await currentWorld(); if (!world || !cfg.runDir) throw new Error('需要先进入世界');
            const cx = emptyCodex(world); cx.notes = '重建通读待开始：下次唤醒将按 readNextOffset=0 重新通读任务书';
            saveCodex(cfg.runDir, world, cx);
            const ws = loadState(stateFile); if (ws.autoFirstReadKey === 'world:' + world) { ws.autoFirstReadKey = ''; saveState(stateFile, ws); }
            return send(res, 200, { ok: true, notes: cx.notes });
          }
          return send(res, 400, { ok: false, error: 'unknown manage action' });
        } catch (e) { return send(res, 200, { ok: false, error: r44.humanizeError(e, cfg.modUrl) }); }
      }
      if (req.method === 'POST' && p === '/api/shutdown') {
        send(res, 200, { ok: true });
        setTimeout(() => { try { if (stopWaker) stopWaker(); } catch { /* ignore */ } server.close(); if (opts.exitOnShutdown !== false) process.exit(0); }, 150);
        return;
      }
      return send(res, 404, { ok: false, error: 'not found' });
    } catch (e) {
      try { send(res, 500, { ok: false, error: e && e.message ? e.message : String(e) }); } catch { /* ignore */ }
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const actualPort = server.address()?.port || port;
  log(`listening on http://127.0.0.1:${actualPort} (host dir ${hostDir})`);
  return {
    server, port: actualPort, hostDir, getConfig: () => cfg, publicConfig, diagnoseReport, tools: toolMap,
    async stop() { try { if (stopWaker) stopWaker(); } catch { /* ignore */ } await new Promise((r) => server.close(r)); },
  };
}

// StoryWeaver event waker: polls the mod's /events feed and prompts a DSH session
// (agent preset `storyweaver`) when something noteworthy happens.
// First wake creates the session; later wakes reuse the sessionId kept in the state file.
// R18 hardening: epoch reset when the game restarts (EventStore seq starts over), paged
// /events pulls (512/page), quest_completed dedupe (code + sorted players), session
// rebuild + one retry on prompt failure, atomic state save, timestamped logs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DshApi } from './dsh-api.mjs';
import { readModToken } from './mcp-server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const MOD_URL = (process.env.STORYWEAVER_MOD_URL || 'http://127.0.0.1:25585').replace(/\/+$/, '');
// DSH exports DSH_WEB_URL to tools it spawns; the GUI port is not stable across launches.
const DSH_URL = process.env.STORYWEAVER_DSH_URL || process.env.DSH_WEB_URL || 'http://127.0.0.1:56532';
const CWD = process.env.STORYWEAVER_CWD || REPO;
const PRESET = process.env.STORYWEAVER_DSH_PRESET || 'storyweaver';
const POLL_MS = Number(process.env.STORYWEAVER_POLL_MS || 5000);
export const WAKE_TYPES = (process.env.STORYWEAVER_WAKE_TYPES || 'player_join,player_leave,player_death,advancement,quest_completed,player_message')
  .split(',').map((s) => s.trim()).filter(Boolean);
const STATE_FILE = process.env.STORYWEAVER_WAKER_STATE || path.join(HERE, '.waker-state.json');
// R19: merge wakes that arrive within this window (default 30s); 0 disables the coalescing.
export const MIN_WAKE_INTERVAL_MS = Number(process.env.STORYWEAVER_MIN_WAKE_INTERVAL_MS ?? 30000);

const PAGE_LIMIT = 512;
const MAX_PAGES = 40; // ponytail: 40 pages = ~20k events per tick; raise only if a tick ever starves the 512-event ring
export const MAX_QUEST_KEYS = 1000;

const stamp = () => new Date().toISOString();
function log(msg) { console.log(`[${stamp()}] [storyweaver-waker] ${msg}`); }
function logErr(msg) { console.error(`[${stamp()}] [storyweaver-waker] ${msg}`); }

export function loadState(file) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('state is not an object');
    return {
      lastSeq: Number.isFinite(s.lastSeq) ? s.lastSeq : 0,
      sessionId: typeof s.sessionId === 'string' && s.sessionId ? s.sessionId : null,
      world: typeof s.world === 'string' && s.world ? s.world : null,
      wokenQuestKeys: Array.isArray(s.wokenQuestKeys) ? s.wokenQuestKeys.filter((k) => typeof k === 'string') : [],
      lastWakeMs: Number.isFinite(s.lastWakeMs) ? s.lastWakeMs : 0,
    };
  } catch {
    return { lastSeq: 0, sessionId: null, world: null, wokenQuestKeys: [], lastWakeMs: 0 };
  }
}

export function saveState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, file);
}

async function fetchEvents(modUrl, token, since, limit) {
  const res = await fetch(modUrl + '/events?since=' + since + '&limit=' + limit, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error('mod /events HTTP ' + res.status);
  const data = await res.json();
  return Array.isArray(data.events) ? data.events : [];
}

async function fetchAllEvents(modUrl, token, since) {
  const all = [];
  let cursor = since || 0;
  for (let pages = 0; pages < MAX_PAGES; pages++) {
    const page = await fetchEvents(modUrl, token, cursor, PAGE_LIMIT);
    if (!page.length) break;
    all.push(...page);
    const last = page.reduce((m, e) => Math.max(m, Number(e.seq) || 0), cursor);
    if (page.length < PAGE_LIMIT || last <= cursor) break;
    cursor = last;
  }
  return all;
}

async function fetchState(modUrl, token) {
  try {
    const res = await fetch(modUrl + '/state', {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return {};
    return await res.json();
  } catch {
    return {};
  }
}

export function buildPrompt(events, state = {}) {
  const language = state.language || 'zh_cn';
  const channels = Array.isArray(state.channels) ? state.channels : ['chat', 'title'];
  const channelText = channels.length
    ? '当前启用的播报频道：' + channels.join(', ') + '。只能使用已启用的频道，未启用的 say/title 会被拒绝。'
    : '当前没有启用的播报频道（say/title 会被拒绝），只更新剧情书与任务书。';
  return [
    '【StoryWeaver 事件】',
    ...events.map((e) => '- [seq ' + e.seq + '] ' + e.type + ': ' + JSON.stringify(e.data)),
    '',
    '语言设置：' + language + '。请用该语言写作、写任务与播报。' + channelText,
    '你是 StoryWeaver 剧情主持人。先用 mcp__storyweaver__get_state 和 get_events 看看当前世界和玩家（必要时 ftb_list_chapters / ftb_get_progress 看任务书），再用 story_get 读剧情书并按预设维护 story.json（story_set_worldview / story_open_chapter / story_add_summary），然后为上面的事件续写剧情或派发任务（ftb_write_chapter + ftb_reload）；需要时用 say / title 播报给玩家。只回一句简短总结，不要长文。',
    'player_message 是玩家直接对你说话（聊天前缀开头或 /storyweaver ask），优先回应。若 say / title 返回 narration rate limited，不要重试，等下一条事件再播报。',
  ].join('\n');
}

export function questKey(event) {
  const d = event?.data || {};
  const players = Array.isArray(d.players) ? d.players : (d.player ? [d.player] : []);
  return String(d.code || '') + '|' + [...new Set(players.map(String))].sort().join(',');
}

// Keep the state coherent with a (possibly restarted) game server:
// - world change -> new world: reset seq, drop the old session, clear quest dedupe keys
// - latestSeq < lastSeq -> EventStore seq restarted (game restart): reset seq + clear quest keys
export function syncEpoch(state, stateInfo, { logChanges = true } = {}) {
  const notes = [];
  if (!Array.isArray(state.wokenQuestKeys)) state.wokenQuestKeys = [];
  const world = stateInfo && typeof stateInfo.world === 'string' && stateInfo.world ? stateInfo.world : null;
  if (world && state.world && state.world !== world) {
    notes.push(`world changed (${state.world} -> ${world}): resetting lastSeq, session and quest keys`);
    state.world = world;
    state.lastSeq = 0;
    state.sessionId = null;
    state.wokenQuestKeys = [];
  } else if (world && !state.world) {
    state.world = world;
  }
  const latestSeq = Number.isFinite(stateInfo?.latestSeq) ? stateInfo.latestSeq : null;
  if (latestSeq !== null && latestSeq < (state.lastSeq || 0)) {
    notes.push(`seq epoch reset (latestSeq ${latestSeq} < lastSeq ${state.lastSeq})`);
    state.lastSeq = 0;
    state.wokenQuestKeys = [];
  }
  if (logChanges) for (const n of notes) log(n);
  return notes;
}

export async function wakeOnce(opts) {
  const { state, modUrl, token, dsh } = opts;
  const wakeTypes = opts.wakeTypes ?? WAKE_TYPES;
  const quiet = opts.log === false;
  const stateInfo = await fetchState(modUrl, token);
  const notes = syncEpoch(state, stateInfo, { logChanges: !quiet });
  const events = await fetchAllEvents(modUrl, token, state.lastSeq || 0);
  const latest = events.reduce((m, e) => Math.max(m, e.seq || 0), state.lastSeq || 0);
  const seen = new Set(state.wokenQuestKeys || []);
  const hits = [];
  for (const e of events) {
    if (!wakeTypes.includes(e.type)) continue;
    if (e.type === 'quest_completed') {
      const k = questKey(e);
      if (seen.has(k)) {
        if (!quiet) log('ignored duplicate quest_completed: ' + k);
        continue;
      }
      seen.add(k); // also collapse duplicates inside the same batch
    }
    hits.push(e);
  }
  if (!hits.length) { state.lastSeq = latest; return { woke: false, events: [], notes }; }
  const now = opts.now ?? Date.now();
  const minInterval = opts.minWakeIntervalMs ?? MIN_WAKE_INTERVAL_MS;
  if (minInterval > 0 && state.lastWakeMs && now - state.lastWakeMs < minInterval) {
    if (!quiet) log(`deferring ${hits.length} event(s): min wake interval ${minInterval}ms (last wake ${now - state.lastWakeMs}ms ago)`);
    return { woke: false, deferred: true, events: hits, notes };
  }
  const api = dsh || new DshApi(opts.dshUrl || DSH_URL);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (!state.sessionId) {
        state.sessionId = await api.createSession({ cwd: opts.cwd || CWD, agentPreset: opts.preset || PRESET });
        // A DSH session created through the API has no model until selectModel is called.
        const selection = opts.model ?? (await api.modelCatalog()).default;
        if (!selection) throw new Error('DSH modelCatalog has no default model; pass opts.model');
        await api.selectModel(state.sessionId, selection);
      }
      await api.promptSession(state.sessionId, buildPrompt(hits, stateInfo));
      break;
    } catch (e) {
      state.sessionId = null;
      if (attempt === 0) {
        if (!quiet) log('prompt failed (' + (e?.message ?? e) + '); recreating session and retrying once');
        continue;
      }
      throw e;
    }
  }
  state.lastSeq = latest;
  state.lastWakeMs = now;
  for (const e of hits) {
    if (e.type !== 'quest_completed') continue;
    const k = questKey(e);
    if (!state.wokenQuestKeys.includes(k)) state.wokenQuestKeys.push(k);
  }
  if (state.wokenQuestKeys.length > MAX_QUEST_KEYS) state.wokenQuestKeys = state.wokenQuestKeys.slice(-MAX_QUEST_KEYS);
  return { woke: true, events: hits, sessionId: state.sessionId, notes };
}

async function main() {
  const token = readModToken();
  const state = loadState(STATE_FILE);
  log(`watching ${MOD_URL} -> DSH ${DSH_URL} preset=${PRESET} types=${WAKE_TYPES.join(',')} every ${POLL_MS}ms`);
  for (;;) {
    try {
      const r = await wakeOnce({ state, modUrl: MOD_URL, token, dshUrl: DSH_URL });
      saveState(STATE_FILE, state);
      if (r.woke) log(`woke session ${r.sessionId} for ${r.events.map((e) => e.type).join(', ')} (lastSeq=${state.lastSeq})`);
    } catch (e) {
      logErr('tick failed: ' + (e?.message ?? e));
      try { saveState(STATE_FILE, state); } catch (se) { logErr('state save failed: ' + (se?.message ?? se)); }
    }
    if (process.argv.includes('--once')) return;
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main().catch((e) => { logErr('fatal: ' + (e?.message ?? e)); process.exit(1); });

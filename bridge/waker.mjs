// StoryWeaver event waker: polls the mod's /events feed and prompts a DSH session
// (agent preset `storyweaver`) when something noteworthy happens.
// First wake creates the session; later wakes reuse the sessionId kept in the state file.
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
export const WAKE_TYPES = (process.env.STORYWEAVER_WAKE_TYPES || 'player_join,player_leave,player_death,advancement,quest_completed')
  .split(',').map((s) => s.trim()).filter(Boolean);
const STATE_FILE = process.env.STORYWEAVER_WAKER_STATE || path.join(HERE, '.waker-state.json');

function loadState(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { lastSeq: 0, sessionId: null }; }
}
function saveState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2));
}

async function fetchEvents(modUrl, token, since) {
  const res = await fetch(modUrl + '/events?since=' + since + '&limit=512', {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error('mod /events HTTP ' + res.status);
  const data = await res.json();
  return Array.isArray(data.events) ? data.events : [];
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
  ].join('\n');
}

export async function wakeOnce(opts) {
  const { state, modUrl, token, dsh } = opts;
  const wakeTypes = opts.wakeTypes ?? WAKE_TYPES;
  const events = await fetchEvents(modUrl, token, state.lastSeq || 0);
  const latest = events.reduce((m, e) => Math.max(m, e.seq || 0), state.lastSeq || 0);
  const hit = events.filter((e) => wakeTypes.includes(e.type));
  if (!hit.length) { state.lastSeq = latest; return { woke: false, events: [] }; }
  const api = dsh || new DshApi(opts.dshUrl || DSH_URL);
  if (!state.sessionId) {
    state.sessionId = await api.createSession({ cwd: opts.cwd || CWD, agentPreset: opts.preset || PRESET });
    // A DSH session created through the API has no model until selectModel is called.
    const selection = opts.model ?? (await api.modelCatalog()).default;
    if (!selection) throw new Error('DSH modelCatalog has no default model; pass opts.model');
    await api.selectModel(state.sessionId, selection);
  }
  const stateInfo = await fetchState(modUrl, token);
  await api.promptSession(state.sessionId, buildPrompt(hit, stateInfo));
  state.lastSeq = latest;
  return { woke: true, events: hit, sessionId: state.sessionId };
}

async function main() {
  const token = readModToken();
  const state = loadState(STATE_FILE);
  console.log(`[storyweaver-waker] watching ${MOD_URL} -> DSH ${DSH_URL} preset=${PRESET} types=${WAKE_TYPES.join(',')} every ${POLL_MS}ms`);
  for (;;) {
    try {
      const r = await wakeOnce({ state, modUrl: MOD_URL, token, dshUrl: DSH_URL });
      saveState(STATE_FILE, state);
      if (r.woke) console.log(`[storyweaver-waker] woke session ${r.sessionId} for ${r.events.map((e) => e.type).join(', ')} (lastSeq=${state.lastSeq})`);
    } catch (e) {
      console.error('[storyweaver-waker] tick failed: ' + (e?.message ?? e));
    }
    if (process.argv.includes('--once')) return;
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main().catch((e) => { console.error('[storyweaver-waker] fatal: ' + (e?.message ?? e)); process.exit(1); });

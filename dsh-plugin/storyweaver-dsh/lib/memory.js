import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** R38 memory palace: author worldbook/storybook stay read-only in codex.json; this store is AI-writable. */
export const MEMORY_VERSION = 1;
export const MEDIUM_KINDS = ['chapter', 'day', 'arc', 'summary', 'scene', 'other'];
export const LONG_KINDS = [
  'character', 'place', 'faction', 'item', 'concept', 'rule', 'history', 'term',
  'relation', 'fact', 'player_preference', 'pitfall', 'pattern',
];
export const LONG_STATUSES = ['active', 'pending', 'disabled', 'archived'];
export const SHORT_CAP_DEFAULT = 60;
export const MEDIUM_CAP_DEFAULT = 200;
export const LONG_CAP_DEFAULT = 200;
export const ARCHIVE_CAP = 50;
export const HISTORY_CAP = 20;
export const SHORT_TEXT_MAX = 500;
const SKIP_EVENT_TYPES = new Set(['chat', 'event_summary']);

export function memoryFileFor(runDir, world) {
  return path.join(String(runDir), 'saves', String(world), 'storyweaver', 'memory.json');
}

export function emptyMemory(world = '') {
  return {
    version: MEMORY_VERSION,
    world,
    updatedAtMs: 0,
    nextId: 1,
    shortTerm: { entries: [] },
    mediumTerm: { entries: [] },
    longTerm: { entries: [] },
    archive: { short: [], medium: [], long: [] },
    legacy: { learningsIds: [], storyHashes: [] },
    history: [],
  };
}

function repairMemoryShape(store, file) {
  const bad = () => new Error(`memory store has invalid shape: ${file}`);
  if (!store || typeof store !== 'object' || Array.isArray(store)) throw bad();
  if (!store.shortTerm || !Array.isArray(store.shortTerm.entries)) throw bad();
  if (!store.mediumTerm || !Array.isArray(store.mediumTerm.entries)) throw bad();
  if (!store.longTerm || !Array.isArray(store.longTerm.entries)) throw bad();
  if (!store.archive || typeof store.archive !== 'object') throw bad();
  for (const k of ['short', 'medium', 'long']) if (!Array.isArray(store.archive[k])) throw bad();
  if (!store.legacy || typeof store.legacy !== 'object') store.legacy = { learningsIds: [], storyHashes: [] };
  if (!Array.isArray(store.legacy.learningsIds)) store.legacy.learningsIds = [];
  if (!Array.isArray(store.legacy.storyHashes)) store.legacy.storyHashes = [];
  if (!Array.isArray(store.history)) store.history = [];
  if (!Number.isFinite(store.nextId) || store.nextId < 1) store.nextId = 1;
  return store;
}

export function loadMemory(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return emptyMemory('');
    throw e;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new Error(`memory store is not valid JSON (${file}): ${e && e.message ? e.message : e}`);
  }
  return repairMemoryShape(parsed, file);
}

export function saveMemory(file, store) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

function textOf(value, what, min, max) {
  if (typeof value !== 'string') throw new Error(`${what} must be a string`);
  const t = value.trim();
  if (t.length < min || t.length > max) throw new Error(`${what} must be ${min}-${max} characters`);
  return t;
}

function optionalText(value, what, max) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error(`${what} must be a string`);
  const t = value.trim();
  if (t.length > max) throw new Error(`${what} must be at most ${max} characters`);
  return t;
}

function stringList(value, what, maxItems, maxLen) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`${what} must be an array of strings`);
  if (value.length > maxItems) throw new Error(`${what} must contain at most ${maxItems} items`);
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string') throw new Error(`${what} must be an array of strings`);
    const t = item.trim();
    if (!t) continue;
    if (t.length > maxLen) throw new Error(`${what} items must be at most ${maxLen} characters`);
    out.push(t);
  }
  return [...new Set(out)];
}

function numRange(value, what, min, max, dflt) {
  if (value === undefined || value === null) return dflt;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${what} must be a number in [${min}, ${max}]`);
  return n;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function pushHistory(store, action, now) {
  store.history.push({
    timeMs: now,
    action,
    prev: {
      nextId: store.nextId,
      shortTerm: clone(store.shortTerm),
      mediumTerm: clone(store.mediumTerm),
      longTerm: clone(store.longTerm),
      archive: clone(store.archive),
      legacy: clone(store.legacy),
    },
  });
  while (store.history.length > HISTORY_CAP) store.history.shift();
}

function trimArchive(list) {
  while (list.length > ARCHIVE_CAP) list.shift();
}

function shortTermPush(store, entry, maxShort) {
  store.shortTerm.entries.push(entry);
  while (store.shortTerm.entries.length > maxShort) {
    store.archive.short.push(store.shortTerm.entries.shift());
    trimArchive(store.archive.short);
  }
}

export function addShortEntry(store, input, opts = {}) {
  const now = opts.now ?? Date.now();
  const maxShort = opts.maxShort ?? SHORT_CAP_DEFAULT;
  const entry = {
    id: `s${store.nextId++}`,
    type: optionalText(input.type, 'type', 32) || 'note',
    text: textOf(input.text, 'text', 1, SHORT_TEXT_MAX),
    timeMs: Number.isFinite(Number(input.timeMs)) ? Number(input.timeMs) : now,
    source: optionalText(input.source, 'source', 120) || 'ai',
  };
  if (input.seq !== undefined && Number.isFinite(Number(input.seq))) entry.seq = Number(input.seq);
  shortTermPush(store, entry, maxShort);
  return entry;
}

export function describeEvent(e) {
  const d = (e && e.data && typeof e.data === 'object') ? e.data : {};
  const type = String((e && e.type) || 'event');
  const s = (v, max = 120) => {
    const t = typeof v === 'string' ? v : JSON.stringify(v);
    return t && t.length > max ? t.slice(0, max) + '…' : (t || '');
  };
  switch (type) {
    case 'player_message': return { type: 'dialogue', text: `${s(d.player || '玩家', 40)}：${s(d.message, 300)}` };
    case 'player_join': return { type, text: `玩家加入：${s(d.player || d.name || '?')}` };
    case 'player_leave': return { type, text: `玩家离开：${s(d.player || d.name || '?')}` };
    case 'player_death': return { type, text: `玩家死亡：${s(d.player || '?')}（${s(d.cause || '未知原因')}）` };
    case 'advancement': return { type, text: `成就达成：${s(d.title || d.advancement || '?')} [${s(d.advancement, 120)}]` };
    case 'quest_completed': {
      const players = Array.isArray(d.players) ? d.players.join(', ') : (d.player || '');
      return { type, text: `任务完成：${s(d.title || '?', 120)} [${s(d.code, 40)}]${players ? ' by ' + s(players, 60) : ''}` };
    }
    case 'mob_kill': return { type, text: `击杀：${s(d.name || d.entity || '?', 80)} [${s(d.entity, 120)}]${d.boss ? '（Boss）' : ''} by ${s(d.player || '?')}` };
    case 'dimension_change': return { type, text: `${s(d.player || '?')} 切换维度：${s(d.from, 80)} -> ${s(d.to, 80)}` };
    case 'sleep': return { type, text: `${s(d.player || '?')} 睡了一觉（${s(d.result || '?', 40)}）` };
    case 'night_start': return { type, text: `夜幕降临（第 ${s(d.day ?? '?')} 天，timeOfDay=${s(d.timeOfDay ?? '?')}）` };
    case 'dawn_start': return { type, text: `黎明破晓（第 ${s(d.day ?? '?')} 天，timeOfDay=${s(d.timeOfDay ?? '?')}）` };
    case 'new_day': return { type, text: `新的一天（第 ${s(d.day ?? '?')} 天）` };
    case 'craft': return { type, text: `合成：${s(d.item || '?')} ×${s(d.count ?? 1)}` };
    case 'smelt': return { type, text: `熔炼：${s(d.item || '?')} ×${s(d.count ?? 1)}` };
    case 'item_pickup': return { type, text: `拾取：${s(d.item || '?')} ×${s(d.count ?? 1)}` };
    case 'block_place': return { type, text: `放置方块：${s(d.block || '?')}` };
    case 'block_break': return { type, text: `破坏方块：${s(d.block || '?')}` };
    default: return { type, text: `${type}: ${s(d, 240)}` };
  }
}

export function mergeShortEvents(store, events, opts = {}) {
  const now = opts.now ?? Date.now();
  const maxShort = opts.maxShort ?? SHORT_CAP_DEFAULT;
  const list = Array.isArray(events) ? events : [];
  const prepared = [];
  for (const e of list) {
    if (!e || typeof e !== 'object') continue;
    const type = String(e.type || 'event');
    if (SKIP_EVENT_TYPES.has(type)) continue;
    const d = describeEvent(e);
    const text = String(d.text || '').trim();
    if (!text) continue;
    prepared.push({ type: d.type, text: text.length > SHORT_TEXT_MAX ? text.slice(0, SHORT_TEXT_MAX - 1) + '…' : text, seq: e.seq, timeMs: Number.isFinite(Number(e.timeMs)) ? Number(e.timeMs) : now });
  }
  if (!prepared.length) return 0;
  pushHistory(store, 'short_buffer', now);
  for (const p of prepared) {
    const entry = { id: `s${store.nextId++}`, type: optionalText(p.type, 'type', 32) || 'note', text: p.text, timeMs: p.timeMs, source: 'waker' };
    if (p.seq !== undefined && Number.isFinite(Number(p.seq))) entry.seq = Number(p.seq);
    shortTermPush(store, entry, maxShort);
  }
  return prepared.length;
}

function mediumPush(store, entry, maxMedium) {
  store.mediumTerm.entries.push(entry);
  while (store.mediumTerm.entries.length > maxMedium) {
    store.archive.medium.push(store.mediumTerm.entries.shift());
    trimArchive(store.archive.medium);
  }
}

export function addMediumEntry(store, input, opts = {}) {
  const now = opts.now ?? Date.now();
  const maxMedium = opts.maxMedium ?? MEDIUM_CAP_DEFAULT;
  const kind = optionalText(input.kind, 'kind', 24) || 'arc';
  if (!MEDIUM_KINDS.includes(kind)) throw new Error(`kind must be one of ${MEDIUM_KINDS.join('|')}`);
  const entry = {
    id: `m${store.nextId++}`,
    kind,
    title: textOf(input.title, 'title', 1, 120),
    summary: textOf(input.summary, 'summary', 1, 2000),
    refs: stringList(input.refs, 'refs', 20, 200),
    importance: numRange(input.importance, 'importance', 0, 1, 0.4),
    source: optionalText(input.source, 'source', 120) || 'ai',
    timeMs: Number.isFinite(Number(input.timeMs)) ? Number(input.timeMs) : now,
    createdAtMs: now,
    updatedAtMs: now,
  };
  mediumPush(store, entry, maxMedium);
  return entry;
}

export function consolidateShort(store, input, opts = {}) {
  if (!store.shortTerm.entries.length) throw new Error('short-term memory is empty: nothing to consolidate');
  const now = opts.now ?? Date.now();
  const maxMedium = opts.maxMedium ?? MEDIUM_CAP_DEFAULT;
  const consumed = store.shortTerm.entries.length;
  for (const e of store.shortTerm.entries) {
    store.archive.short.push(e);
    trimArchive(store.archive.short);
  }
  store.shortTerm.entries = [];
  const entry = addMediumEntry(store, {
    kind: optionalText(input.kind, 'kind', 24) || 'arc',
    title: input.title,
    summary: input.summary,
    refs: input.refs,
    importance: input.importance ?? 0.6,
    source: 'short-term',
    timeMs: now,
  }, { now, maxMedium });
  return { medium: entry, consumed };
}

function longPush(store, entry, maxLong) {
  store.longTerm.entries.push(entry);
  while (store.longTerm.entries.length > maxLong) {
    store.archive.long.push(store.longTerm.entries.shift());
    trimArchive(store.archive.long);
  }
}

function buildLongEntry(store, input, opts) {
  const now = opts.now ?? Date.now();
  const kind = optionalText(input.kind, 'kind', 24);
  if (!LONG_KINDS.includes(kind)) throw new Error(`kind must be one of ${LONG_KINDS.join('|')}`);
  const text = textOf(input.text, 'text', 2, 1000);
  const confidence = numRange(input.confidence, 'confidence', 0, 1, 0.6);
  let status = optionalText(input.status, 'status', 16) || (confidence >= 0.6 ? 'active' : 'pending');
  if (!LONG_STATUSES.includes(status)) throw new Error(`status must be one of ${LONG_STATUSES.join('|')}`);
  const keys = stringList(input.keys !== undefined ? input.keys : input.tags, 'keys', 10, 32);
  const sources = stringList(input.sources, 'sources', 20, 200);
  const related = stringList(input.related, 'related', 10, 120);
  return {
    id: `g${store.nextId++}`,
    kind,
    name: optionalText(input.name, 'name', 80),
    text,
    keys,
    sources,
    related,
    confidence,
    importance: numRange(input.importance, 'importance', 0, 1, 0.5),
    status,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export function addLongEntry(store, input, opts = {}) {
  const maxLong = opts.maxLong ?? LONG_CAP_DEFAULT;
  const entry = buildLongEntry(store, input, opts);
  const dup = store.longTerm.entries.find((e) => e.kind === entry.kind && e.text === entry.text);
  if (dup) throw new Error(`duplicate memory entry: same kind and text already exists (${dup.id})`);
  longPush(store, entry, maxLong);
  return entry;
}

function findLong(store, id) {
  const idx = store.longTerm.entries.findIndex((e) => e.id === id);
  if (idx < 0) throw new Error(`memory entry not found: ${id}`);
  return idx;
}

export function updateLongEntry(store, id, patch, opts = {}) {
  const idx = findLong(store, id);
  const cur = store.longTerm.entries[idx];
  const next = { ...cur };
  if (patch.kind !== undefined) {
    const kind = textOf(patch.kind, 'kind', 1, 24);
    if (!LONG_KINDS.includes(kind)) throw new Error(`kind must be one of ${LONG_KINDS.join('|')}`);
    next.kind = kind;
  }
  if (patch.name !== undefined) next.name = optionalText(patch.name, 'name', 80);
  if (patch.text !== undefined) next.text = textOf(patch.text, 'text', 2, 1000);
  if (patch.keys !== undefined || patch.tags !== undefined) next.keys = stringList(patch.keys !== undefined ? patch.keys : patch.tags, 'keys', 10, 32);
  if (patch.sources !== undefined) next.sources = stringList(patch.sources, 'sources', 20, 200);
  if (patch.related !== undefined) next.related = stringList(patch.related, 'related', 10, 120);
  if (patch.confidence !== undefined) next.confidence = numRange(patch.confidence, 'confidence', 0, 1, cur.confidence);
  if (patch.importance !== undefined) next.importance = numRange(patch.importance, 'importance', 0, 1, cur.importance);
  if (patch.status !== undefined) {
    const status = textOf(patch.status, 'status', 1, 16);
    if (!LONG_STATUSES.includes(status)) throw new Error(`status must be one of ${LONG_STATUSES.join('|')}`);
    next.status = status;
  }
  const dup = store.longTerm.entries.find((e, i) => i !== idx && e.kind === next.kind && e.text === next.text);
  if (dup) throw new Error(`duplicate memory entry: same kind and text already exists (${dup.id})`);
  next.updatedAtMs = opts.now ?? Date.now();
  store.longTerm.entries[idx] = next;
  return next;
}

export function setLongStatus(store, id, status, opts = {}) {
  const idx = findLong(store, id);
  const s = textOf(status, 'status', 1, 16);
  if (!LONG_STATUSES.includes(s)) throw new Error(`status must be one of ${LONG_STATUSES.join('|')}`);
  store.longTerm.entries[idx].status = s;
  store.longTerm.entries[idx].updatedAtMs = opts.now ?? Date.now();
  return store.longTerm.entries[idx];
}

export function removeLongEntry(store, id, opts = {}) {
  const idx = findLong(store, id);
  const [entry] = store.longTerm.entries.splice(idx, 1);
  store.archive.long.push({ ...entry, archivedAtMs: opts.now ?? Date.now() });
  trimArchive(store.archive.long);
  return entry;
}

export function clearMemoryLayer(store, layer, opts = {}) {
  const l = String(layer || '').trim();
  if (!['short', 'medium', 'long', 'all'].includes(l)) throw new Error('layer must be one of short|medium|long|all');
  const cleared = { short: 0, medium: 0, long: 0 };
  if (l === 'short' || l === 'all') {
    cleared.short = store.shortTerm.entries.length;
    for (const e of store.shortTerm.entries) { store.archive.short.push(e); trimArchive(store.archive.short); }
    store.shortTerm.entries = [];
  }
  if (l === 'medium' || l === 'all') {
    cleared.medium = store.mediumTerm.entries.length;
    for (const e of store.mediumTerm.entries) { store.archive.medium.push(e); trimArchive(store.archive.medium); }
    store.mediumTerm.entries = [];
  }
  if (l === 'long' || l === 'all') {
    cleared.long = store.longTerm.entries.length;
    for (const e of store.longTerm.entries) { store.archive.long.push(e); trimArchive(store.archive.long); }
    store.longTerm.entries = [];
  }
  return cleared;
}

export function rollbackMemory(store, opts = {}) {
  const steps = opts.steps === undefined ? 1 : Number(opts.steps);
  if (!Number.isInteger(steps) || steps < 1 || steps > HISTORY_CAP) throw new Error(`steps must be an integer 1-${HISTORY_CAP}`);
  if (!store.history.length) throw new Error('no memory history to rollback');
  const n = Math.min(steps, store.history.length);
  const target = store.history[store.history.length - n];
  const prev = target.prev;
  store.nextId = prev.nextId;
  store.shortTerm = prev.shortTerm;
  store.mediumTerm = prev.mediumTerm;
  store.longTerm = prev.longTerm;
  store.archive = prev.archive;
  store.legacy = prev.legacy;
  store.history = store.history.slice(0, store.history.length - n);
  store.updatedAtMs = opts.now ?? Date.now();
  return { rolledBack: n, actions: [target.action] };
}

export function compactMemory(store) {
  const before = store.archive.short.length + store.archive.medium.length + store.archive.long.length;
  trimArchive(store.archive.short);
  trimArchive(store.archive.medium);
  trimArchive(store.archive.long);
  while (store.history.length > HISTORY_CAP) store.history.shift();
  const after = store.archive.short.length + store.archive.medium.length + store.archive.long.length;
  return { archiveTrimmed: before - after };
}

export function memoryStats(store) {
  const byStatus = {};
  const byKind = {};
  for (const s of LONG_STATUSES) byStatus[s] = 0;
  for (const e of store.longTerm.entries) {
    byStatus[e.status] = (byStatus[e.status] || 0) + 1;
    byKind[e.kind] = (byKind[e.kind] || 0) + 1;
  }
  return {
    short: store.shortTerm.entries.length,
    medium: store.mediumTerm.entries.length,
    long: store.longTerm.entries.length,
    longByKind: byKind,
    longByStatus: byStatus,
    archive: { short: store.archive.short.length, medium: store.archive.medium.length, long: store.archive.long.length },
    history: store.history.length,
    legacyLearningsImported: store.legacy.learningsIds.length,
    legacyStoryImported: store.legacy.storyHashes.length,
  };
}

function hashText(t) {
  return crypto.createHash('sha1').update(String(t)).digest('hex').slice(0, 16);
}

export function migrateMemory(store, opts = {}) {
  const now = opts.now ?? Date.now();
  const maxLong = opts.maxLong ?? LONG_CAP_DEFAULT;
  const maxMedium = opts.maxMedium ?? MEDIUM_CAP_DEFAULT;
  const report = { learningsAdded: 0, learningsSkipped: 0, storyAdded: 0, storySkipped: 0 };
  const seenIds = new Set(store.legacy.learningsIds);
  const seenHashes = new Set(store.legacy.storyHashes);
  const pendingLong = [];
  const learnings = opts.learnings && Array.isArray(opts.learnings.entries) ? opts.learnings.entries : [];
  for (const e of learnings) {
    if (!e || typeof e.text !== 'string' || !e.text.trim()) continue;
    const idKey = String(e.id || hashText(e.text));
    if (seenIds.has(idKey)) { report.learningsSkipped++; continue; }
    const kindMap = { world_fact: 'fact', player_preference: 'player_preference', pitfall: 'pitfall', pattern: 'pattern' };
    const kind = kindMap[e.kind] || 'fact';
    const text = e.text.trim().slice(0, 1000);
    if (store.longTerm.entries.some((x) => x.kind === kind && x.text === text)) { report.learningsSkipped++; seenIds.add(idKey); continue; }
    const status = ['active', 'pending', 'disabled'].includes(e.status) ? e.status : undefined;
    const entry = buildLongEntry(store, {
      kind,
      name: '',
      text,
      keys: Array.isArray(e.tags) ? e.tags : [],
      sources: [`legacy:learnings:${idKey}`],
      confidence: e.confidence !== undefined ? e.confidence : 0.6,
      importance: 0.5,
      status,
    }, { now, maxLong });
    pendingLong.push(entry);
    seenIds.add(idKey);
    report.learningsAdded++;
  }
  const summaries = opts.story && Array.isArray(opts.story.summaries) ? opts.story.summaries : [];
  const pendingMedium = [];
  for (const s of summaries) {
    const text = typeof s === 'string' ? s.trim() : (s && typeof s.text === 'string' ? s.text.trim() : '');
    if (!text) continue;
    const h = hashText(text);
    if (seenHashes.has(h)) { report.storySkipped++; continue; }
    const entry = {
      id: `m${store.nextId++}`,
      kind: 'summary',
      title: text.slice(0, 60),
      summary: text.slice(0, 2000),
      refs: [],
      importance: 0.3,
      source: 'legacy:story.json',
      timeMs: s && Number.isFinite(Number(s.timeMs)) ? Number(s.timeMs) : now,
      createdAtMs: now,
      updatedAtMs: now,
    };
    pendingMedium.push(entry);
    seenHashes.add(h);
    report.storyAdded++;
  }
  if (report.learningsAdded || report.storyAdded) {
    pushHistory(store, 'migrate', now);
    for (const e of pendingLong) longPush(store, e, maxLong);
    for (const e of pendingMedium) mediumPush(store, e, maxMedium);
  }
  store.legacy.learningsIds = [...seenIds];
  store.legacy.storyHashes = [...seenHashes].slice(-200);
  return report;
}

export function memoryPromptSummary(store) {
  const st = memoryStats(store);
  const lines = [];
  lines.push(`【记忆神殿（R38）】短期 ${st.short} 条 · 中期 ${st.medium} 条 · 长期 ${st.long} 条（active ${st.longByStatus.active || 0} / pending ${st.longByStatus.pending || 0} / disabled ${st.longByStatus.disabled || 0}）`);
  lines.push('记忆神殿是 AI 可写的记忆（作者的世界书/剧情书在 codex.json 中只读，两者互不覆盖）。用 storyweaver_memory 查看/写入/整理：短期（本轮事件缓冲，可用 consolidate 整理成中期摘要）、中期（章节/剧情摘要时间线）、长期（character/place/faction/item/concept/rule/history/term/relation/fact/player_preference/pitfall/pattern 实体卡与事实）。低置信(<0.6)默认进 pending；注入只取 active；可 list/update/set_status/remove/clear/rollback/compact。');
  const recent = store.shortTerm.entries.slice(-3);
  if (recent.length) {
    lines.push('最近短期记忆：' + recent.map((e) => `- (${e.id}) ${e.text}`).join(' / '));
  }
  return lines.join('\n');
}

export function listLongEntries(store, opts = {}) {
  const kind = opts.kind ? String(opts.kind) : '';
  const status = opts.status ? String(opts.status) : '';
  const q = opts.query ? String(opts.query).toLowerCase() : '';
  let list = store.longTerm.entries;
  if (kind) list = list.filter((e) => e.kind === kind);
  if (status) list = list.filter((e) => e.status === status);
  if (q) {
    const terms = q.split(/\s+/).filter(Boolean);
    list = list.filter((e) => {
      const hay = `${e.name || ''} ${e.text} ${(e.keys || []).join(' ')}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }
  return list;
}

export function runMemoryAction(file, args, opts = {}) {
  const a = args && typeof args === 'object' ? args : {};
  const action = a.action || 'stats';
  const now = opts.now ?? Date.now();
  const maxShort = opts.maxShort ?? SHORT_CAP_DEFAULT;
  const maxMedium = opts.maxMedium ?? MEDIUM_CAP_DEFAULT;
  const maxLong = opts.maxLong ?? LONG_CAP_DEFAULT;
  let exists = true;
  try { fs.accessSync(file); } catch { exists = false; }
  const store = exists ? loadMemory(file) : emptyMemory(opts.world || '');
  if (!exists && store.world !== '') store.world = opts.world || '';
  let result = {};

  if (action === 'stats') {
    return { ok: true, ...memoryStats(store) };
  }

  if (action === 'list_short') {
    const limit = Math.min(50, Math.max(1, Number(a.limit) || 20));
    return { ok: true, entries: store.shortTerm.entries.slice(-limit), total: store.shortTerm.entries.length };
  }
  if (action === 'list_medium') {
    const limit = Math.min(50, Math.max(1, Number(a.limit) || 20));
    return { ok: true, entries: store.mediumTerm.entries.slice(-limit), total: store.mediumTerm.entries.length };
  }
  if (action === 'list_long') {
    const limit = Math.min(50, Math.max(1, Number(a.limit) || 20));
    const all = listLongEntries(store, a);
    return { ok: true, entries: all.slice(-limit), total: all.length };
  }

  if (action === 'add_short') {
    pushHistory(store, 'add_short', now);
    result = { entry: addShortEntry(store, a, { now, maxShort }) };
  } else if (action === 'add_medium') {
    pushHistory(store, 'add_medium', now);
    result = { entry: addMediumEntry(store, a, { now, maxMedium }) };
  } else if (action === 'consolidate' || action === 'consolidate_short') {
    pushHistory(store, 'consolidate_short', now);
    result = consolidateShort(store, a, { now, maxMedium });
  } else if (action === 'add_long') {
    pushHistory(store, 'add_long', now);
    result = { entry: addLongEntry(store, a, { now, maxLong }) };
  } else if (action === 'update' || action === 'update_long') {
    pushHistory(store, 'update_long', now);
    result = { entry: updateLongEntry(store, a.id, a, { now }) };
  } else if (action === 'set_status') {
    pushHistory(store, 'set_status', now);
    result = { entry: setLongStatus(store, a.id, a.status, { now }) };
  } else if (action === 'remove' || action === 'remove_long') {
    pushHistory(store, 'remove_long', now);
    result = { removed: removeLongEntry(store, a.id, { now }) };
  } else if (action === 'clear') {
    pushHistory(store, 'clear', now);
    result = { cleared: clearMemoryLayer(store, a.layer, { now }) };
  } else if (action === 'rollback') {
    result = rollbackMemory(store, { steps: a.steps, now });
    saveMemory(file, store);
    return { ok: true, ...result, stats: memoryStats(store) };
  } else if (action === 'compact') {
    result = compactMemory(store);
  } else if (action === 'migrate') {
    let learnings = null;
    let story = null;
    const dir = path.dirname(file);
    try { learnings = JSON.parse(fs.readFileSync(path.join(dir, 'learnings.json'), 'utf8')); } catch { learnings = null; }
    try { story = JSON.parse(fs.readFileSync(path.join(dir, 'story.json'), 'utf8')); } catch { story = null; }
    result = { report: migrateMemory(store, { learnings, story, now, maxLong, maxMedium }) };
  } else {
    throw new Error(`unknown memory action: ${action}`);
  }
  store.updatedAtMs = now;
  saveMemory(file, store);
  return { ok: true, ...result, stats: memoryStats(store) };
}

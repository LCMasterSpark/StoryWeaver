// R29 learning loop: world-scoped experience store under saves/<world>/storyweaver/learnings.json.
// Pure file+data helpers; tool wiring lives in lib/index.js.
import fs from 'node:fs';
import path from 'node:path';

export const LEARNING_KINDS = ['player_preference', 'world_fact', 'pitfall', 'pattern'];
export const LEARNING_STATUSES = ['active', 'pending', 'disabled'];
export const LEARNING_VERSION = 1;
const HIGH_IMPACT = new Set(['player_preference', 'world_fact']);
const ACTIVE_THRESHOLD_HIGH = 0.8;
const ACTIVE_THRESHOLD_NORMAL = 0.6;
const HISTORY_MAX = 20;
const ARCHIVE_MAX = 40;
const MAX_ENTRIES_DEFAULT = 80;

export function learningFileFor(runDir, world) {
  if (typeof world !== 'string' || !world.trim()) throw new Error('world name is required for the learning store');
  return path.join(runDir, 'saves', world, 'storyweaver', 'learnings.json');
}

export function emptyLearningStore() {
  return { version: LEARNING_VERSION, nextId: 1, entries: [], archive: [], history: [] };
}

export function loadLearningStore(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return emptyLearningStore();
    throw error;
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`learning store is not valid JSON (${file}): ${error.message}`);
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.entries)) {
    throw new Error(`learning store has an invalid shape (${file})`);
  }
  return {
    version: LEARNING_VERSION,
    nextId: Number.isInteger(data.nextId) && data.nextId > 0 ? data.nextId : 1,
    entries: data.entries,
    archive: Array.isArray(data.archive) ? data.archive : [],
    history: Array.isArray(data.history) ? data.history : [],
  };
}

export function saveLearningStore(file, store) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

function snapshot(store, action) {
  store.history.push({
    at: Date.now(),
    action,
    prev: {
      nextId: store.nextId,
      entries: JSON.parse(JSON.stringify(store.entries)),
      archive: JSON.parse(JSON.stringify(store.archive)),
    },
  });
  if (store.history.length > HISTORY_MAX) store.history = store.history.slice(-HISTORY_MAX);
}

function normalizeTags(tags) {
  if (tags === undefined) return [];
  if (!Array.isArray(tags)) throw new Error('tags must be an array of strings');
  const out = [];
  for (const t of tags) {
    if (typeof t !== 'string' || !t.trim()) throw new Error('each tag must be a non-empty string');
    const s = t.trim();
    if (s.length > 32) throw new Error('each tag must be <= 32 chars');
    if (!out.includes(s)) out.push(s);
    if (out.length > 10) throw new Error('at most 10 tags are allowed');
  }
  return out;
}

function normalizeConfidence(v, dflt = 0.5) {
  const n = v === undefined ? dflt : Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1) throw new Error('confidence must be a number 0..1');
  return n;
}

function autoStatus(kind, confidence) {
  const threshold = HIGH_IMPACT.has(kind) ? ACTIVE_THRESHOLD_HIGH : ACTIVE_THRESHOLD_NORMAL;
  return confidence >= threshold ? 'active' : 'pending';
}

function normalizeText(text) {
  if (typeof text !== 'string') throw new Error('text must be a string');
  const s = text.trim().replace(/\s+/g, ' ');
  if (s.length < 2) throw new Error('text must be at least 2 characters');
  if (s.length > 500) throw new Error('text must be <= 500 chars');
  return s;
}

export function addLearning(store, input, opts = {}) {
  const now = opts.now ?? Date.now();
  const maxEntries = opts.maxEntries ?? MAX_ENTRIES_DEFAULT;
  const src = input || {};
  if (!LEARNING_KINDS.includes(src.kind)) throw new Error(`kind must be one of: ${LEARNING_KINDS.join(', ')}`);
  const kind = src.kind;
  const text = normalizeText(src.text);
  const tags = normalizeTags(src.tags);
  const evidence = src.evidence === undefined ? '' : String(src.evidence);
  if (evidence.length > 300) throw new Error('evidence must be <= 300 chars');
  const confidence = normalizeConfidence(src.confidence);
  let status = src.status === undefined ? autoStatus(kind, confidence) : src.status;
  if (!LEARNING_STATUSES.includes(status)) throw new Error(`status must be one of: ${LEARNING_STATUSES.join(', ')}`);
  // Guardrail: a low-confidence high-impact memory cannot self-activate.
  if (status === 'active' && autoStatus(kind, confidence) !== 'active') status = 'pending';
  if (store.entries.some((e) => e.kind === kind && e.text === text && e.status !== 'disabled')) {
    throw new Error('duplicate learning text for this kind; update or remove the existing entry instead');
  }
  const entry = {
    id: 'l' + (store.nextId++),
    kind,
    text,
    tags,
    evidence,
    confidence,
    status,
    source: src.source === undefined ? 'ai' : String(src.source).slice(0, 32),
    createdAtMs: now,
    updatedAtMs: now,
  };
  snapshot(store, 'add:' + entry.id);
  store.entries.push(entry);
  enforceMaxEntries(store, maxEntries);
  return entry;
}

function findEntry(store, id) {
  const idx = store.entries.findIndex((e) => e.id === id);
  if (idx < 0) throw new Error(`learning entry not found: ${id}`);
  return idx;
}

export function updateLearning(store, id, patch, opts = {}) {
  const now = opts.now ?? Date.now();
  const idx = findEntry(store, id);
  const cur = store.entries[idx];
  const next = { ...cur };
  if (patch.text !== undefined) next.text = normalizeText(patch.text);
  if (patch.kind !== undefined) {
    if (!LEARNING_KINDS.includes(patch.kind)) throw new Error(`kind must be one of: ${LEARNING_KINDS.join(', ')}`);
    next.kind = patch.kind;
  }
  if (patch.tags !== undefined) next.tags = normalizeTags(patch.tags);
  if (patch.evidence !== undefined) {
    next.evidence = String(patch.evidence);
    if (next.evidence.length > 300) throw new Error('evidence must be <= 300 chars');
  }
  if (patch.confidence !== undefined) next.confidence = normalizeConfidence(patch.confidence);
  if (patch.status !== undefined) {
    if (!LEARNING_STATUSES.includes(patch.status)) throw new Error(`status must be one of: ${LEARNING_STATUSES.join(', ')}`);
    next.status = patch.status;
  }
  if (next.status === 'active' && patch.status === undefined && autoStatus(next.kind, next.confidence) !== 'active') next.status = 'pending';
  if (store.entries.some((e, i) => i !== idx && e.kind === next.kind && e.text === next.text && e.status !== 'disabled')) {
    throw new Error('duplicate learning text for this kind');
  }
  snapshot(store, 'update:' + id);
  next.updatedAtMs = now;
  store.entries[idx] = next;
  return next;
}

export function setLearningStatus(store, id, status, opts = {}) {
  const now = opts.now ?? Date.now();
  if (!LEARNING_STATUSES.includes(status)) throw new Error(`status must be one of: ${LEARNING_STATUSES.join(', ')}`);
  const idx = findEntry(store, id);
  snapshot(store, 'status:' + id + ':' + status);
  store.entries[idx] = { ...store.entries[idx], status, updatedAtMs: now };
  return store.entries[idx];
}

export function removeLearning(store, id) {
  const idx = findEntry(store, id);
  snapshot(store, 'remove:' + id);
  store.entries.splice(idx, 1);
  return { removed: id };
}

export function clearLearnings(store) {
  snapshot(store, 'clear');
  store.archive.push(...store.entries.map((e) => ({ ...e, archivedAtMs: Date.now(), archivedReason: 'clear' })));
  trimArchive(store);
  store.entries = [];
  return { cleared: true };
}

export function rollbackLearnings(store, opts = {}) {
  if (!store.history.length) throw new Error('nothing to roll back');
  const steps = Math.max(1, Number(opts.steps) || 1);
  let last = null;
  for (let i = 0; i < steps && store.history.length; i++) last = store.history.pop();
  store.nextId = last.prev.nextId;
  store.entries = last.prev.entries;
  store.archive = last.prev.archive;
  return { rolledBack: last.action };
}

function trimArchive(store) {
  if (store.archive.length > ARCHIVE_MAX) store.archive = store.archive.slice(-ARCHIVE_MAX);
}

function enforceMaxEntries(store, maxEntries) {
  const max = Math.max(1, Number(maxEntries) || MAX_ENTRIES_DEFAULT);
  if (store.entries.length <= max) return;
  const order = [...store.entries].sort((a, b) => {
    const d = (a.status === 'disabled' ? 0 : a.status === 'pending' ? 1 : 2) - (b.status === 'disabled' ? 0 : b.status === 'pending' ? 1 : 2);
    if (d !== 0) return d;
    if (a.confidence !== b.confidence) return a.confidence - b.confidence;
    return a.updatedAtMs - b.updatedAtMs;
  });
  const drop = order.slice(0, store.entries.length - max);
  const dropIds = new Set(drop.map((e) => e.id));
  store.archive.push(...drop.map((e) => ({ ...e, archivedAtMs: Date.now(), archivedReason: 'max_entries' })));
  trimArchive(store);
  store.entries = store.entries.filter((e) => !dropIds.has(e.id));
}

export function compactLearnings(store, opts = {}) {
  snapshot(store, 'compact');
  store.entries = store.entries.filter((e) => e.status !== 'disabled' || store.entries.length <= (opts.maxEntries ?? MAX_ENTRIES_DEFAULT));
  enforceMaxEntries(store, opts.maxEntries ?? MAX_ENTRIES_DEFAULT);
  trimArchive(store);
  if (store.history.length > HISTORY_MAX) store.history = store.history.slice(-HISTORY_MAX);
  return stats(store);
}

export function learningStats(store) {
  return {
    total: store.entries.length,
    active: store.entries.filter((e) => e.status === 'active').length,
    pending: store.entries.filter((e) => e.status === 'pending').length,
    disabled: store.entries.filter((e) => e.status === 'disabled').length,
    archived: store.archive.length,
    history: store.history.length,
  };
}

function stats(store) {
  return learningStats(store);
}

const TOKEN_STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'have', 'from', 'into', 'your', 'you', 'are', 'was', 'not']);

function tokens(text) {
  const out = new Set();
  const s = String(text || '').toLowerCase();
  for (const m of s.matchAll(/[a-z0-9_]{3,}/g)) {
    if (m[0].length >= 4 && !TOKEN_STOP.has(m[0])) out.add(m[0]);
  }
  for (const m of s.matchAll(/[\u4e00-\u9fff]{2,}/g)) {
    for (let i = 0; i + 1 < m[0].length; i++) out.add(m[0].slice(i, i + 2));
  }
  return out;
}

function scoreEntry(entry, contextTokens, contextLower) {
  let score = 0;
  for (const tag of entry.tags || []) {
    if (contextLower.includes(tag.toLowerCase())) score += 2;
  }
  const entryTokens = tokens(entry.text);
  for (const t of entryTokens) if (contextTokens.has(t)) score += 1;
  return score;
}

/** Prompt injection text: active entries ranked by overlap with the wake context, capped by limit. */
export function injectLearnings(store, contextText, opts = {}) {
  const limit = Math.max(1, Number(opts.limit) || 5);
  const active = store.entries.filter((e) => e.status === 'active');
  if (!active.length) return '';
  const contextLower = String(contextText || '').toLowerCase();
  const contextTokens = tokens(contextText);
  const ranked = active
    .map((e) => ({ e, score: scoreEntry(e, contextTokens, contextLower) }))
    .sort((a, b) => (b.score - a.score) || (b.e.confidence - a.e.confidence) || (b.e.updatedAtMs - a.e.updatedAtMs))
    .slice(0, limit)
    .map((x) => x.e);
  return ranked.map((e) => `- [${e.kind} ${e.confidence.toFixed(2)}] ${e.text}${e.tags && e.tags.length ? ' (tags: ' + e.tags.join(', ') + ')' : ''}`).join('\n');
}

/** Tool-level dispatcher used by storyweaver_learn. Returns a JSON-serializable result object. */
export function runLearningAction(file, args, opts = {}) {
  const a = args && typeof args === 'object' ? args : {};
  const action = a.action || 'add';
  const store = loadLearningStore(file);
  const maxEntries = opts.maxEntries ?? MAX_ENTRIES_DEFAULT;
  let result;
  if (action === 'add') {
    result = { ok: true, entry: addLearning(store, a, { maxEntries, now: opts.now }) };
  } else if (action === 'list') {
    let entries = store.entries;
    if (a.status) entries = entries.filter((e) => e.status === a.status);
    if (a.kind) entries = entries.filter((e) => e.kind === a.kind);
    const limit = Math.min(200, Math.max(1, Number(a.limit) || 50));
    result = { ok: true, total: entries.length, entries: entries.slice(0, limit) };
  } else if (action === 'update') {
    if (!a.id) throw new Error('id is required for update');
    result = { ok: true, entry: updateLearning(store, String(a.id), a, { now: opts.now }) };
  } else if (action === 'set_status') {
    if (!a.id || !a.status) throw new Error('id and status are required for set_status');
    result = { ok: true, entry: setLearningStatus(store, String(a.id), a.status, { now: opts.now }) };
  } else if (action === 'remove') {
    if (!a.id) throw new Error('id is required for remove');
    result = { ok: true, ...removeLearning(store, String(a.id)) };
  } else if (action === 'clear') {
    result = { ok: true, ...clearLearnings(store) };
  } else if (action === 'rollback') {
    result = { ok: true, ...rollbackLearnings(store, { steps: a.steps }) };
  } else if (action === 'compact') {
    result = { ok: true, stats: compactLearnings(store, { maxEntries }) };
  } else if (action === 'inject_preview') {
    result = { ok: true, text: injectLearnings(store, a.context || '', { limit: a.limit ?? opts.injectLimit ?? 5 }) };
  } else {
    throw new Error(`unknown learning action: ${action} (use add, list, update, set_status, remove, clear, rollback, compact or inject_preview)`);
  }
  result.stats = learningStats(store);
  if (action !== 'list' && action !== 'inject_preview') saveLearningStore(file, store);
  return result;
}

/**
 * R39 worldbook-style retrieval for wake prompts and storyweaver_recall.
 * Pure: accepts already loaded codex/memory objects; no I/O.
 *
 * Injection = always-on constants (world overview / constant worldbook entries) + keyword hits
 * + recent/relevant AI memories, trimmed by a character budget, and labelled with
 * origin (author worldbook / AI memory) + source + spoiler level. Only unlocked worldbook
 * entries (no prerequisites, or every prerequisite quest unlocked) are eligible.
 */
import { entryVisible } from './codex.js';

export const RECALL_VERSION = 1;
export const RECALL_DEFAULT_LIMIT = 8;
export const RECALL_MAX_LIMIT = 30;
export const RECALL_DEFAULT_BUDGET = 4000;
export const RECALL_MIN_BUDGET = 300;
export const RECALL_MAX_BUDGET = 8000;

function norm(s) {
  return String(s ?? '').toLowerCase();
}

/** Whole query + segments + CJK bigrams (so 中文 queries without spaces still hit keys). */
export function contextTokens(query) {
  const q = norm(query).trim();
  if (!q) return { whole: '', tokens: [] };
  const set = new Set();
  const segs = q.split(/[^\p{L}\p{N}_]+/u).filter(Boolean);
  for (const s of segs) {
    set.add(s);
    if (s.length >= 2) {
      for (let i = 0; i + 1 < s.length; i++) set.add(s.slice(i, i + 2));
    }
  }
  return { whole: q, tokens: [...set].filter((t) => t.length >= 1) };
}

function scoreFields(fields, q) {
  if (!q.whole) return 0;
  const hay = norm([fields.name || '', fields.type || '', ...(fields.keys || []), fields.text || '', fields.extra || ''].join(' '));
  let s = 0;
  for (const k of fields.keys || []) {
    const kk = norm(k);
    if (!kk) continue;
    if (kk === q.whole) s += 5;
    else if (kk.length >= 2 && q.whole.includes(kk)) s += 3;
    else if (q.tokens.some((t) => t.length >= 2 && kk.includes(t))) s += 2;
  }
  if (q.whole.length >= 2 && hay.includes(q.whole)) s += 1.5;
  for (const t of q.tokens) {
    if (t.length >= 2 && hay.includes(t)) s += 0.6;
  }
  return s;
}

function clip(text, max) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function shortKey(e) { return String(e.id || ''); }

export function recall(opts = {}) {
  const query = String(opts.query ?? '').trim();
  const q = contextTokens(query);
  const codex = opts.codex || null;
  const memory = opts.memory || null;
  const unlocked = opts.unlocked instanceof Set ? opts.unlocked : null;
  const limit = Math.max(1, Math.min(RECALL_MAX_LIMIT, Number(opts.limit) || RECALL_DEFAULT_LIMIT));
  const budget = Math.max(RECALL_MIN_BUDGET, Math.min(RECALL_MAX_BUDGET, Number(opts.budget) || RECALL_DEFAULT_BUDGET));
  const wbBudget = Math.floor(budget * 0.6);
  const memBudget = budget - wbBudget;
  const includeWorldbook = opts.includeWorldbook !== false;
  const includeMemory = opts.includeMemory !== false;

  const worldbook = [];
  const memories = [];
  const counts = {
    entriesTotal: 0, constantEntries: 0, lockedWorldbook: 0, worldbookCandidates: 0,
    memoryCandidates: 0, truncatedWorldbook: 0, truncatedMemory: 0,
  };
  let usedWb = 0;
  let usedMem = 0;

  if (includeWorldbook && codex && codex.built) {
    const entries = (codex.worldbook && Array.isArray(codex.worldbook.entries)) ? codex.worldbook.entries : [];
    counts.entriesTotal = entries.length;
    counts.constantEntries = entries.filter((e) => e && e.enabled !== false && e.constant).length;
    const cands = [];
    for (const e of entries) {
      if (!e || e.enabled === false) continue;
      if (!entryVisible(e, unlocked)) { counts.lockedWorldbook++; continue; }
      const hit = scoreFields({ name: e.name, type: e.type, keys: e.keys || [], text: e.text || '' }, q);
      if (!q.whole && !e.constant) continue;
      const score = hit + (e.constant ? 1.2 : 0) + (Number(e.priority) || 0) * 0.01;
      if (score <= 0) continue;
      cands.push({ e, hit, score });
    }
    counts.worldbookCandidates = cands.length;
    cands.sort((a, b) => (b.score - a.score)
      || ((b.e.constant ? 1 : 0) - (a.e.constant ? 1 : 0))
      || ((Number(b.e.priority) || 0) - (Number(a.e.priority) || 0))
      || String(a.e.name || '').localeCompare(String(b.e.name || '')));
    for (const { e, hit, score } of cands) {
      if (worldbook.length >= limit) { counts.truncatedWorldbook++; continue; }
      const req = (e.spoiler && Array.isArray(e.spoiler.requires)) ? e.spoiler.requires : [];
      const label = `[作者世界书 | ${e.type || 'entry'} | 来源 ${(e.sources || []).join(',') || '未知'} | ${req.length ? '已解锁' : '常驻/无前置'}]`;
      const text = clip(e.text, 400);
      const name = clip(e.name || e.id, 80);
      const line = `${label} ${name}：${text}`;
      if (usedWb + line.length + 1 > wbBudget) { counts.truncatedWorldbook++; continue; }
      usedWb += line.length + 1;
      worldbook.push({
        id: e.id, name, type: e.type, keys: e.keys || [], text, sources: e.sources || [],
        spoiler: e.spoiler || { requires: [] }, constant: !!e.constant, priority: e.priority,
        score: Number(score.toFixed(3)), reason: hit > 0 ? 'keyword' : 'constant', label, line,
      });
    }
  }

  if (includeMemory && memory) {
    const mem = [];
    const longAll = (memory.longTerm && Array.isArray(memory.longTerm.entries)) ? memory.longTerm.entries : [];
    for (const e of longAll) {
      if (!e || e.status !== 'active') continue;
      const hit = scoreFields({ name: e.name || '', type: e.kind || '', keys: e.keys || [], text: e.text || '', extra: (e.related || []).join(' ') }, q);
      if (q.whole && hit <= 0) continue;
      if (!q.whole && (Number(e.importance) || 0) < 0.6) continue;
      const score = hit + (Number(e.importance) || 0) * 1.5 + (Number(e.confidence) || 0) * 0.5;
      const label = `[AI 记忆 | 长期/${e.kind} | 重要度 ${(Number(e.importance) || 0).toFixed(2)} 置信 ${(Number(e.confidence) || 0).toFixed(2)} | 来源 ${(e.sources || []).join(',') || 'ai'}]`;
      const text = clip(e.text, 320);
      const name = clip(e.name || '', 60);
      mem.push({ layer: 'long', id: e.id, kind: e.kind, name, text, label, score, reason: hit > 0 ? 'keyword' : 'importance', line: `${label} ${name ? name + '：' : ''}${text}` });
    }
    const medAll = (memory.mediumTerm && Array.isArray(memory.mediumTerm.entries)) ? memory.mediumTerm.entries : [];
    const med = [];
    for (const e of medAll) {
      if (!e) continue;
      const hit = scoreFields({ name: e.title || '', type: e.kind || '', keys: [], text: e.summary || '', extra: (e.refs || []).join(' ') }, q);
      if (q.whole && hit <= 0) continue;
      const score = hit + (Number(e.importance) || 0) * 0.8;
      const label = `[AI 记忆 | 中期/${e.kind || 'summary'} | 重要度 ${(Number(e.importance) || 0).toFixed(2)} | 来源 ${e.source || 'ai'}]`;
      const text = clip(e.summary || '', 260);
      const title = clip(e.title || '', 60);
      med.push({ layer: 'medium', id: e.id, kind: e.kind, title, text, label, score, reason: hit > 0 ? 'keyword' : 'recent', line: `${label} ${title ? title + '：' : ''}${text}` });
    }
    med.sort((a, b) => (b.score - a.score) || String(b.id).localeCompare(String(a.id)));
    const medTake = q.whole ? med.filter((m) => m.reason === 'keyword').slice(0, 3) : med.slice(0, 2);
    mem.push(...medTake);
    const shortAll = (memory.shortTerm && Array.isArray(memory.shortTerm.entries)) ? memory.shortTerm.entries : [];
    for (const e of shortAll.slice(-3).reverse()) {
      if (!e) continue;
      const label = `[AI 记忆 | 短期/${e.type || 'note'} | 来源 ${e.source || 'waker'}]`;
      const text = clip(e.text, 200);
      mem.push({ layer: 'short', id: e.id, type: e.type, text, label, score: 0.2, reason: 'recent', line: `${label} ${text}` });
    }
    counts.memoryCandidates = mem.length;
    mem.sort((a, b) => (b.score - a.score) || (String(shortKey(b)).localeCompare(String(shortKey(a)))));
    for (const m of mem) {
      if (memories.length >= limit) { counts.truncatedMemory++; continue; }
      if (usedMem + m.line.length + 1 > memBudget) { counts.truncatedMemory++; continue; }
      usedMem += m.line.length + 1;
      memories.push(m);
    }
  }

  const sb = codex && codex.storybook ? codex.storybook : null;
  const vols = sb ? { mainline: (sb.mainline || []).length, sideline: (sb.sideline || []).length, tutorial: (sb.tutorial || []).length } : null;
  const overview = codex && codex.built
    ? `世界概览：世界书 ${counts.entriesTotal} 条（常驻 ${counts.constantEntries}）${vols ? ` · 剧情书 ${vols.mainline} 主线 / ${vols.sideline} 支线 / ${vols.tutorial} 教程` : ''}`
    : '世界概览：世界书/剧情书尚未建立';
  const header = `【检索注入（R39）】查询：${query || '（本轮事件/常驻）'} · ${unlocked ? `已解锁 ${unlocked.size} 题` : '解锁进度未知'}（世界书仅注入无前置或前置已解锁的条目；剧透条目已过滤）`;
  const textLines = [header, overview, '【作者世界书 / 剧情书 · 只读】'];
  if (worldbook.length === 0) textLines.push('（无命中）');
  for (const w of worldbook) textLines.push('- ' + w.line);
  textLines.push('【AI 记忆 · 仅 active/近期】');
  if (memories.length === 0) textLines.push('（无命中）');
  for (const m of memories) textLines.push('- ' + m.line);

  return {
    ok: true, version: RECALL_VERSION,
    world: opts.world || (codex && codex.world) || (memory && memory.world) || '',
    query, tokens: q.tokens,
    unlockedKnown: !!unlocked, unlockedCount: unlocked ? unlocked.size : 0,
    budget, limit,
    worldbook, memories, counts,
    text: textLines.join('\n'),
  };
}

export function recallText(opts = {}) {
  return recall(opts).text;
}

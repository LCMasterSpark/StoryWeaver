// StoryWeaver R41: spoiler gate + style gate (剧透门 / 文风门) for narration (say/title) and chapter text.
// Pure logic, no dependencies. Rules come from role cards (roles.js) + codex unlock state (codex.js, recall.js).
import { findRole, DEFAULT_ROLE } from './roles.js';
import { entryVisible } from './codex.js';

// 模板腔禁语（中文为主；英文角色可在后续扩充）。命中即要求重写。
export const TEMPLATE_CLICHES = [
  '作为AI', '作为一个AI', '作为一名AI', '作为一位AI', '作为一名AI助手',
  '在这个充满', '让我们一起', '总而言之', '综上所述', '值得注意的是',
  '不禁让人', '仿佛在诉说着', '命运的齿轮', '不禁陷入了沉思', '嘴角微微上扬',
  '眼中闪过一丝', '与此同时，', '亲爱的玩家', '欢迎来到这个世界', '冒险者，欢迎',
  '新的冒险开始了', '点击开始你的冒险', '新手大礼包', '恭喜宿主', '叮！系统', '一切皆有可能',
];

function roleOf(roleId) {
  return findRole(roleId) || findRole(DEFAULT_ROLE);
}

function normRepeat(s) {
  return String(s || '').toLowerCase().replace(/[\s，。！？、；：,.!?;:'"“”‘’（）()【】\[\]—\-…~`]/g, '');
}

function splitSentences(s) {
  return String(s || '').split(/[。！？!?；;\n]+/).map((x) => x.trim()).filter((x) => x.length >= 2);
}

function countExclamations(s) {
  const m = String(s || '').match(/[!！]/g);
  return m ? m.length : 0;
}

/**
 * 文风门 for narration text (kind 'say' | 'title').
 * opts: { roleId, kind, recent: string[] (recent narration texts, newest first) }
 * returns { ok, roleId, issues:[{ rule, reason }] }
 */
export function validateStyleText(text, opts = {}) {
  const role = roleOf(opts.roleId);
  const kind = opts.kind === 'title' ? 'title' : 'say';
  const style = role.style || {};
  const issues = [];
  const t = String(text ?? '').trim();
  if (!t) {
    issues.push({ rule: 'empty', reason: `${kind} text must not be empty; write a line or stay silent` });
    return { ok: false, roleId: role.id, issues };
  }
  if (style.gate === false) return { ok: true, roleId: role.id, issues };
  const maxChars = Number.isFinite(Number(style.maxChars)) ? Number(style.maxChars) : 200;
  if (t.length > maxChars) {
    issues.push({ rule: 'length', reason: `${kind} text is too long (${t.length}/${maxChars} chars); shorten it and rewrite in the ${role.name} voice` });
  }
  const maxEx = Number.isFinite(Number(style.maxExclamations)) ? Number(style.maxExclamations) : 2;
  const ex = countExclamations(t);
  if (ex > maxEx) {
    issues.push({ rule: 'exclamation', reason: `too many exclamation marks (${ex}/${maxEx}); keep the ${role.name} voice restrained and rewrite` });
  }
  if (style.cliches !== false) {
    for (const phrase of TEMPLATE_CLICHES) {
      if (t.includes(phrase)) {
        issues.push({ rule: 'cliches', reason: `template phrase is forbidden: 「${phrase}」; rewrite without template cliches` });
      }
    }
  }
  // 复述检测：同一条文本内重复句 + 与最近播报重复
  const seen = new Set();
  for (const sent of splitSentences(t)) {
    const n = normRepeat(sent);
    if (n.length >= 4 && seen.has(n)) {
      issues.push({ rule: 'repetition', reason: `repeats a sentence already in this ${kind}: 「${sent.slice(0, 40)}」; rewrite without repeating` });
    }
    seen.add(n);
  }
  const recent = Array.isArray(opts.recent) ? opts.recent : [];
  const nt = normRepeat(t);
  for (const r of recent) {
    const nr = normRepeat(r);
    if (!nr) continue;
    if (nt === nr || (nt.length >= 8 && (nr.includes(nt) || nt.includes(nr)))) {
      issues.push({ rule: 'repetition', reason: `repeats recent narration 「${String(r).trim().slice(0, 48)}」; say something new or stay silent` });
      break;
    }
  }
  return { ok: issues.length === 0, roleId: role.id, issues };
}

/**
 * 文风门 for a chapter payload (title/subtitle + quests[].title/subtitle/description + tasks[].title).
 * opts: { roleId, recent?: string[] }
 * returns { ok, roleId, issues:[{ path, rule, reason }] }
 */
export function validateChapterStyle(chapter, opts = {}) {
  const role = roleOf(opts.roleId);
  const style = role.style || {};
  const issues = [];
  if (!chapter || typeof chapter !== 'object') return { ok: true, roleId: role.id, issues };
  if (style.gate === false) return { ok: true, roleId: role.id, issues };
  const maxTitle = Number(style.maxChapterTitle) || 60;
  const maxSub = Number(style.maxSubtitle) || 80;
  const maxQuestTitle = Number(style.maxQuestTitle) || 48;
  const maxTaskTitle = Number(style.maxTaskTitle) || 48;
  const maxDesc = Number(style.maxQuestDescription) || 260;
  const maxEx = Number.isFinite(Number(style.maxExclamations)) ? Number(style.maxExclamations) : 2;
  const checkText = (path, value, limit) => {
    if (typeof value !== 'string') return;
    const t = value.trim();
    if (!t) return;
    if (t.length > limit) issues.push({ path, rule: 'length', reason: `text is too long (${t.length}/${limit} chars) for role ${role.name}` });
    const ex = countExclamations(t);
    if (ex > maxEx) issues.push({ path, rule: 'exclamation', reason: `too many exclamation marks (${ex}/${maxEx}) for role ${role.name}` });
    if (style.cliches !== false) {
      for (const phrase of TEMPLATE_CLICHES) {
        if (t.includes(phrase)) issues.push({ path, rule: 'cliches', reason: `template phrase is forbidden: 「${phrase}」` });
      }
    }
  };
  checkText('title', chapter.title, maxTitle);
  checkText('subtitle', chapter.subtitle, maxSub);
  const quests = Array.isArray(chapter.quests) ? chapter.quests : [];
  for (let i = 0; i < quests.length; i++) {
    const q = quests[i] || {};
    const p = `quests[${i}]`;
    checkText(`${p}.title`, q.title, maxQuestTitle);
    checkText(`${p}.subtitle`, q.subtitle, maxSub);
    if (typeof q.description === 'string') checkText(`${p}.description`, q.description, maxDesc);
    else if (Array.isArray(q.description)) {
      const joined = q.description.join('\n').trim();
      if (joined.length > maxDesc) issues.push({ path: `${p}.description`, rule: 'length', reason: `description is too long (${joined.length}/${maxDesc} chars) for role ${role.name}` });
      q.description.forEach((line, k) => checkText(`${p}.description[${k}]`, line, maxDesc));
    }
    const tasks = Array.isArray(q.tasks) ? q.tasks : [];
    for (let j = 0; j < tasks.length; j++) checkText(`${p}.tasks[${j}].title`, (tasks[j] || {}).title, maxTaskTitle);
  }
  return { ok: issues.length === 0, roleId: role.id, issues };
}

/** 剧透门: flatten chapter text into one string for term matching. */
export function chapterText(chapter) {
  if (!chapter || typeof chapter !== 'object') return '';
  const parts = [];
  const push = (v) => {
    if (typeof v === 'string') parts.push(v);
    else if (Array.isArray(v)) v.forEach((x) => typeof x === 'string' && parts.push(x));
  };
  push(chapter.title);
  push(chapter.subtitle);
  for (const q of Array.isArray(chapter.quests) ? chapter.quests : []) {
    if (!q || typeof q !== 'object') continue;
    push(q.title);
    push(q.subtitle);
    push(q.description);
    for (const task of Array.isArray(q.tasks) ? q.tasks : []) if (task && typeof task === 'object') push(task.title);
  }
  return parts.join('\n');
}

/**
 * Build the locked-term list from codex + unlocked quest set.
 * Unlocked entries (entryVisible) never count as spoilers; locked worldbook entries contribute their
 * name + keys; locked storybook volumes (all keyNodes locked) contribute their title.
 */
export function buildSpoilerTerms(codex, unlocked) {
  const out = [];
  if (!codex || !unlocked) return out;
  const entries = (codex.worldbook && Array.isArray(codex.worldbook.entries)) ? codex.worldbook.entries : [];
  const known = new Set();
  const usable = (term) => {
    const t = String(term || '').trim();
    if (t.length < 2) return false;
    if (!/[\u4e00-\u9fff]/.test(t) && t.length < 3) return false;
    return true;
  };
  for (const e of entries) {
    if (!e || e.enabled === false) continue;
    if (!entryVisible(e, unlocked)) continue;
    if (usable(e.name)) known.add(e.name.trim().toLowerCase());
    for (const k of Array.isArray(e.keys) ? e.keys : []) if (usable(k)) known.add(String(k).trim().toLowerCase());
  }
  const seen = new Set();
  const add = (term, kind, requires, label) => {
    const t = String(term || '').trim();
    if (!usable(t)) return;
    const low = t.toLowerCase();
    if (known.has(low) || seen.has(low)) return;
    seen.add(low);
    out.push({ term: t, kind, requires: Array.isArray(requires) ? requires : [], label: label || '' });
  };
  for (const e of entries) {
    if (!e || e.enabled === false) continue;
    if (entryVisible(e, unlocked)) continue;
    const req = (e.spoiler && Array.isArray(e.spoiler.requires)) ? e.spoiler.requires : [];
    add(e.name, 'worldbook', req, e.type || '');
    for (const k of Array.isArray(e.keys) ? e.keys : []) add(k, 'worldbook', req, (e.name || '') + ' 关键词');
  }
  const storybook = codex.storybook || {};
  for (const kind of ['mainline', 'sideline', 'tutorial']) {
    for (const v of Array.isArray(storybook[kind]) ? storybook[kind] : []) {
      if (!v || typeof v !== 'object') continue;
      const nodes = Array.isArray(v.keyNodes) ? v.keyNodes : [];
      if (!nodes.length) continue;
      if (nodes.some((c) => unlocked.has(String(c).toUpperCase()))) continue;
      add(v.title, 'storybook', nodes, kind);
    }
  }
  return out;
}

/** 剧透门 for arbitrary narration / chapter text. */
export function validateSpoilers(text, opts = {}) {
  const role = roleOf(opts.roleId);
  const issues = [];
  const t = String(text || '');
  const terms = buildSpoilerTerms(opts.codex, opts.unlocked);
  if (!t.trim() || !terms.length) return { ok: true, roleId: role.id, issues, leaks: [] };
  const low = t.toLowerCase();
  const leaks = [];
  for (const item of terms) {
    if (low.includes(item.term.toLowerCase())) {
      leaks.push(item);
      issues.push({
        rule: 'spoiler',
        reason: `leaks locked ${item.kind} content 「${item.term}」 (unlock requires quest ${item.requires.join(', ') || 'n/a'}); do not reveal it — rewrite without it`,
      });
    }
  }
  return { ok: issues.length === 0, roleId: role.id, issues, leaks };
}

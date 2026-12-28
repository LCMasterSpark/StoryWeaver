// StoryWeaver R37: 世界书 + 剧情书（codex）— pure logic, plain node, no dependencies.
// The AI builds the map from a full read of every chapter; every code is validated against the
// loaded FTB book so the map never invents chapters or nodes that do not exist. 世界书 entries are
// extraction with sources + spoiler level (spoiler.requires = quest codes that must be unlocked
// before the entry may be injected to the AI); 剧情书 volumes classify chapters into
// mainline / sideline / tutorial.
import fs from 'node:fs';
import path from 'node:path';

export const CODEX_VERSION = 1;
export const ENTRY_TYPES = ['character', 'place', 'faction', 'item', 'concept', 'rule', 'history', 'term'];
export const VOLUME_KINDS = ['mainline', 'sideline', 'tutorial'];
export const SPOILER_REQUIRES_MAX = 20;
const CODE_RE = /^[0-9A-F]{16}$/;
const SOURCE_RE = /^(chapter|quest|mod):([A-Za-z0-9_.:-]{1,64})$/;

export function codexFileFor(runDir, world) {
  return path.join(runDir || '', 'saves', String(world || ''), 'storyweaver', 'codex.json');
}

export function emptyCodex(world) {
  return {
    version: CODEX_VERSION,
    world: String(world || ''),
    built: false,
    builtAtMs: 0,
    updatedAtMs: 0,
    source: { chapters: [], quests: [], mods: [] },
    storybook: { mainline: [], sideline: [], tutorial: [] },
    worldbook: { entries: [] },
    notes: '',
    readNextOffset: 0,
  };
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function text(v, max, what, required) {
  const s = String(v ?? '').trim();
  if (!s && required) throw new Error(what + ' must not be empty');
  if (s.length > max) throw new Error(what + ' must be at most ' + max + ' chars');
  return s;
}

function code(v, what) {
  const s = String(v ?? '').trim().toUpperCase();
  if (!CODE_RE.test(s) || /^0+$/.test(s)) throw new Error(what + ' must be a 16-hex FTB code (not the zero default group): ' + v);
  return s;
}

function codes(v, what, max) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new Error(what + ' must be an array');
  if (v.length > max) throw new Error(what + ' must have at most ' + max + ' entries');
  const out = [];
  for (const item of v) {
    const c = code(item, what + ' item');
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

function parseSource(v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    if (typeof v.chapter === 'string') return 'chapter:' + code(v.chapter, 'source.chapter');
    if (typeof v.quest === 'string') return 'quest:' + code(v.quest, 'source.quest');
    if (typeof v.mod === 'string') return parseSource('mod:' + v.mod);
    throw new Error('source object needs chapter, quest or mod');
  }
  const s = String(v ?? '').trim();
  const m = SOURCE_RE.exec(s);
  if (!m) throw new Error('source must look like chapter:<16hex>, quest:<16hex> or mod:<modid>: ' + s);
  if (m[1] !== 'mod') {
    const c = code(m[2], 'source');
    return m[1] + ':' + c;
  }
  return 'mod:' + m[2].toLowerCase();
}

function version(raw, world) {
  if (!raw || typeof raw !== 'object') throw new Error('codex root must be an object');
  if (raw.version !== CODEX_VERSION) throw new Error('unsupported codex version: ' + raw.version);
  const sb = raw.storybook && typeof raw.storybook === 'object' ? raw.storybook : {};
  const wb = raw.worldbook && typeof raw.worldbook === 'object' ? raw.worldbook : {};
  const src = raw.source && typeof raw.source === 'object' ? raw.source : {};
  return {
    version: CODEX_VERSION,
    world: String(raw.world || world || ''),
    built: !!raw.built,
    builtAtMs: Number(raw.builtAtMs) || 0,
    updatedAtMs: Number(raw.updatedAtMs) || 0,
    source: {
      chapters: Array.isArray(src.chapters) ? src.chapters.map((c) => String(c).toUpperCase()).filter((c) => CODE_RE.test(c)) : [],
      quests: Array.isArray(src.quests) ? src.quests.map((c) => String(c).toUpperCase()).filter((c) => CODE_RE.test(c)) : [],
      mods: Array.isArray(src.mods) ? src.mods.map(String).slice(0, 128) : [],
    },
    storybook: {
      mainline: Array.isArray(sb.mainline) ? sb.mainline : [],
      sideline: Array.isArray(sb.sideline) ? sb.sideline : [],
      tutorial: Array.isArray(sb.tutorial) ? sb.tutorial : [],
    },
    worldbook: { entries: Array.isArray(wb.entries) ? wb.entries : [] },
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    readNextOffset: Number.isFinite(raw.readNextOffset) && raw.readNextOffset > 0 ? Math.floor(raw.readNextOffset) : 0,
  };
}

export function loadCodex(runDir, world) {
  const file = codexFileFor(runDir, world);
  if (!fs.existsSync(file)) return null;
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error('codex file is not valid JSON: ' + file + ': ' + (e && e.message ? e.message : e));
  }
  try {
    return version(raw, world);
  } catch (e) {
    throw new Error('codex file is invalid: ' + file + ': ' + (e && e.message ? e.message : e));
  }
}

export function saveCodex(runDir, world, codex) {
  const file = codexFileFor(runDir, world);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(codex, null, 2));
  fs.renameSync(file + '.tmp', file);
  return file;
}

export function codexSummary(codex) {
  const vols = { mainline: [], sideline: [], tutorial: [] };
  for (const kind of VOLUME_KINDS) {
    for (const v of codex.storybook[kind] || []) {
      vols[kind].push({ code: v.code, title: v.title || '', summary: v.summary || '', keyNodes: v.keyNodes || [] });
    }
  }
  const entries = codex.worldbook.entries || [];
  return {
    built: !!codex.built,
    world: codex.world,
    builtAtMs: codex.builtAtMs || 0,
    updatedAtMs: codex.updatedAtMs || 0,
    volumeCounts: { mainline: vols.mainline.length, sideline: vols.sideline.length, tutorial: vols.tutorial.length },
    entryCount: entries.length,
    enabledEntryCount: entries.filter((e) => e.enabled !== false).length,
    constantEntryCount: entries.filter((e) => e.constant && e.enabled !== false).length,
    storybook: vols,
    notes: codex.notes || '',
    readNextOffset: Number.isFinite(codex.readNextOffset) && codex.readNextOffset > 0 ? Math.floor(codex.readNextOffset) : 0,
  };
}

/** R37 merge: upsert volumes and worldbook entries into codex.json; replace=true starts from an
 *  empty codex (a rebuild), otherwise incremental. Validated against knownChapters when supplied. */
export function mergeCodex(runDir, world, patch, opts = {}) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('codex_write expects an object');
  const knownChapters = opts.knownChapters instanceof Set ? opts.knownChapters : null;
  const now = Number(opts.now) || Date.now();
  const replace = patch.replace === true;
  const existing = replace ? null : loadCodex(runDir, world);
  const next = existing ? clone(existing) : emptyCodex(world);
  const report = { volumesAdded: 0, volumesUpdated: 0, entriesAdded: 0, entriesUpdated: 0 };

  const sbPatch = patch.storybook;
  if (sbPatch !== undefined) {
    if (!sbPatch || typeof sbPatch !== 'object' || Array.isArray(sbPatch)) throw new Error('storybook must be an object');
    for (const kind of VOLUME_KINDS) {
      const list = sbPatch[kind];
      if (list === undefined) continue;
      if (!Array.isArray(list)) throw new Error('storybook.' + kind + ' must be an array');
      if (list.length > 100) throw new Error('storybook.' + kind + ' must have at most 100 volumes');
      for (const raw of list) {
        if (!raw || typeof raw !== 'object') throw new Error('storybook.' + kind + ' item must be an object');
        const c = code(raw.code, 'storybook chapter code');
        if (knownChapters && !knownChapters.has(c)) {
          throw new Error('storybook chapter code is not in the loaded FTB book: ' + c);
        }
        const arr = next.storybook[kind];
        const idx = arr.findIndex((v) => v.code === c);
        const prev = idx >= 0 ? arr[idx] : null;
        const title = raw.title === undefined ? (prev ? prev.title : '') : text(raw.title, 200, 'volume title', false);
        const summary = raw.summary === undefined ? (prev ? prev.summary : '') : text(raw.summary, 2000, 'volume summary', false);
        const keyNodes = raw.keyNodes === undefined ? (prev ? prev.keyNodes : []) : codes(raw.keyNodes, 'volume keyNodes', 40);
        const order = raw.order === undefined ? (prev ? prev.order : arr.length) : Number(raw.order);
        if (!Number.isFinite(order) || order < 0 || order > 100000) throw new Error('volume order must be a number 0-100000');
        const item = { code: c, title, summary, keyNodes, order: Math.round(order), updatedAtMs: now };
        if (idx >= 0) { arr[idx] = item; report.volumesUpdated++; }
        else { arr.push(item); report.volumesAdded++; }
      }
      next.storybook[kind].sort((a, b) => (a.order - b.order) || a.code.localeCompare(b.code));
    }
  }

  const wbPatch = patch.worldbook;
  if (wbPatch !== undefined) {
    if (!wbPatch || typeof wbPatch !== 'object' || Array.isArray(wbPatch)) throw new Error('worldbook must be an object');
    if (wbPatch.entries !== undefined) {
      if (!Array.isArray(wbPatch.entries)) throw new Error('worldbook.entries must be an array');
      if (wbPatch.entries.length > 300) throw new Error('worldbook.entries must have at most 300 entries per call');
      const entries = next.worldbook.entries;
      for (const raw of wbPatch.entries) {
        if (!raw || typeof raw !== 'object') throw new Error('worldbook entry must be an object');
        const name = text(raw.name, 96, 'entry name', true);
        const type = String(raw.type || '').trim();
        if (!ENTRY_TYPES.includes(type)) throw new Error('entry type must be one of ' + ENTRY_TYPES.join('/') + ': ' + raw.type);
        const body = text(raw.text, 4000, 'entry text', true);
        const constant = raw.constant === true;
        let keys = [];
        if (raw.keys !== undefined) {
          if (!Array.isArray(raw.keys)) throw new Error('entry keys must be an array of strings');
          if (raw.keys.length > 24) throw new Error('entry keys must have at most 24 keys');
          keys = raw.keys.map((k) => text(k, 48, 'entry key', true));
          keys = [...new Set(keys)];
        }
        if (!constant && !keys.length) throw new Error('entry needs keys unless constant=true: ' + name);
        if (!raw.sources || !Array.isArray(raw.sources) || !raw.sources.length) throw new Error('entry needs sources (chapter:<16hex> / quest:<16hex> / mod:<modid>): ' + name);
        if (raw.sources.length > 20) throw new Error('entry sources must have at most 20 entries');
        const sources = [...new Set(raw.sources.map(parseSource))];
        if (knownChapters) {
          for (const s of sources) {
            if (s.startsWith('chapter:') && !knownChapters.has(s.slice(8))) {
              throw new Error('entry source chapter code is not in the loaded book (' + name + '): ' + s);
            }
          }
        }
        let requires = [];
        if (raw.spoiler !== undefined && raw.spoiler !== null) {
          if (typeof raw.spoiler !== 'object' || Array.isArray(raw.spoiler)) throw new Error('entry spoiler must be an object like {requires:[CODE]}');
          requires = codes(raw.spoiler.requires, 'entry spoiler.requires', SPOILER_REQUIRES_MAX);
        }
        const priority = raw.priority === undefined ? 50 : Number(raw.priority);
        if (!Number.isFinite(priority) || priority < 0 || priority > 100) throw new Error('entry priority must be 0-100');
        let id = raw.id === undefined ? '' : String(raw.id).trim();
        if (id && !/^[A-Za-z0-9_-]{1,48}$/.test(id)) throw new Error('entry id must match [A-Za-z0-9_-]{1,48}: ' + raw.id);
        if (!id) {
          const match = entries.find((e) => e.type === type && e.name === name);
          id = match ? match.id : ('wb-' + String(entries.length + 1).replace(/^/, '') + '-' + Math.random().toString(36).slice(2, 8));
        }
        const item = {
          id, name, type, keys, text: body, sources,
          spoiler: { requires },
          constant,
          priority: Math.round(priority),
          enabled: raw.enabled === false ? false : true,
          updatedAtMs: now,
        };
        const idx = entries.findIndex((e) => e.id === id);
        if (idx >= 0) { entries[idx] = item; report.entriesUpdated++; }
        else { entries.push(item); report.entriesAdded++; }
      }
    }
  }

  if (patch.notes !== undefined) next.notes = text(patch.notes, 4000, 'notes', false);
  if (patch.readNextOffset !== undefined) {
    const off = Number(patch.readNextOffset);
    if (!Number.isInteger(off) || off < 0) throw new Error('readNextOffset must be a non-negative integer');
    next.readNextOffset = off;
  }

  const chap = new Set(next.source.chapters);
  const quest = new Set(next.source.quests);
  const mods = new Set(next.source.mods);
  for (const k of VOLUME_KINDS) for (const v of next.storybook[k]) { chap.add(v.code); for (const q of v.keyNodes || []) quest.add(q); }
  for (const e of next.worldbook.entries) for (const s of e.sources || []) {
    if (s.startsWith('chapter:')) chap.add(s.slice(8));
    else if (s.startsWith('quest:')) quest.add(s.slice(6));
    else if (s.startsWith('mod:')) mods.add(s.slice(4));
  }
  next.source = { chapters: [...chap].sort(), quests: [...quest].sort(), mods: [...mods].sort().slice(0, 128) };
  next.world = String(world || next.world || '');
  next.built = VOLUME_KINDS.some((k) => next.storybook[k].length > 0) || next.worldbook.entries.length > 0;
  next.builtAtMs = next.builtAtMs || now;
  next.updatedAtMs = now;
  const file = saveCodex(runDir, world, next);
  return { codex: next, file, report };
}

export function computeUnlockedSet(progress) {
  const out = new Set();
  const quests = progress && Array.isArray(progress.quests) ? progress.quests : [];
  for (const q of quests) {
    if (!q || typeof q.code !== 'string') continue;
    const c = q.code.toUpperCase();
    if (!CODE_RE.test(c) || /^0+$/.test(c)) continue;
    if (q.completed === true || q.unlocked === true) out.add(c);
  }
  return out;
}

export function entryVisible(entry, unlocked) {
  const req = (entry && entry.spoiler && Array.isArray(entry.spoiler.requires)) ? entry.spoiler.requires : [];
  if (!req.length) return true;
  if (!unlocked) return false;
  return req.every((c) => unlocked.has(String(c).toUpperCase()));
}

/**
 * Query codex: keyword/tag lookup. Only enabled entries are returned; entries with spoiler.requires
 * are hidden unless every required quest code is in `unlocked` (includeLocked=true returns them).
 */
export function queryCodex(runDir, world, opts = {}) {
  const codex = loadCodex(runDir, world);
  if (!codex || !codex.built) throw new Error('世界书/剧情书（codex）尚未建立：先 storyweaver_ftb_book 分页读完任务书，再用 storyweaver_codex_write 写入。');
  const unlocked = opts.unlocked instanceof Set ? opts.unlocked : null;
  const includeLocked = opts.includeLocked === true;
  const limit = Math.max(1, Math.min(40, Number(opts.limit) || 8));
  const rawTokens = [...String(opts.query || '').toLowerCase().split(/[\s,，。;；:：、!?！？()（）[\]【】]+/), ...(Array.isArray(opts.keys) ? opts.keys : []).map((k) => String(k).toLowerCase())]
    .map((s) => s.trim()).filter((s) => s.length >= 1);
  const tokens = [...new Set(rawTokens)];
  let locked = 0;
  const scored = [];
  for (const e of codex.worldbook.entries) {
    if (e.enabled === false) continue;
    if (!includeLocked && !entryVisible(e, unlocked)) { locked++; continue; }
    const hay = (e.name + ' ' + e.type + ' ' + e.keys.join(' ') + ' ' + e.text).toLowerCase();
    let score = 0;
    if (tokens.length) {
      for (const t of tokens) {
        if (t.length < 2) continue;
        if (e.keys.some((k) => String(k).toLowerCase() === t)) score += 3;
        else if (e.keys.some((k) => String(k).toLowerCase().includes(t))) score += 2;
        if (hay.includes(t)) score += 1;
      }
      if (e.constant) score += 0.5;
      if (score <= 0) continue;
    } else {
      score = e.constant ? 2 : 1;
    }
    scored.push({ e, score });
  }
  scored.sort((a, b) => (b.score - a.score) || ((b.e.constant ? 1 : 0) - (a.e.constant ? 1 : 0)) || (b.e.priority - a.e.priority) || a.e.name.localeCompare(b.e.name));
  const entries = scored.slice(0, limit).map(({ e, score }) => ({
    id: e.id, name: e.name, type: e.type, keys: e.keys, text: e.text, sources: e.sources,
    spoiler: e.spoiler, constant: !!e.constant, priority: e.priority, score,
  }));
  const volumes = [];
  for (const kind of VOLUME_KINDS) {
    for (const v of codex.storybook[kind]) {
      volumes.push({ kind, code: v.code, title: v.title, summary: v.summary, keyNodes: v.keyNodes || [], order: v.order });
    }
  }
  return {
    ok: true,
    world: codex.world,
    built: !!codex.built,
    query: String(opts.query || ''),
    tokens,
    unlockedKnown: !!unlocked,
    unlockedCount: unlocked ? unlocked.size : 0,
    entries,
    lockedEntries: locked,
    volumes,
    notes: codex.notes || '',
    summary: codexSummary(codex),
  };
}

/** Short status block for the waker prompt. */
export function codexPromptSummary(codex) {
  if (!codex) return '世界书/剧情书尚未建立（codex.json 不存在）。请先 storyweaver_ftb_book 分页读完全部任务书（offset 从 0 起，每次 limit=2（不要超过 3），按 nextOffset 多页读到 done=true；不要用 cua/bash/文件工具读溢出文件），判断主线卷/支线卷/教程与关键设定条目，再用 storyweaver_codex_write 完成首次建立（可分批增量写入；replace=true 重建）。';
  const s = codexSummary(codex);
  const base = '世界书/剧情书已建立：主线卷 ' + s.volumeCounts.mainline + ' / 支线卷 ' + s.volumeCounts.sideline + ' / 教程卷 ' + s.volumeCounts.tutorial + '；世界书条目 ' + s.entryCount + ' 条（启用 ' + s.enabledEntryCount + '，常驻 ' + s.constantEntryCount + '）。';
  if (s.readNextOffset > 0) {
    return base + '【通读尚未完成】上次读到 offset=' + s.readNextOffset + '（尚未 done=true）。请先 storyweaver_ftb_book 从 offset=' + s.readNextOffset + ' 起按 nextOffset 翻页读完所有页面（直到 done=true；每次 limit=2（不要超过 3），不要用 cua/bash/文件工具读溢出文件），再用 storyweaver_codex_write 补全剩余的主线卷/支线卷/教程卷与设定条目；全部读完后在 codex_write 里传 readNextOffset: 0（或 notes 注明读完）。';
  }
  return base + '需要设定或剧情摘要时先 storyweaver_codex_query（用当前事件相关的 keywords）。';
}

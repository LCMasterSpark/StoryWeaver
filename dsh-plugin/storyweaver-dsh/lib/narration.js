/** Non-Dev presets: strip special tags and prefix narration text with "[DS] ". */
export function sanitizeNarrationText(text) {
  let s = String(text ?? '');
  s = s
    .replace(/\[seq\s*\d+\]/gi, ' ')
    .replace(/<debug>[\s\S]*?<\/debug>/gi, ' ')
    .replace(/<[^<>]{0,200}>/g, ' ')
    .replace(/\[\[[\s\S]{0,400}?\]\]/g, ' ')
    .replace(/\{\{[\s\S]{0,400}?\}\}/g, ' ')
    .replace(/\[\s*\/?\s*(?:DS\s*BOX|BOX|debug)\s*\]/gi, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(/^(\[DS\]\s*)+/i, '').trim();
  if (!s) s = '……';
  return '[DS] ' + s;
}

export function sanitizeNarrationArgs(name, args) {
  const a = { ...args };
  if (name === 'say') {
    a.message = sanitizeNarrationText(a.message);
  } else {
    if (a.title !== undefined) a.title = sanitizeNarrationText(a.title);
    if (a.subtitle !== undefined) a.subtitle = sanitizeNarrationText(a.subtitle);
    if (!a.title && !a.subtitle) a.title = '[DS] ……';
    else if (!a.title) a.title = sanitizeNarrationText(a.subtitle);
  }
  return a;
}

/** Normalize the mod's settings.language value to zh_cn / en_us (or null when unknown). */
export function normalizeLanguage(language) {
  const l = String(language || '').toLowerCase();
  if (l.startsWith('zh')) return 'zh_cn';
  if (l.startsWith('en')) return 'en_us';
  return null;
}

/**
 * Strict language check for player-facing narration (say/title).
 * zh_cn: the text must be written in Chinese (CJK must carry most of the letters; proper nouns may stay in Latin).
 * en_us: the text must not contain any CJK characters.
 * Returns { ok: true } or { ok: false, reason } with a message the model can act on.
 */
export function validateNarrationLanguage(text, language) {
  const lang = normalizeLanguage(language);
  const s = String(text ?? '');
  if (!lang || lang === 'en_us') {
    if (lang === 'en_us') {
      const cjk = (s.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
      if (cjk > 0) {
        return { ok: false, reason: 'Language mismatch: language is en_us, so narration must be written in English with no Chinese characters. Rewrite in English and call the tool again.' };
      }
    }
    return { ok: true };
  }
  const cjk = (s.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  const letters = cjk + latin;
  if (letters === 0) return { ok: true };
  if (cjk === 0) {
    return { ok: false, reason: '语言不符：当前设定为中文（zh_cn），播报必须用中文书写，不能整段英文。请改成中文后再调用。' };
  }
  if (cjk / letters < 0.35) {
    return { ok: false, reason: `语言不符：当前设定为中文（zh_cn），中文占比过低（${Math.round((cjk * 100) / letters)}%）。请用中文重写（专有名词和玩家名可保留原文）。` };
  }
  return { ok: true };
}

/** Check every text field of a say/title call against the current language. */
export function validateNarrationArgsLanguage(name, args, language) {
  if (name === 'say') return validateNarrationLanguage(args.message, language);
  for (const field of ['title', 'subtitle']) {
    if (args[field] !== undefined && args[field] !== null && args[field] !== '') {
      const r = validateNarrationLanguage(args[field], language);
      if (!r.ok) return { ok: false, reason: `${field}: ${r.reason}` };
    }
  }
  return { ok: true };
}

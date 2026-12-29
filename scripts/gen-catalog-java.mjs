// Regenerate mod/src/main/java/com/storyweaver/client/CatalogData.java from lib/catalog.js
// so the in-game F9 page and the DSH plugin / standalone host pages share names and defaults.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG } from '../dsh-plugin/storyweaver-dsh/lib/catalog.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '..', 'mod', 'src', 'main', 'java', 'com', 'storyweaver', 'client', 'CatalogData.java');
const js = (v) => JSON.stringify(String(v ?? ''));
const arr = (xs) => (xs && xs.length ? 'new String[]{' + xs.map(js).join(', ') + '}' : 'null');
const kinds = new Set(['bool', 'int', 'text', 'list', 'secret', 'enum', 'multiselect']);
const chunkStr = (raw, cont, limit = 60) => {
  const chars = Array.from(String(raw ?? ''));
  if (!chars.length) return '""';
  const parts = [];
  let cur = '';
  for (const ch of chars) {
    if (cur.length >= limit) { parts.push(cur); cur = ''; }
    cur += ch;
  }
  if (cur) parts.push(cur);
  return parts.map(js).join(' +\n' + cont);
};
let out = [];
out.push('package com.storyweaver.client;');
out.push('');
out.push('/** GENERATED from dsh-plugin/storyweaver-dsh/lib/catalog.js by scripts/gen-catalog-java.mjs. Do not edit by hand. */');
out.push('public final class CatalogData {');
out.push('    private CatalogData() {');
out.push('    }');
out.push('');
out.push('    public static final class Item {');
out.push('        public final String key;');
out.push('        public final String label;');
out.push('        public final String desc;');
out.push('        public final String kind;');
out.push('        public final int min;');
out.push('        public final int max;');
out.push('        public final String[] values;');
out.push('        public final String[] labels;');
out.push('        public final String def;');
out.push('');
out.push('        public Item(String key, String label, String desc, String kind, int min, int max, String[] values, String[] labels, String def) {');
out.push('            this.key = key;');
out.push('            this.label = label;');
out.push('            this.desc = desc;');
out.push('            this.kind = kind;');
out.push('            this.min = min;');
out.push('            this.max = max;');
out.push('            this.values = values;');
out.push('            this.labels = labels;');
out.push('            this.def = def;');
out.push('        }');
out.push('    }');
out.push('');
out.push('    public static final class Cat {');
out.push('        public final String id;');
out.push('        public final String title;');
out.push('        public final String subtitle;');
out.push('        public final String hint;');
out.push('        public final Item[] items;');
out.push('');
out.push('        public Cat(String id, String title, String subtitle, String hint, Item[] items) {');
out.push('            this.id = id;');
out.push('            this.title = title;');
out.push('            this.subtitle = subtitle;');
out.push('            this.hint = hint;');
out.push('            this.items = items;');
out.push('        }');
out.push('    }');
out.push('');
out.push('    private static final Cat[] CATS = {');
const modCats = CATALOG.map((c) => ({ ...c, items: c.items.filter((it) => it.surface === 'mod') }));
const I16 = '                ';
for (const c of modCats) {
  out.push('        new Cat(' + js(c.id) + ', ' + js(c.title) + ', ' + js(c.subtitle || '') + ', ' + js(c.hint || '') + ', new Item[]{');
  for (const it of c.items) {
    if (!kinds.has(it.kind)) throw new Error('unsupported kind ' + it.kind + ' for ' + it.key);
    const vals = it.options ? it.options.map((o) => o.value) : null;
    const labels = it.options ? it.options.map((o) => o.label) : null;
    const def = JSON.stringify(it.def);
    out.push(I16 + 'new Item(' + js(it.key) + ', ' + js(it.label) + ',');
    out.push(I16 + '        ' + chunkStr(it.desc || '', I16 + '        ') + ',');
    const tail = [js(it.kind) + ',', (it.min ?? 0) + ',', (it.max ?? 0) + ',', arr(vals) + ',', arr(labels) + ',', chunkStr(def, I16 + '        ') + '),'];
    let line = I16 + '        ';
    for (const tok of tail) {
      if (line.length + tok.length + 1 > 180 && line.trim().length) {
        out.push(line.replace(/\s+$/, ''));
        line = I16 + '        ';
      }
      line += tok + ' ';
    }
    out.push(line.replace(/\s+$/, ''));
  }
  out.push('        }),');
}
out.push('    };');
out.push('');
out.push('    public static Cat[] cats() {');
out.push('        return CATS.clone();');
out.push('    }');
out.push('}');
fs.writeFileSync(OUT, out.join('\n') + '\n', 'utf8');
console.log('wrote ' + OUT + ' (' + modCats.reduce((n, c) => n + c.items.length, 0) + ' mod items across ' + modCats.length + ' categories)');

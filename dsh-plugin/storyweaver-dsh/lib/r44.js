// R44: first-run setup wizard support — launcher scan, one-click mod jar install, pre-install
// baseline / one-click cleanup, diagnostics export, and human-readable errors. Plain node.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const stamp = () => new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);

export function humanizeError(err, modUrl = '') {
  const raw = String((err && err.message) || err || '').trim();
  const where = modUrl ? `（${modUrl}）` : '';
  if (/fetch failed|ECONNREFUSED|EHOSTUNREACH|ENOTFOUND|socket hang up|connect/i.test(raw)) {
    return `游戏里暂时连不上${where}。请先启动 Minecraft 并进入一个世界；刚启动时等几秒再试。`;
  }
  if (/timeout|aborted|timed out/i.test(raw)) return `游戏（或对话服务）响应太慢，请稍后再试${where}。`;
  if (/HTTP 401|unauthorized|invalid token/i.test(raw)) return '口令对不上：请确认插件里的口令和游戏 config/storyweaver-common.toml 的 token 一致（重置口令后需要重启游戏一次）。';
  if (/HTTP 404/.test(raw)) return '找不到需要的接口：请确认整合包里装的是本版本的 StoryWeaver 模组。';
  if (/HTTP 400/.test(raw)) return '设置或内容没有通过校验：请检查填写的内容再试一次。';
  if (/HTTP 5\d\d/.test(raw)) return '游戏里的 StoryWeaver 出了点问题：请重进世界或查看游戏日志。';
  return raw || '操作没有成功，请稍后再试。';
}

function driveLetters() {
  const out = [];
  for (const c of 'CDEFGHIJKLMNOPQRSTUVWXYZAB') if (isDir(c + ':\\')) out.push(c + ':');
  return out;
}

export function scanInstances(extraRoots = []) {
  const home = os.homedir();
  const appdata = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const roots = new Set();
  roots.add(path.join(appdata, '.minecraft'));
  const mcVersions = path.join(appdata, '.minecraft', 'versions');
  if (isDir(mcVersions)) for (const n of fs.readdirSync(mcVersions)) roots.add(path.join(mcVersions, n));
  for (const d of driveLetters()) {
    for (const name of ['PCL', '.PCL', 'PCL2', 'Minecraft', 'MC']) {
      const base = path.join(d + '\\', name, '.minecraft');
      if (isDir(base)) {
        roots.add(base);
        const vs = path.join(base, 'versions');
        if (isDir(vs)) for (const n of fs.readdirSync(vs)) roots.add(path.join(vs, n));
      }
    }
    for (const n of ['.minecraft']) if (isDir(path.join(d + '\\', n))) roots.add(path.join(d + '\\', n));
  }
  for (const r of extraRoots) if (r && isDir(r)) roots.add(path.resolve(r));
  const out = [];
  const seen = new Set();
  for (const root of roots) {
    const mods = path.join(root, 'mods');
    if (!isDir(mods)) continue;
    if (seen.has(root)) continue;
    seen.add(root);
    let jars = [];
    try { jars = fs.readdirSync(mods).filter((f) => f.toLowerCase().endsWith('.jar')); } catch { jars = []; }
    const ftbQuestJar = jars.find((f) => /^ftb-quests(-forge)?[-_]/i.test(f) || /^ftb-quests\.jar$/i.test(f)) || '';
    const swJar = jars.find((f) => /^storyweaver[-_]/i.test(f)) || '';
    let forge = false; let forgeVersion = ''; let mcVersion = '';
    try {
      const vjson = fs.readdirSync(root).find((f) => f.endsWith('.json') && f !== 'options.txt');
      if (vjson) {
        const j = JSON.parse(fs.readFileSync(path.join(root, vjson), 'utf8'));
        mcVersion = String(j.id || vjson.slice(0, -5));
        for (const lib of (Array.isArray(j.libraries) ? j.libraries : [])) {
          const nm = String(lib && lib.name || '');
          if (/^net\.minecraftforge:forge:/.test(nm)) { forge = true; forgeVersion = nm.split(':').pop(); }
        }
      }
    } catch { /* ignore malformed version json */ }
    if (!forge && /forge/i.test(path.basename(root))) forge = true;
    out.push({ name: path.basename(root), runDir: root, modsDir: mods, jarCount: jars.length, hasFtbQuests: !!ftbQuestJar, ftbQuestsJar: ftbQuestJar, hasStoryWeaver: !!swJar, storyweaverJar: swJar, forge, forgeVersion, mcVersion });
  }
  out.sort((a, b) => Number(b.hasFtbQuests) - Number(a.hasFtbQuests) || Number(b.hasStoryWeaver) - Number(a.hasStoryWeaver));
  return out;
}

export function findModJar(extra = []) {
  const cands = [];
  const addDir = (d) => {
    try {
      for (const f of fs.readdirSync(d).filter((x) => /^storyweaver-.*\.jar$/i.test(x) && !/-sources|-javadoc|-unobfuscated/i.test(x)).sort()) {
        cands.push(path.join(d, f));
      }
    } catch { /* ignore */ }
  };
  for (const p of extra) {
    if (!p) continue;
    if (isFile(p)) cands.push(p);
    else if (isDir(p)) addDir(p);
  }
  const dirs = [];
  const here = path.dirname(fileURLToPath(import.meta.url));
  dirs.push(path.resolve(here, '..', '..')); // folder containing the plugin folder (release layout)
  dirs.push(path.resolve(here, '..')); // plugin folder
  dirs.push(path.resolve(here, '..', '..', '..', 'dist')); // repo dist
  dirs.push(path.resolve(here, '..', '..', '..', 'mod', 'build', 'libs')); // repo build
  for (const d of dirs) if (isDir(d)) addDir(d);
  cands.sort(function (a, b) { try { return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs; } catch { return 0; } });
  return cands[0] || '';
}

export function parseModToml(file) {
  try {
    const s = fs.readFileSync(file, 'utf8');
    const port = Number((s.match(/^\s*port\s*=\s*(\d+)/m) || [])[1]) || 25585;
    const host = (s.match(/^\s*host\s*=\s*"([^"]+)"/m) || [])[1] || '127.0.0.1';
    const token = (s.match(/^\s*token\s*=\s*"([^"]+)"/m) || [])[1] || '';
    return { host, port, token };
  } catch { return { host: '127.0.0.1', port: 25585, token: '' }; }
}

export function installToInstance(runDir, jarPath) {
  const rd = path.resolve(runDir || '');
  const mods = path.join(rd, 'mods');
  if (!isDir(mods)) throw new Error('这个实例里没有 mods 文件夹：' + rd);
  if (!jarPath || !isFile(jarPath)) throw new Error('找不到要安装的 StoryWeaver 模组 jar（请先构建模组或把它放在插件目录旁）');
  for (const f of fs.readdirSync(mods)) if (/^storyweaver[-_].*\.jar$/i.test(f)) fs.rmSync(path.join(mods, f), { force: true });
  const name = path.basename(jarPath);
  fs.copyFileSync(jarPath, path.join(mods, name));
  const toml = parseModToml(path.join(rd, 'config', 'storyweaver-common.toml'));
  return { runDir: rd, jarPath: path.join(mods, name), jarName: name, modUrl: `http://${toml.host}:${toml.port}`, token: toml.token };
}

function listTree(dir) {
  const out = [];
  const walk = (d, rel) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? rel + '/' + ent.name : ent.name;
      if (ent.isDirectory()) walk(path.join(d, ent.name), r);
      else out.push(r);
    }
  };
  if (isDir(dir)) walk(dir, '');
  return out.sort();
}

const baselineDir = (runDir) => path.join(runDir, '.storyweaver-baseline');

export function createBaseline(runDir, world) {
  const rd = path.resolve(runDir || '');
  if (!rd || !isDir(rd)) throw new Error('运行目录不存在：' + runDir);
  if (!world) throw new Error('现在还不知道是哪个世界：请先启动游戏并进入世界，再点「创建安装前基准备份」。');
  const base = baselineDir(rd);
  if (isDir(base)) throw new Error('已经有安装前基准备份了（重装或清理后可再创建）：' + base);
  fs.mkdirSync(base, { recursive: true });
  fs.writeFileSync(path.join(base, 'baseline.json'), JSON.stringify({ world, createdAt: new Date().toISOString(), runDir: rd }, null, 2));
  const quests = path.join(rd, 'config', 'ftbquests', 'quests');
  if (isDir(quests)) fs.cpSync(quests, path.join(base, 'quests'), { recursive: true });
  const swDir = path.join(rd, 'saves', world, 'storyweaver');
  if (isDir(swDir)) fs.cpSync(swDir, path.join(base, 'storyweaver'), { recursive: true });
  const cfg = path.join(rd, 'config', 'storyweaver-common.toml');
  if (isFile(cfg)) fs.copyFileSync(cfg, path.join(base, 'storyweaver-common.toml'));
  const man = path.join(rd, 'saves', world, 'ftbquests');
  if (isDir(man)) fs.cpSync(man, path.join(base, 'ftbquests'), { recursive: true });
  return { ok: true, baseline: base, world, files: listTree(base).length };
}

export async function cleanupToBaseline(runDir, worldOverride, reload) {
  const rd = path.resolve(runDir || '');
  const base = baselineDir(rd);
  const metaFile = path.join(base, 'baseline.json');
  if (!isDir(base) || !isFile(metaFile)) throw new Error('还没有安装前基准备份。请先在向导里点「创建安装前基准备份」（需要进入世界并连上游戏），再一键清理。');
  let world = worldOverride;
  try { world = world || JSON.parse(fs.readFileSync(metaFile, 'utf8')).world; } catch { /* ignore */ }
  if (!world) throw new Error('基准备份缺少世界信息，无法清理。');
  // 1) backup current AI state (storyweaver data + FTB files) into a timestamped folder
  const bdir = path.join(rd, 'saves', world, 'storyweaver-cleanup-backup-' + stamp());
  fs.mkdirSync(bdir, { recursive: true });
  const swDir = path.join(rd, 'saves', world, 'storyweaver');
  for (const f of ['codex.json', 'memory.json', 'learnings.json', 'story.json', 'codex.backup.json']) {
    if (isFile(path.join(swDir, f))) fs.copyFileSync(path.join(swDir, f), path.join(bdir, f));
  }
  const quests = path.join(rd, 'config', 'ftbquests', 'quests');
  if (isDir(quests)) fs.cpSync(quests, path.join(bdir, 'quests'), { recursive: true });
  const ftbStore = path.join(rd, 'saves', world, 'ftbquests');
  if (isDir(ftbStore)) fs.cpSync(ftbStore, path.join(bdir, 'ftbquests'), { recursive: true });
  // 2) remove StoryWeaver world data (memory/codex/learnings/story + ftb manifest/audit)
  fs.rmSync(swDir, { recursive: true, force: true });
  fs.rmSync(ftbStore, { recursive: true, force: true });
  // 3) restore pre-install baseline
  fs.rmSync(quests, { recursive: true, force: true });
  if (isDir(path.join(base, 'quests'))) fs.cpSync(path.join(base, 'quests'), quests, { recursive: true });
  if (isDir(path.join(base, 'storyweaver'))) fs.cpSync(path.join(base, 'storyweaver'), swDir, { recursive: true });
  if (isDir(path.join(base, 'ftbquests'))) fs.cpSync(path.join(base, 'ftbquests'), ftbStore, { recursive: true });
  const cfg = path.join(rd, 'config', 'storyweaver-common.toml');
  if (isFile(path.join(base, 'storyweaver-common.toml'))) fs.copyFileSync(path.join(base, 'storyweaver-common.toml'), cfg);
  const notes = [];
  if (typeof reload === 'function') {
    try { notes.push('ftb reload: ' + JSON.stringify(await reload('/ftb/reload', {}))); } catch (e) { notes.push('ftb reload offline: ' + (e?.message ?? e)); }
    try { notes.push('story reload: ' + JSON.stringify(await reload('/story/reload', {}))); } catch (e) { notes.push('story reload offline: ' + (e?.message ?? e)); }
  }
  return { ok: true, world, backup: bdir, baseline: base, restoredQuests: listTree(quests).length, notes };
}

export function exportDiagnostics(info) {
  const lines = [
    'StoryWeaver · AI 导演 诊断报告',
    '生成时间: ' + new Date().toISOString(),
    '产品版本: ' + (info.product || '') + ' ' + (info.version || ''),
    '插件文件: ' + (info.pluginDir || ''),
    '运行目录: ' + (info.runDir || ''),
    '游戏连接: ' + (info.modOk ? '正常' : '连不上') + (info.modError ? '（' + info.modError + '）' : ''),
    '世界 / 在线: ' + (info.world || '未知') + ' / ' + (info.players ?? 0),
    '角色: ' + (info.role || ''),
    '唤醒: ' + (info.paused ? '已暂停' : '运行中') + ' · 播报: ' + (info.muted ? '已静音' : '正常') + ' · 写作: ' + (info.writingStopped ? '已停止' : '开启'),
    '世界书/剧情书: ' + JSON.stringify(info.codex || {}),
    '记忆: ' + JSON.stringify(info.memory || {}),
    '设置摘要(无口令): ' + JSON.stringify(info.settings || {}),
    '体检:',
    ...(Array.isArray(info.checks) ? info.checks.map((c) => `  ${c.ok ? '[OK]' : '[!!]'} ${c.name}: ${c.detail || ''}`) : []),
  ];
  const text = lines.join('\n') + '\n';
  const dir = info.exportDir && isDir(info.exportDir) ? info.exportDir : (isDir(info.runDir) ? info.runDir : os.homedir());
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'storyweaver-diagnostics-' + stamp() + '.txt');
  fs.writeFileSync(file, text, 'utf8');
  return { ok: true, path: file, text };
}

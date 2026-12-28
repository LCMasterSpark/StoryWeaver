// StoryWeaver snapshots (ported from bridge/snapshots.mjs in R22): filesystem copies of the
// story book, FTB Quests book and mod config under <snapshotRoot>/<world>/<name>/.
import fs from 'node:fs';
import path from 'node:path';
import { modCall } from './modtools.js';

export const SNAPSHOT_NAME_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const SNAPSHOT_SCOPES = ['story', 'ftb', 'config'];

/** Name for the automatic pre-write snapshot (R27); always matches SNAPSHOT_NAME_RE and stays <= 64 chars. */
export function autoSnapshotName(filename, attempt = 1) {
  const safe = String(filename || 'chapter').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 36);
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const ts = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  return ('auto-' + safe + '-' + ts + (attempt > 1 ? '-' + attempt : '')).slice(0, 64);
}

export const SNAPSHOT_TOOLS = [
  {
    name: 'snapshot_create',
    description: 'Create a named snapshot of the live story book (story.json), the FTB Quests book (chapters/*.snbt, data.snbt, chapter_groups.snbt) and the mod config into mod/run/.snapshots/<world>/<name>/. Refuses to overwrite an existing snapshot; the live story book must be valid JSON. Does not copy Minecraft save chunks (back up saves/ with the game closed for that).',
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' } },
      required: ['name'],
      additionalProperties: false,
    },
    call: async (mctx, a) => await snapshotCreate(mctx, a, (m, u, b) => modCall(mctx, m, u, b)),
  },
  {
    name: 'snapshot_list',
    description: 'List snapshots of the current world (name, createdAtMs, createdAt, scopes). Read-only.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    call: async (mctx, a) => await snapshotList(mctx, a, (m, u, b) => modCall(mctx, m, u, b)),
  },
  {
    name: 'snapshot_restore',
    description: 'Restore a snapshot of the current world and reload the live state: files are copied back atomically and the mod is then asked to reload the story book (POST /story/reload) and/or the FTB Quests book (POST /ftb/reload). Optional scopes: a subset of story, ftb, config (default all three). Restoring config writes storyweaver-common.toml; restart runClient for changed bridge settings to take effect.',
    parameters: {
      type: 'object',
      properties: {
        snapshot: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' },
        scopes: { type: 'array', items: { type: 'string', enum: ['story', 'ftb', 'config'] }, minItems: 1, description: 'Subset of story, ftb, config to restore (default: all).' },
      },
      required: ['snapshot'],
      additionalProperties: false,
    },
    call: async (mctx, a) => await snapshotRestore(mctx, a, (m, u, b) => modCall(mctx, m, u, b)),
  },
];

function checkName(name) {
  if (typeof name !== 'string' || !SNAPSHOT_NAME_RE.test(name)) throw new Error('snapshot name must match [A-Za-z0-9_-]{1,64}');
  return name;
}

function checkWorld(world) {
  if (typeof world !== 'string' || !world || world === '.' || world === '..' || /[\\/]/.test(world) || /[:*?"<>|]/.test(world)) {
    throw new Error('world name is not usable as a snapshot directory: ' + JSON.stringify(world));
  }
  return world;
}

function paths(ctx, world) {
  const run = ctx.runDir;
  return {
    worldDir: path.join(ctx.snapshotRoot, world),
    story: path.join(run, 'saves', world, 'storyweaver', 'story.json'),
    quests: path.join(run, 'config', 'ftbquests', 'quests'),
    config: path.join(run, 'config', 'storyweaver-common.toml'),
    ftbStore: path.join(run, 'saves', world, 'ftbquests'),
  };
}

const STORE_MANIFEST = 'storyweaver-manifest.json';
const STORE_AUDIT = 'storyweaver-audit.jsonl';

/**
 * R40: snapshots taken before R40 have no ftb/storyweaver-manifest.json. Reconcile the live
 * manifest with the restored chapter files so appended nodes / AI-owned chapters that no
 * longer exist do not linger in ownership metadata.
 */
function reconcileManifest(questsDir, manifestFile) {
  let man;
  try { man = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch { return; }
  if (!man || typeof man !== 'object') return;
  const chaptersDir = path.join(questsDir, 'chapters');
  const textOf = (filename) => {
    const f = path.join(chaptersDir, filename + '.snbt');
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
  };
  const chapters = man.chapters && typeof man.chapters === 'object' && !Array.isArray(man.chapters) ? man.chapters : {};
  for (const filename of Object.keys(chapters)) {
    if (textOf(filename) === null) delete chapters[filename];
  }
  const apps = man.appendedChapters && typeof man.appendedChapters === 'object' && !Array.isArray(man.appendedChapters) ? man.appendedChapters : {};
  for (const filename of Object.keys(apps)) {
    const text = textOf(filename);
    if (text === null) { delete apps[filename]; continue; }
    const entry = apps[filename];
    if (!entry || !Array.isArray(entry.nodes)) { delete apps[filename]; continue; }
    const kept = entry.nodes.filter((n) => n && typeof n.code === 'string' && text.includes(n.code));
    if (kept.length === 0) delete apps[filename];
    else if (kept.length !== entry.nodes.length) entry.nodes = kept;
  }
  man.version = 1;
  man.chapters = chapters;
  man.appendedChapters = apps;
  writeFileAtomic(manifestFile, JSON.stringify(man) + '\n');
}

/** One audit line per restore (audit stays append-only; rollback is itself an operation). */
function appendRestoreAudit(storeDir, snapshot, scopes, world) {
  const nowMs = Date.now();
  const entry = JSON.stringify({
    timeMs: nowMs, time: new Date(nowMs).toISOString(), operation: 'restore-snapshot',
    snapshot, scopes, world,
  });
  try {
    fs.mkdirSync(storeDir, { recursive: true });
    fs.appendFileSync(path.join(storeDir, STORE_AUDIT), entry + '\n');
  } catch { /* audit failure must not fail a restore that already rewrote files */ }
}

async function currentWorld(modCallFn) {
  const text = await modCallFn('GET', '/state');
  return checkWorld(JSON.parse(text).world);
}

function writeFileAtomic(target, data) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = target + '.restore-tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, target);
}

function countFiles(dir) {
  let n = 0;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) n += countFiles(path.join(dir, ent.name));
    else n++;
  }
  return n;
}

export async function snapshotCreate(ctx, args, modCallFn) {
  const name = checkName(args?.name);
  const world = await currentWorld(modCallFn);
  const p = paths(ctx, world);
  const dest = path.join(p.worldDir, name);
  if (fs.existsSync(dest)) throw new Error('snapshot already exists: ' + name);
  if (!fs.existsSync(p.story)) throw new Error('story book not found: ' + p.story);
  if (!fs.existsSync(p.quests)) throw new Error('FTB quests folder not found: ' + p.quests);
  if (!fs.existsSync(p.config)) throw new Error('mod config not found: ' + p.config);
  try {
    const story = fs.readFileSync(p.story, 'utf8');
    JSON.parse(story);
  } catch (e) {
    throw new Error('live story.json is not valid JSON; fix it before creating a snapshot (' + e.message + ')');
  }
  try {
    fs.mkdirSync(path.join(dest, 'story'), { recursive: true });
    fs.mkdirSync(path.join(dest, 'config'), { recursive: true });
    fs.copyFileSync(p.story, path.join(dest, 'story', 'story.json'));
    fs.cpSync(p.quests, path.join(dest, 'ftb', 'quests'), { recursive: true });
    const storeManifest = path.join(p.ftbStore, STORE_MANIFEST);
    if (fs.existsSync(storeManifest)) {
      fs.copyFileSync(storeManifest, path.join(dest, 'ftb', STORE_MANIFEST));
    }
    fs.copyFileSync(p.config, path.join(dest, 'config', 'storyweaver-common.toml'));
    const questFiles = countFiles(path.join(dest, 'ftb', 'quests'));
    const createdAtMs = Date.now();
    fs.writeFileSync(
      path.join(dest, 'manifest.json'),
      JSON.stringify({ version: 1, name, world, createdAtMs, createdAt: new Date(createdAtMs).toISOString(), scopes: SNAPSHOT_SCOPES }, null, 2) + '\n',
    );
    return JSON.stringify({ ok: true, name, world, path: dest, scopes: SNAPSHOT_SCOPES, questFiles });
  } catch (e) {
    fs.rmSync(dest, { recursive: true, force: true });
    throw e;
  }
}

export async function snapshotList(ctx, args, modCallFn) {
  const world = await currentWorld(modCallFn);
  const worldDir = path.join(ctx.snapshotRoot, world);
  const snapshots = [];
  if (fs.existsSync(worldDir)) {
    for (const ent of fs.readdirSync(worldDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      let man = null;
      try { man = JSON.parse(fs.readFileSync(path.join(worldDir, ent.name, 'manifest.json'), 'utf8')); } catch {}
      snapshots.push({
        name: ent.name,
        createdAt: man?.createdAt || null,
        createdAtMs: Number(man?.createdAtMs || 0),
        scopes: Array.isArray(man?.scopes) ? man.scopes : [],
        valid: !!man,
      });
    }
  }
  snapshots.sort((a, b) => a.createdAtMs - b.createdAtMs);
  return JSON.stringify({ ok: true, world, root: worldDir, snapshots });
}

export async function snapshotRestore(ctx, args, modCallFn) {
  const snapshot = checkName(args?.snapshot);
  let scopes = SNAPSHOT_SCOPES;
  if (args?.scopes !== undefined) {
    if (!Array.isArray(args.scopes) || args.scopes.length === 0 || args.scopes.some((s) => !SNAPSHOT_SCOPES.includes(s))) {
      throw new Error('scopes must be a non-empty array of: ' + SNAPSHOT_SCOPES.join(', '));
    }
    scopes = [...new Set(args.scopes)];
  }
  const world = await currentWorld(modCallFn);
  const p = paths(ctx, world);
  const src = path.join(p.worldDir, snapshot);
  const manifestFile = path.join(src, 'manifest.json');
  if (!fs.existsSync(manifestFile)) throw new Error('snapshot not found: ' + snapshot + ' (world ' + world + ')');
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch { throw new Error('snapshot manifest is unreadable: ' + snapshot); }
  if (manifest.world && manifest.world !== world) throw new Error('snapshot belongs to another world: ' + manifest.world);

  const reloaded = {};
  const notes = [];
  if (scopes.includes('story')) {
    const file = path.join(src, 'story', 'story.json');
    if (!fs.existsSync(file)) throw new Error('snapshot has no story/story.json: ' + snapshot);
    const data = fs.readFileSync(file);
    try { JSON.parse(data.toString('utf8')); } catch { throw new Error('snapshot story/story.json is not valid JSON'); }
    writeFileAtomic(p.story, data);
    try { reloaded.story = JSON.parse(await modCallFn('POST', '/story/reload', {})); }
    catch (e) { throw new Error('story files restored, but the mod story reload failed: ' + (e?.message ?? e)); }
  }
  if (scopes.includes('ftb')) {
    const srcQuests = path.join(src, 'ftb', 'quests');
    if (!fs.existsSync(srcQuests)) throw new Error('snapshot has no ftb/quests: ' + snapshot);
    const tmp = p.quests + '.restore-tmp';
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(p.quests), { recursive: true });
    fs.cpSync(srcQuests, tmp, { recursive: true });
    fs.rmSync(p.quests, { recursive: true, force: true });
    fs.renameSync(tmp, p.quests);
    const srcStoreManifest = path.join(src, 'ftb', STORE_MANIFEST);
    const liveStoreManifest = path.join(p.ftbStore, STORE_MANIFEST);
    if (fs.existsSync(srcStoreManifest)) {
      fs.mkdirSync(p.ftbStore, { recursive: true });
      writeFileAtomic(liveStoreManifest, fs.readFileSync(srcStoreManifest));
      notes.push('FTB write manifest restored from snapshot (ownership and appended nodes match the restored chapters)');
    } else if (fs.existsSync(liveStoreManifest)) {
      reconcileManifest(p.quests, liveStoreManifest);
      notes.push('FTB write manifest reconciled with the restored chapters (legacy snapshot without manifest backup)');
    }
    appendRestoreAudit(p.ftbStore, snapshot, scopes, world);
    try { reloaded.ftb = JSON.parse(await modCallFn('POST', '/ftb/reload', {})); }
    catch (e) { throw new Error('FTB quest files restored, but the mod quest reload failed: ' + (e?.message ?? e)); }
  }
  if (scopes.includes('config')) {
    const file = path.join(src, 'config', 'storyweaver-common.toml');
    if (!fs.existsSync(file)) throw new Error('snapshot has no config/storyweaver-common.toml: ' + snapshot);
    writeFileAtomic(p.config, fs.readFileSync(file));
    notes.push('config restored; restart runClient for changed bridge settings to take effect');
  }
  return JSON.stringify({ ok: true, snapshot, world, restored: scopes, reloaded, notes });
}

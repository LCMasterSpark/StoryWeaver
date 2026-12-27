import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import z from '@deepseek-ai/schemastery';
import { MOD_TOOLS, callModTool, modCall } from './modtools.js';
import { SNAPSHOT_TOOLS, snapshotCreate, autoSnapshotName } from './snapshots.js';
import { startWakerLoop, defaultStateFile, loadState as loadWakerState } from './waker.js';
import { presetSummaries, findPreset, PRESET_PLUGIN_KEYS } from './presets.js';
import { sanitizeNarrationText, sanitizeNarrationArgs, validateNarrationArgsLanguage } from './narration.js';

/** Row id in cordis.patch.yml; also the settings namespace of this plugin's config. */
export const name = 'storyweaver';
export const inject = ['webServer', 'settings', 'tools'];

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const MOD_CONFIG = path.join(REPO, 'mod', 'run', 'config', 'storyweaver-common.toml');
const RUN_DIR = path.join(REPO, 'mod', 'run');
const SNAPSHOT_ROOT = path.join(RUN_DIR, '.snapshots');
const NS = 'storyweaver';
const BRIDGE_PREFIX = '/api/storyweaver';
const MAX_JSON_BODY_BYTES = 64 * 1024;
const WAKE_TYPES_DEFAULT = ['player_join', 'player_leave', 'player_death', 'advancement', 'quest_completed', 'player_message'];
const DEFAULTS = {
  modUrl: 'http://127.0.0.1:25585',
  token: '',
  wakerEnabled: true,
  wakeTypes: WAKE_TYPES_DEFAULT,
  pollMs: 5000,
  minWakeIntervalMs: 30000,
  persona: '',
  dialogueMinIntervalSeconds: 0,
  newTaskCooldownSeconds: 120,
  maxNewTasksPerWake: 2,
  maxNewTasksPerHour: 6,
  rewardRulePreset: 'standard',
  learningEnabled: true,
  keepSpecialTags: false,
};

export const Config = z.object({
  modUrl: z.string().default(DEFAULTS.modUrl).volatile(),
  token: z.string().default(DEFAULTS.token).volatile(),
  wakerEnabled: z.boolean().default(DEFAULTS.wakerEnabled).volatile(),
  wakeTypes: z.array(z.string()).default([...WAKE_TYPES_DEFAULT]).volatile(),
  pollMs: z.number().default(DEFAULTS.pollMs).volatile(),
  minWakeIntervalMs: z.number().default(DEFAULTS.minWakeIntervalMs).volatile(),
  persona: z.string().default(DEFAULTS.persona).volatile(),
  dialogueMinIntervalSeconds: z.number().default(DEFAULTS.dialogueMinIntervalSeconds).volatile(),
  newTaskCooldownSeconds: z.number().default(DEFAULTS.newTaskCooldownSeconds).volatile(),
  maxNewTasksPerWake: z.number().default(DEFAULTS.maxNewTasksPerWake).volatile(),
  maxNewTasksPerHour: z.number().default(DEFAULTS.maxNewTasksPerHour).volatile(),
  rewardRulePreset: z.string().default(DEFAULTS.rewardRulePreset).volatile(),
  learningEnabled: z.boolean().default(DEFAULTS.learningEnabled).volatile(),
  keepSpecialTags: z.boolean().default(DEFAULTS.keepSpecialTags).volatile(),
});

function log(...args) {
  try {
    console.log('[storyweaver-dsh]', ...args);
  } catch {
    /* ignore */
  }
}

/** Token source: plugin config token, else env, else the mod's common TOML (loopback token). */
function readModToken() {
  if (process.env.STORYWEAVER_TOKEN) return process.env.STORYWEAVER_TOKEN;
  try {
    const text = fs.readFileSync(MOD_CONFIG, 'utf8');
    const m = /^\s*token\s*=\s*"([^"]*)"/m.exec(text);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

function effectiveToken(value) {
  return (value && value.token) || readModToken();
}

function normalizeModUrl(raw) {
  const value = String(raw || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s]+$/.test(value)) throw new Error(`modUrl must be an http(s) URL: ${raw}`);
  return value;
}

async function modGetState(value) {
  const base = normalizeModUrl((value && value.modUrl) || DEFAULTS.modUrl);
  const token = effectiveToken(value);
  const res = await fetch(`${base}/state`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    signal: AbortSignal.timeout(5000),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!res.ok || (data && data.ok === false)) {
    throw new Error(`mod bridge HTTP ${res.status}: ${(data && data.error) || text.slice(0, 200)}`);
  }
  if (data === null) throw new Error('mod bridge returned invalid JSON');
  return data;
}

async function modJson(value, method, urlPath, body) {
  const base = normalizeModUrl((value && value.modUrl) || DEFAULTS.modUrl);
  const token = effectiveToken(value);
  const res = await fetch(base + urlPath, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!res.ok || (data && data.ok === false)) {
    throw new Error(`mod bridge HTTP ${res.status}: ${(data && data.error) || text.slice(0, 200)}`);
  }
  if (data === null) throw new Error('mod bridge returned invalid JSON');
  return data;
}

const REWARD_RULE_VALUES = ['none', 'standard', 'generous', 'strict'];

function chapterName(raw) {
  return String(raw || '').replace(/\\/g, '/').split('/').pop().replace(/\.snbt$/i, '');
}

function newTaskStateFile(stateFile = defaultStateFile()) {
  return path.join(path.dirname(stateFile), 'new-task-state.json');
}

function loadNewTaskTimes(file, now) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    const arr = Array.isArray(s && s.times) ? s.times.filter((t) => typeof t === 'number' && Number.isFinite(t)) : [];
    return arr.filter((t) => now - t < 3600000);
  } catch {
    return [];
  }
}

function saveNewTaskTimes(file, times) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify({ times }, null, 2));
  fs.renameSync(file + '.tmp', file);
}

async function checkNewChapterQuota(mctx, value, filename) {
  let names;
  try {
    const data = await modJson({ modUrl: mctx.modUrl, token: mctx.token }, 'GET', '/ftb/chapters');
    names = new Set((data.chapters || []).map((c) => chapterName(c.filename)));
  } catch {
    return { isNew: false };
  }
  if (names.has(chapterName(filename))) return { isNew: false };
  const maxPerWake = Number(value.maxNewTasksPerWake ?? DEFAULTS.maxNewTasksPerWake);
  const maxPerHour = Number(value.maxNewTasksPerHour ?? DEFAULTS.maxNewTasksPerHour);
  const cooldownSec = Number(value.newTaskCooldownSeconds ?? DEFAULTS.newTaskCooldownSeconds);
  if (maxPerWake <= 0 || maxPerHour <= 0) {
    throw new Error('new task chapters are disabled by config (maxNewTasksPerWake / maxNewTasksPerHour = 0)');
  }
  const now = Date.now();
  const file = newTaskStateFile();
  const times = loadNewTaskTimes(file, now);
  let lastWakeMs = 0;
  try {
    lastWakeMs = loadWakerState(defaultStateFile()).lastWakeMs || 0;
  } catch {
    lastWakeMs = 0;
  }
  const sinceWake = times.filter((t) => t >= lastWakeMs).length;
  if (sinceWake >= maxPerWake) {
    throw new Error(`new task chapter per-wake limit reached (maxNewTasksPerWake=${maxPerWake}); wait for the next wake`);
  }
  if (cooldownSec > 0 && times.length) {
    const last = Math.max(...times);
    const elapsed = (now - last) / 1000;
    if (elapsed < cooldownSec) {
      throw new Error(`new task chapter cooldown active: ${Math.ceil(cooldownSec - elapsed)}s left (newTaskCooldownSeconds=${cooldownSec})`);
    }
  }
  if (times.length >= maxPerHour) {
    throw new Error(`new task chapter hourly limit reached (maxNewTasksPerHour=${maxPerHour})`);
  }
  return { isNew: true, file, now, times };
}

function writeJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'referrer-policy': 'no-referrer' });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = chunk;
    size += buffer.length;
    if (size > MAX_JSON_BODY_BYTES) return undefined;
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return undefined;
  }
}

function parseAuthority(authority) {
  try {
    const u = new URL(`http://${authority}`);
    return { host: u.host, hostname: u.hostname.replace(/^\[|\]$/g, '') };
  } catch {
    return null;
  }
}

function isLoopbackHostname(name) {
  return name === 'localhost' || name === '127.0.0.1' || name === '::1';
}

function isLoopbackAddress(address) {
  return typeof address === 'string' && (address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1' || address.startsWith('127.'));
}

/** Same-origin / local-only guard for our Web routes (same policy as the mainstream settings bridges). */
function isBridgeRequestAllowed(request) {
  const host = request.headers.host;
  if (typeof host !== 'string') return false;
  const hostUrl = parseAuthority(host);
  if (hostUrl === null) return false;
  if (request.headers['sec-fetch-site'] === 'cross-site') return false;
  const origin = request.headers.origin;
  if (origin !== undefined) {
    try {
      if (new URL(origin).host !== hostUrl.host) return false;
    } catch {
      return false;
    }
  }
  if (isLoopbackHostname(hostUrl.hostname)) return isLoopbackAddress(request.socket.remoteAddress);
  const localAddress = request.socket.localAddress;
  if (typeof localAddress === 'string' && localAddress !== '0.0.0.0' && localAddress !== '::') {
    const local = parseAuthority(localAddress.includes(':') ? `[${localAddress}]` : localAddress);
    if (local !== null && local.hostname === hostUrl.hostname) return true;
  }
  return false;
}

function bridgeAuthRejection(request, connection) {
  if (connection === undefined || connection === null) return 503;
  const admit = connection.admit;
  if (typeof admit === 'function') {
    try {
      const admission = admit.call(connection, request);
      if (admission && typeof admission === 'object' && 'rejection' in admission) return admission.rejection;
      if (admission && typeof admission === 'object' && 'peer' in admission) return undefined;
      return 503;
    } catch {
      return 503;
    }
  }
  return 503;
}

export function apply(ctx) {
  ctx.inject(['webServer', 'settings', 'tools'], (sctx) => {
    let connectionContext = sctx;
    try {
      sctx.inject(['connection.authentication'], (actx) => {
        connectionContext = actx;
        actx.effect(() => () => {
          if (connectionContext === actx) connectionContext = sctx;
        }, 'storyweaver: connection');
      });
    } catch (error) {
      log('connection.authentication unavailable:', error && error.message ? error.message : error);
    }
    const getConnection = () => {
      try {
        return connectionContext.get('connection');
      } catch {
        return undefined;
      }
    };

    const guard = (req, res) => {
      const rejection = bridgeAuthRejection(req, getConnection());
      if (rejection !== undefined) {
        const error = rejection === 401 || rejection === 403 ? 'host authentication required' : 'bridge admission unavailable';
        writeJson(res, rejection, { ok: false, error });
        return false;
      }
      if (!isBridgeRequestAllowed(req)) {
        writeJson(res, 403, { ok: false, error: 'requests must come from the local host or a configured trusted host' });
        return false;
      }
      if (req.method !== 'POST') {
        writeJson(res, 405, { ok: false, error: 'method not allowed' });
        return false;
      }
      return true;
    };

    const findDescriptor = () => {
      try {
        const list = sctx.settings.describe({ redactSecrets: false });
        return list.find((d) => String(d.ns) === NS) || null;
      } catch (error) {
        log('settings.describe failed:', error && error.message ? error.message : error);
        return null;
      }
    };
    const currentValue = () => {
      const d = findDescriptor();
      return { ...DEFAULTS, ...(d && d.value ? d.value : {}) };
    };
    // Never send the stored token back to the browser; the field is write-only there.
    const publicValue = () => ({ ...currentValue(), token: '' });
    const modCtx = () => {
      const value = currentValue();
      return { modUrl: normalizeModUrl(value.modUrl), token: effectiveToken(value), runDir: RUN_DIR, snapshotRoot: SNAPSHOT_ROOT };
    };
    const modConfigOf = async (value) => {
      const data = await modJson(value, 'GET', '/config');
      return data.config || {};
    };
    let lastUndo = null;
    // Build a preset preview without applying anything: the plugin ops and the mod /config patch,
    // both reduced to fields whose current value actually differs. Connection fields are never touched.
    const buildPreview = async (presetId) => {
      const preset = findPreset(presetId);
      if (!preset) throw new Error('unknown preset: ' + presetId);
      const value = currentValue();
      const pluginOps = [];
      const pluginPrev = {};
      for (const [key, next] of Object.entries(preset.plugin || {})) {
        if (!PRESET_PLUGIN_KEYS.has(key)) continue;
        const prev = value[key];
        if (JSON.stringify(prev) !== JSON.stringify(next)) {
          pluginOps.push({ op: 'set', path: [key], value: next });
          pluginPrev[key] = prev;
        }
      }
      let modPatch = {};
      let modPrev = {};
      let modError = null;
      try {
        const cur = await modConfigOf(value);
        for (const [key, next] of Object.entries(preset.mod || {})) {
          const prev = cur[key];
          if (JSON.stringify(prev) !== JSON.stringify(next)) {
            modPatch[key] = next;
            modPrev[key] = prev;
          }
        }
      } catch (error) {
        modError = error && error.message ? error.message : String(error);
      }
      const diff = [];
      for (const op of pluginOps) diff.push({ surface: 'plugin', key: op.path[0], from: pluginPrev[op.path[0]], to: op.value });
      for (const [key, next] of Object.entries(modPatch)) diff.push({ surface: 'mod', key, from: modPrev[key], to: next });
      return { preset, pluginOps, pluginPrev, modPatch, modPrev, modError, diff };
    };

    const ALLOWED_PATHS = new Set([
      'modUrl', 'token', 'wakerEnabled', 'wakeTypes', 'pollMs', 'minWakeIntervalMs', 'persona',
      'dialogueMinIntervalSeconds', 'newTaskCooldownSeconds', 'maxNewTasksPerWake', 'maxNewTasksPerHour',
      'rewardRulePreset', 'learningEnabled', 'keepSpecialTags',
    ]);
    const VALIDATORS = {
      modUrl: (v) => {
        normalizeModUrl(v);
        return String(v).trim().replace(/\/+$/, '');
      },
      token: (v) => String(v ?? ''),
      wakerEnabled: (v) => v === true,
      wakeTypes: (v) => {
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw new Error('wakeTypes must be an array of strings');
        return v;
      },
      pollMs: (v) => {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 500 || n > 600000) throw new Error('pollMs must be 500-600000');
        return n;
      },
      minWakeIntervalMs: (v) => {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 600000) throw new Error('minWakeIntervalMs must be 0-600000');
        return n;
      },
      persona: (v) => String(v ?? ''),
      dialogueMinIntervalSeconds: (v) => {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 3600) throw new Error('dialogueMinIntervalSeconds must be 0-3600');
        return n;
      },
      newTaskCooldownSeconds: (v) => {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 86400) throw new Error('newTaskCooldownSeconds must be 0-86400');
        return n;
      },
      maxNewTasksPerWake: (v) => {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 10) throw new Error('maxNewTasksPerWake must be an integer 0-10');
        return n;
      },
      maxNewTasksPerHour: (v) => {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 100) throw new Error('maxNewTasksPerHour must be an integer 0-100');
        return n;
      },
      rewardRulePreset: (v) => {
        if (!REWARD_RULE_VALUES.includes(v)) throw new Error('rewardRulePreset must be one of: ' + REWARD_RULE_VALUES.join(', '));
        return v;
      },
      learningEnabled: (v) => v === true,
      keepSpecialTags: (v) => v === true,
    };

    const routeDefs = [
      {
        kind: 'exact',
        path: `${BRIDGE_PREFIX}/describe`,
        handler: async (req, res) => {
          if (!guard(req, res)) return;
          const d = findDescriptor();
          if (!d) {
            const names = (() => {
              try {
                return sctx.settings.describe({ redactSecrets: true }).map((x) => String(x.ns));
              } catch {
                return [];
              }
            })();
            writeJson(res, 404, { ok: false, error: `settings namespace not found: ${NS}`, namespaces: names });
            return;
          }
          writeJson(res, 200, { ok: true, ns: NS, value: publicValue(), revision: d.revision });
        },
      },
      {
        kind: 'exact',
        path: `${BRIDGE_PREFIX}/mutate`,
        handler: async (req, res) => {
          if (!guard(req, res)) return;
          const body = await readJsonBody(req);
          if (!body || !Array.isArray(body.ops) || body.ops.length === 0) {
            writeJson(res, 400, { ok: false, error: 'body must be {ops:[{op:"set",path:[field],value}] , expectedRevision?}' });
            return;
          }
          const ops = [];
          try {
            for (const op of body.ops) {
              if (!op || op.op !== 'set' || !Array.isArray(op.path) || op.path.length !== 1) throw new Error('unsupported op (only set with a single path segment)');
              const key = String(op.path[0]);
              if (!ALLOWED_PATHS.has(key)) throw new Error(`unknown config field: ${key}`);
              const value = VALIDATORS[key](op.value);
              ops.push({ op: 'set', path: [key], value });
            }
            await sctx.settings.mutate(NS, ops, body.expectedRevision);
          } catch (error) {
            writeJson(res, 400, { ok: false, error: error && error.message ? error.message : String(error) });
            return;
          }
          const d = findDescriptor();
          writeJson(res, 200, { ok: true, ns: NS, value: publicValue(), revision: d ? d.revision : undefined });
        },
      },
      {
        kind: 'exact',
        path: `${BRIDGE_PREFIX}/test`,
        handler: async (req, res) => {
          if (!guard(req, res)) return;
          try {
            const value = currentValue();
            const data = await modGetState(value);
            writeJson(res, 200, {
              ok: true,
              mod: value.modUrl,
              world: data.world,
              difficulty: data.difficulty,
              dayTime: data.dayTime,
              playerCount: data.playerCount,
              latestSeq: data.latestSeq,
              narration: data.narration,
              language: data.language,
              channels: data.channels,
              players: Array.isArray(data.players) ? data.players.map((p) => p.name) : [],
            });
          } catch (error) {
            writeJson(res, 200, { ok: false, error: error && error.message ? error.message : String(error) });
          }
        },
      },
      {
        kind: 'exact',
        path: `${BRIDGE_PREFIX}/presets`,
        handler: async (req, res) => {
          if (!guard(req, res)) return;
          const body = await readJsonBody(req);
          const action = body && body.action;
          try {
            if (action === 'list') {
              writeJson(res, 200, { ok: true, presets: presetSummaries(), undoAvailable: lastUndo !== null });
              return;
            }
            if (action === 'preview') {
              const p = await buildPreview(body.presetId);
              writeJson(res, 200, {
                ok: true,
                preset: { id: p.preset.id, name: p.preset.name, description: p.preset.description, warning: p.preset.warning || '' },
                diff: p.diff,
                modError: p.modError,
              });
              return;
            }
            if (action === 'apply') {
              const p = await buildPreview(body.presetId);
              if (p.modError) throw new Error('mod config unavailable: ' + p.modError);
              if (p.pluginOps.length) {
                const d = findDescriptor();
                await sctx.settings.mutate(NS, p.pluginOps, d ? d.revision : undefined);
              }
              if (Object.keys(p.modPatch).length) await modJson(currentValue(), 'POST', '/config', { patch: p.modPatch });
              lastUndo = { plugin: p.pluginPrev, mod: p.modPrev, presetId: p.preset.id, at: Date.now() };
              const d2 = findDescriptor();
              writeJson(res, 200, {
                ok: true,
                applied: { presetId: p.preset.id, pluginOps: p.pluginOps.length, modPatch: Object.keys(p.modPatch).length },
                diff: p.diff,
                value: publicValue(),
                revision: d2 ? d2.revision : undefined,
                undoAvailable: true,
              });
              return;
            }
            if (action === 'undo') {
              if (!lastUndo) throw new Error('nothing to undo');
              const undo = lastUndo;
              const ops = Object.entries(undo.plugin).map(([key, prev]) => ({ op: 'set', path: [key], value: prev }));
              if (ops.length) {
                const d = findDescriptor();
                await sctx.settings.mutate(NS, ops, d ? d.revision : undefined);
              }
              const patch = {};
              for (const [key, prev] of Object.entries(undo.mod)) patch[key] = prev;
              if (Object.keys(patch).length) await modJson(currentValue(), 'POST', '/config', { patch });
              lastUndo = null;
              const d2 = findDescriptor();
              writeJson(res, 200, { ok: true, undone: undo.presetId, value: publicValue(), revision: d2 ? d2.revision : undefined, undoAvailable: false });
              return;
            }
            writeJson(res, 400, { ok: false, error: 'action must be list, preview, apply or undo' });
          } catch (error) {
            writeJson(res, 400, { ok: false, error: error && error.message ? error.message : String(error) });
          }
        },
      },
    ];

    const ALL_TOOLS = [...MOD_TOOLS, ...SNAPSHOT_TOOLS];
    const makeTool = (def) => ({
      name: 'storyweaver_' + def.name,
      description: def.description,
      parameters: def.parameters,
      output: {
        schema: { type: 'string' },
        render(args, value) {
          return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }];
        },
      },
      async execute(args) {
        const mctx = modCtx();
        const value = currentValue();
        let a = args && typeof args === 'object' ? args : {};
        if ((def.name === 'say' || def.name === 'title') && !value.keepSpecialTags) {
          a = sanitizeNarrationArgs(def.name, a);
        }
        if (def.name === 'say' || def.name === 'title') {
          let language = null;
          try {
            const cfg = await modConfigOf(value);
            language = cfg['settings.language'] || cfg.language || null;
          } catch {
            language = null;
          }
          const langCheck = validateNarrationArgsLanguage(def.name, a, language);
          if (!langCheck.ok) throw new Error(langCheck.reason);
        }
        let quota = null;
        if (def.name === 'ftb_write_chapter') {
          quota = await checkNewChapterQuota(mctx, value, a.filename);
          // R27: automatic snapshot before every chapter write; abort if the snapshot fails.
          let snapName = null;
          let snapErr = null;
          for (let attempt = 1; attempt <= 5; attempt++) {
            const candidate = autoSnapshotName(a.filename, attempt);
            try {
              await snapshotCreate(
                { modUrl: mctx.modUrl, token: mctx.token, runDir: mctx.runDir, snapshotRoot: mctx.snapshotRoot },
                { name: candidate },
                (m, u, b) => modCall(mctx, m, u, b),
              );
              snapName = candidate;
              break;
            } catch (error) {
              snapErr = error;
              if (!/snapshot already exists/.test(String(error && error.message ? error.message : error))) break;
            }
          }
          if (!snapName) {
            throw new Error('auto snapshot before ftb_write_chapter failed, write aborted: ' + (snapErr && snapErr.message ? snapErr.message : snapErr));
          }
          a = { ...a, snapshot: snapName };
        }
        const result = def.name.startsWith('snapshot_') ? await def.call(mctx, a) : await callModTool(mctx, def.name, a);
        if (quota && quota.isNew) {
          const now = Date.now();
          quota.times.push(now);
          saveNewTaskTimes(quota.file, quota.times.filter((t) => now - t < 3600000));
        }
        return result;
      },
    });

    sctx.effect(() => {
      const disposers = routeDefs.map((route) => sctx.webServer.register(route));
      return () => {
        for (const dispose of disposers) dispose();
      };
    }, 'storyweaver: routes');
    sctx.effect(() => {
      const disposers = ALL_TOOLS.map((def) => sctx.tools.register(makeTool(def)));
      return () => {
        for (const dispose of disposers) {
          try { dispose(); } catch { /* ignore */ }
        }
      };
    }, 'storyweaver: tools');

    // In-process waker: available once the desktop runtime exposes session control services.
    try {
      sctx.inject(['sessionController', 'agentDefaultModel'], (wctx) => {
        const stateFile = defaultStateFile();
        const client = {
          async createSession({ cwd, agentPreset }) {
            const value = await wctx.sessionController.create({ cwd, agentPreset });
            if (!value || !value.sessionId) throw new Error('sessionController.create returned no sessionId');
            return value.sessionId;
          },
          async selectModel(sessionId) {
            const selection = wctx.agentDefaultModel.currentSelection();
            if (!selection) throw new Error('agentDefaultModel.currentSelection() returned nothing');
            await wctx.sessionController.selectModel({
              sessionId,
              provider: selection.provider,
              model: selection.model,
              reasoningEffort: selection.reasoningEffort,
            });
          },
          async promptSession(sessionId, text) {
            const requestId = 'storyweaver-waker-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
            await wctx.sessionController.prompt(
              { sessionId, mode: 'queue', content: [{ type: 'text', text }], requestId },
              AbortSignal.timeout(120_000),
            );
          },
        };
        wctx.effect(() => {
          log('waker loop starting; state file ' + stateFile);
          return startWakerLoop({
            stateFile,
            client,
            cwd: REPO,
            preset: 'storyweaver',
            getConfig: () => {
              const v = currentValue();
              return {
                modUrl: normalizeModUrl(v.modUrl),
                token: effectiveToken(v),
                wakerEnabled: v.wakerEnabled,
                wakeTypes: v.wakeTypes,
                pollMs: v.pollMs,
                minWakeIntervalMs: v.minWakeIntervalMs,
                dialogueMinIntervalSeconds: v.dialogueMinIntervalSeconds,
                keepSpecialTags: v.keepSpecialTags,
              };
            },
            log: (m) => log('waker: ' + m),
            logError: (m) => log('waker error: ' + m),
          });
        }, 'storyweaver: waker');
      });
    } catch (error) {
      log('sessionController/agentDefaultModel unavailable, waker disabled:', error && error.message ? error.message : error);
    }

    log('host plugin ready (row storyweaver, routes /api/storyweaver/*, ' + ALL_TOOLS.length + ' storyweaver_* tools, in-process waker)');
  });
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import z from '@deepseek-ai/schemastery';
import { MOD_TOOLS, callModTool, modCall } from './modtools.js';
import { SNAPSHOT_TOOLS, snapshotCreate, autoSnapshotName } from './snapshots.js';
import { startWakerLoop, defaultStateFile, loadState as loadWakerState, saveState as saveWakerState } from './waker.js';
import { presetSummaries, findPreset, PRESET_PLUGIN_KEYS } from './presets.js';
import { sanitizeNarrationText, sanitizeNarrationArgs, validateNarrationArgsLanguage } from './narration.js';
import { validateChapter, categoryForIssues } from './qualitygate.js';
import { learningFileFor, loadLearningStore, injectLearnings, runLearningAction } from './learning.js';
import { defaultMetricsFile, bumpMetric, getMetrics, resetMetrics } from './metrics.js';
import { WORKSPACE_TITLE, ensureWorkspace, attachProjectSessions, sessionsRoot, workspaceDirFor, ensureDir } from './workspace.js';
import { loadCodex, saveCodex, emptyCodex, codexFileFor, mergeCodex, queryCodex, codexSummary, codexPromptSummary, computeUnlockedSet } from './codex.js';
import { memoryFileFor, emptyMemory, loadMemory, saveMemory, mergeShortEvents, memoryPromptSummary, memoryStats, runMemoryAction } from './memory.js';
import { recall, RECALL_DEFAULT_BUDGET } from './recall.js';
import { roleSummaries, findRole, DEFAULT_ROLE } from './roles.js';
import { validateStyleText, validateChapterStyle, chapterText, validateSpoilers } from './stylegate.js';
import { CATALOG } from './catalog.js';
import * as r44 from './r44.js';
import { API_HOST_DEFAULTS, apiKeyConfigured, createApiClient, testApiConnection } from './api-host.js';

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
  qualityGateRetries: 2,
  learningMaxEntries: 80,
  learningInjectLimit: 5,
  runDir: '',
  codexAutoBuild: true,
  appendRewardsEnabled: true,
  styleRole: DEFAULT_ROLE,
  writeAiChapters: true,
  appendAuthorMain: true,
  appendAuthorSide: true,
  mapViewEnabled: true,
  loreStrictness: 'standard',
  modelSource: API_HOST_DEFAULTS.modelSource,
  apiBaseUrl: API_HOST_DEFAULTS.apiBaseUrl,
  apiModel: API_HOST_DEFAULTS.apiModel,
  apiKey: '',
  apiTimeoutSeconds: API_HOST_DEFAULTS.apiTimeoutSeconds,
  apiMaxSteps: API_HOST_DEFAULTS.apiMaxSteps,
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
  qualityGateRetries: z.number().default(DEFAULTS.qualityGateRetries).volatile(),
  learningMaxEntries: z.number().default(DEFAULTS.learningMaxEntries).volatile(),
  learningInjectLimit: z.number().default(DEFAULTS.learningInjectLimit).volatile(),
  runDir: z.string().default(DEFAULTS.runDir).volatile(),
  codexAutoBuild: z.boolean().default(DEFAULTS.codexAutoBuild).volatile(),
  appendRewardsEnabled: z.boolean().default(DEFAULTS.appendRewardsEnabled).volatile(),
  styleRole: z.string().default(DEFAULTS.styleRole).volatile(),
  writeAiChapters: z.boolean().default(DEFAULTS.writeAiChapters).volatile(),
  appendAuthorMain: z.boolean().default(DEFAULTS.appendAuthorMain).volatile(),
  appendAuthorSide: z.boolean().default(DEFAULTS.appendAuthorSide).volatile(),
  mapViewEnabled: z.boolean().default(DEFAULTS.mapViewEnabled).volatile(),
  loreStrictness: z.string().default(DEFAULTS.loreStrictness).volatile(),
  modelSource: z.string().default(DEFAULTS.modelSource).volatile(),
  apiBaseUrl: z.string().default(DEFAULTS.apiBaseUrl).volatile(),
  apiModel: z.string().default(DEFAULTS.apiModel).volatile(),
  apiKey: z.string().default(DEFAULTS.apiKey).volatile(),
  apiTimeoutSeconds: z.number().default(DEFAULTS.apiTimeoutSeconds).volatile(),
  apiMaxSteps: z.number().default(DEFAULTS.apiMaxSteps).volatile(),
});

function log(...args) {
  try {
    console.log('[storyweaver-dsh]', ...args);
  } catch {
    /* ignore */
  }
}

/** Token source: plugin config token, else env, else the mod's common TOML (loopback token). */
function readModToken(runDir) {
  if (process.env.STORYWEAVER_TOKEN) return process.env.STORYWEAVER_TOKEN;
  try {
    const text = fs.readFileSync(path.join(runDir || RUN_DIR, 'config', 'storyweaver-common.toml'), 'utf8');
    const m = /^\s*token\s*=\s*"([^"]*)"/m.exec(text);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

function effectiveToken(value) {
  return (value && value.token) || readModToken(resolveRunDir(value));
}

function resolveRunDir(value) {
  const raw = String((value && value.runDir) || '').trim();
  return raw ? path.resolve(raw) : RUN_DIR;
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

const REWARD_RULE_VALUES = ['none', 'standard', 'generous', 'strict', 'claim'];
// R48/R51: 理赔 raises the mod reward caps to a generous but safe ceiling (总量 ≤4096，不卡死；XP 不变；blacklist stays).
const REIMBURSE_REWARD_PATCH = {
  'rewards.maxPerQuest': 32,
  'rewards.maxItemCount': 128,
  'rewards.maxXp': 100000,
  'rewards.maxXpLevels': 10000,
  'rewards.maxRandomBonus': 16,
  'rewards.maxTotalItemCount': 4096,
};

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
    // Never send the stored token or API key back to the browser; both fields are write-only.
    const publicValue = () => ({ ...currentValue(), token: '', apiKey: '' });
    const modCtx = () => {
      const value = currentValue();
      const runDir = resolveRunDir(value);
      return { modUrl: normalizeModUrl(value.modUrl), token: effectiveToken(value), runDir, snapshotRoot: path.join(runDir, '.snapshots') };
    };
    const modConfigOf = async (value) => {
      const data = await modJson(value, 'GET', '/config');
      return data.config || {};
    };
    let lastUndo = null;
    const metricsFile = defaultMetricsFile();
    const safeBump = (name, amount = 1, category = null) => {
      try { bumpMetric(metricsFile, name, amount, category || null); } catch { /* metrics must never break tools */ }
    };
    // R29 quality-gate retry budget: resets on success or whenever the waker starts a new wake.
    let gateState = { wakeMs: null, failures: 0 };
    // R41 per-wake narration budget + recent narration lines for repetition checks.
    let styleState = { wakeMs: null, roleId: null, say: 0, title: 0 };
    const narrationRecent = [];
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
      'rewardRulePreset', 'learningEnabled', 'keepSpecialTags', 'qualityGateRetries', 'learningMaxEntries', 'learningInjectLimit', 'runDir', 'codexAutoBuild', 'appendRewardsEnabled',
      'styleRole',
      'writeAiChapters', 'appendAuthorMain', 'appendAuthorSide', 'mapViewEnabled', 'loreStrictness',
      'modelSource', 'apiBaseUrl', 'apiModel', 'apiKey', 'apiTimeoutSeconds', 'apiMaxSteps',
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
      runDir: (v) => {
        const s = String(v ?? '').trim();
        if (s && !path.isAbsolute(s)) throw new Error('runDir must be an absolute path');
        return s;
      },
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
      appendRewardsEnabled: (v) => {
        if (typeof v !== 'boolean') throw new Error('appendRewardsEnabled must be a boolean');
        return v;
      },
      rewardRulePreset: (v) => {
        if (!REWARD_RULE_VALUES.includes(v)) throw new Error('rewardRulePreset must be one of: ' + REWARD_RULE_VALUES.join(', '));
        return v;
      },
      learningEnabled: (v) => v === true,
      keepSpecialTags: (v) => v === true,
      qualityGateRetries: (v) => {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 5) throw new Error('qualityGateRetries must be an integer 0-5');
        return n;
      },
      learningMaxEntries: (v) => {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 10 || n > 500) throw new Error('learningMaxEntries must be an integer 10-500');
        return n;
      },
      learningInjectLimit: (v) => {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > 10) throw new Error('learningInjectLimit must be an integer 1-10');
        return n;
      },
      codexAutoBuild: (v) => v === true,
      styleRole: (v) => {
        const id = String(v ?? '').trim();
        if (!findRole(id)) throw new Error('styleRole must be one of: ' + roleSummaries().map((r) => r.id).join(', '));
        return id;
      },
      writeAiChapters: (v) => v === true,
      appendAuthorMain: (v) => v === true,
      appendAuthorSide: (v) => v === true,
      mapViewEnabled: (v) => v === true,
      loreStrictness: (v) => {
        if (!['strict', 'standard', 'loose'].includes(v)) throw new Error('loreStrictness must be strict, standard or loose');
        return v;
      },
      modelSource: (v) => {
        if (!['dsh', 'api'].includes(v)) throw new Error('modelSource must be dsh or api');
        return v;
      },
      apiBaseUrl: (v) => {
        const s = String(v ?? '').trim();
        if (!s) return '';
        try {
          const u = new URL(s);
          if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('bad protocol');
        } catch {
          throw new Error('apiBaseUrl must be an http(s) URL, e.g. https://api.deepseek.com/v1');
        }
        return s.replace(/\/+$/, '');
      },
      apiModel: (v) => {
        const s = String(v ?? '').trim();
        if (s.length > 200) throw new Error('apiModel must be at most 200 characters');
        return s;
      },
      apiKey: (v) => String(v ?? '').trim(),
      apiTimeoutSeconds: (v) => {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 5 || n > 300) throw new Error('apiTimeoutSeconds must be an integer 5-300');
        return n;
      },
      apiMaxSteps: (v) => {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > 32) throw new Error('apiMaxSteps must be an integer 1-32');
        return n;
      },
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
            // R48: picking the 理赔 scale also raises the mod reward caps (allowed maxima; blacklist kept).
            if (ops.some((o) => o.path[0] === 'rewardRulePreset' && o.value === 'claim')) {
              try { await modJson(currentValue(), 'POST', '/config', { patch: REIMBURSE_REWARD_PATCH }); } catch { /* best effort; mod may be offline */ }
            }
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
        path: `${BRIDGE_PREFIX}/api-test`,
        handler: async (req, res) => {
          if (!guard(req, res)) return;
          try {
            const value = currentValue();
            const body = (await readJsonBody(req)) || {};
            const apiBaseUrl = typeof body.apiBaseUrl === 'string' && body.apiBaseUrl.trim() ? body.apiBaseUrl.trim() : value.apiBaseUrl;
            const apiModel = typeof body.apiModel === 'string' && body.apiModel.trim() ? body.apiModel.trim() : value.apiModel;
            const apiKey = typeof body.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : value.apiKey;
            const timeoutMs = Math.max(1000, (Number(value.apiTimeoutSeconds) || 60) * 1000);
            const result = await testApiConnection({ baseUrl: apiBaseUrl, apiKey, model: apiModel, timeoutMs });
            writeJson(res, 200, result);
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
              writeJson(res, 200, { ok: true, presets: presetSummaries(), roles: roleSummaries(), undoAvailable: lastUndo !== null });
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
      {
        kind: 'exact',
        path: `${BRIDGE_PREFIX}/catalog`,
        handler: async (req, res) => {
          if (!guard(req, res)) return;
          writeJson(res, 200, { ok: true, product: 'StoryWeaver · AI 导演', version: '0.4.0-beta', categories: CATALOG });
        },
      },
      {
        kind: 'exact',
        path: `${BRIDGE_PREFIX}/modconfig`,
        handler: async (req, res) => {
          if (!guard(req, res)) return;
          const body = await readJsonBody(req);
          try {
            const value = currentValue();
            if (body && body.patch && typeof body.patch === 'object' && !Array.isArray(body.patch) && Object.keys(body.patch).length) {
              const data = await modJson(value, 'POST', '/config', { patch: body.patch });
              writeJson(res, 200, { ok: true, config: data && data.config ? data.config : {} });
            } else {
              const data = await modJson(value, 'GET', '/config');
              writeJson(res, 200, { ok: true, config: data && data.config ? data.config : {} });
            }
          } catch (error) {
            writeJson(res, 200, { ok: false, error: error && error.message ? error.message : String(error) });
          }
        },
      },
      {
        kind: 'exact',
        path: `${BRIDGE_PREFIX}/diagnose`,
        handler: async (req, res) => {
          if (!guard(req, res)) return;
          const value = currentValue();
          const runDir = resolveRunDir(value);
          let mod = { ok: false, error: '' };
          try {
            const st = await modGetState(value);
            mod = {
              ok: true,
              world: st.world,
              difficulty: st.difficulty,
              dayTime: st.dayTime,
              playerCount: st.playerCount,
              latestSeq: st.latestSeq,
              narration: st.narration,
              language: st.language,
              channels: st.channels,
              players: Array.isArray(st.players) ? st.players.map((p) => (p && typeof p === 'object' ? p.name : p)) : [],
            };
          } catch (error) {
            mod = { ok: false, error: error && error.message ? error.message : String(error) };
          }
          let wakerState = {};
          try {
            const ws = loadWakerState(defaultStateFile());
            wakerState = { lastSeq: ws.lastSeq, world: ws.world, lastWakeMs: ws.lastWakeMs || 0, sessionId: ws.sessionId || null };
          } catch { wakerState = {}; }
          const world = mod.world || wakerState.world || '';
          let codex = null;
          let memorySaved = false;
          let learnEntries = null;
          let metrics = null;
          try { metrics = getMetrics(); } catch { metrics = null; }
          if (world) {
            try {
              const c = loadCodex(runDir, world);
              if (c && c.built) {
                const entries = c.worldbook && Array.isArray(c.worldbook.entries) ? c.worldbook.entries.length : 0;
                const sb = c.storybook || {};
                const volumes = ['mainline', 'sideline', 'tutorial'].reduce((n, k) => n + (Array.isArray(sb[k]) ? sb[k].length : 0), 0);
                codex = { entries, volumes };
              }
            } catch { codex = null; }
            try { memorySaved = fs.existsSync(memoryFileFor(runDir, world)); } catch { memorySaved = false; }
            try {
              const store = loadLearningStore(learningFileFor(runDir, world));
              learnEntries = Array.isArray(store.entries) ? store.entries.filter((e) => e.status === 'active').length : 0;
            } catch { learnEntries = null; }
          }
          const checks = [
            { name: '游戏连接', ok: mod.ok === true, detail: mod.ok ? `${mod.world} · ${mod.playerCount} 人在线` : (mod.error || '连不上') },
            { name: '运行目录', ok: fs.existsSync(path.join(runDir, 'config', 'storyweaver-common.toml')), detail: runDir || '未设置' },
            { name: '角色与口吻', ok: true, detail: (findRole(value.styleRole) || findRole(DEFAULT_ROLE)).name },
            {
              name: 'AI 思考来源',
              ok: value.modelSource !== 'api' || (apiKeyConfigured(value) && String(value.apiBaseUrl || '').trim() !== ''),
              detail: value.modelSource === 'api'
                ? (apiKeyConfigured(value) ? `API 模式 · ${value.apiModel}` : 'API 模式 · 还没有填写 API Key')
                : 'DeepSeek Harness 会话模式',
            },
            { name: '唤醒与播报', ok: value.wakerEnabled === true, detail: value.wakerEnabled ? '已开启' : '已关闭' },
            { name: '世界书', ok: codex !== null, detail: codex ? `${codex.entries} 条设定 / ${codex.volumes} 卷剧情` : '尚未建立（首次通读后自动生成）' },
            { name: '记忆与经验', ok: true, detail: `记忆神殿${memorySaved ? '已保存' : '尚未写入'} · 经验库 ${learnEntries == null ? '未读' : learnEntries + ' 条活跃'}` },
          ];
          writeJson(res, 200, {
            ok: true,
            product: 'StoryWeaver · AI 导演',
            version: '0.4.0-beta',
            summary: `${mod.ok ? '游戏连接正常' : '连不上游戏'} · 世界书${codex ? '已建立' : '未建立'} · 唤醒${value.wakerEnabled ? '开启' : '关闭'}`,
            checks,
            mod,
            waker: wakerState,
            codex,
            metrics,
            tools: ALL_TOOLS.length,
            paths: { runDir, stateFile: defaultStateFile() },
          });
        },
      },
      {
        kind: 'exact',
        path: `${BRIDGE_PREFIX}/manage`,
        handler: async (req, res) => {
          if (!guard(req, res)) return;
          const body = await readJsonBody(req);
          const action = body && typeof body.action === 'string' ? body.action : 'status';
          try {
            const value0 = currentValue();
            const runDir = resolveRunDir(value0);
            const mutateSettings = async (pairs) => {
              const d = findDescriptor();
              const ops = pairs.map(([k, v]) => ({ op: 'set', path: [k], value: VALIDATORS[k](v) }));
              await sctx.settings.mutate(NS, ops, d ? d.revision : undefined);
            };
            if (action === 'pause') {
              const on = !(body && body.on === false);
              await mutateSettings([['wakerEnabled', !on]]);
            } else if (action === 'stopWriting') {
              const on = !(body && body.on === false);
              await mutateSettings([['writeAiChapters', !on], ['appendAuthorMain', !on], ['appendAuthorSide', !on]]);
            } else if (action === 'mute') {
              const on = !(body && body.on === false);
              await modJson(value0, 'POST', '/config', { patch: { 'settings.narration': !on } });
            }
            const value = currentValue();
            let st = null;
            try { st = await modGetState(value); } catch { st = null; }
            let world = st && st.world ? String(st.world) : '';
            if (!world) {
              try {
                const ws = loadWakerState(defaultStateFile());
                if (ws && ws.world) world = String(ws.world);
              } catch { /* ignore */ }
            }
            const cfg = await modJson(value, 'GET', '/config').then((r) => (r && r.config) || null).catch(() => null);
            const role = findRole(value.styleRole) || findRole(DEFAULT_ROLE);
            const mkFile = world ? memoryFileFor(runDir, world) : '';
            const cxFile = world ? codexFileFor(runDir, world) : '';
            const cxBackup = cxFile ? path.join(path.dirname(cxFile), 'codex.backup.json') : '';
            const lFile = world ? learningFileFor(runDir, world) : '';
            const storyFile = world ? path.join(runDir, 'saves', world, 'storyweaver', 'story.json') : '';
            let cx = null;
            if (world) { try { cx = loadCodex(runDir, world); } catch { cx = null; } }
            let store = null;
            if (world) { try { store = loadMemory(mkFile); } catch { store = null; } }
            const memoryView = () => {
              if (!store) return null;
              return {
                stats: memoryStats(store),
                shortTerm: store.shortTerm.entries.slice(-12),
                mediumTerm: store.mediumTerm.entries.slice(-20),
                longTerm: store.longTerm.entries,
                legacy: store.legacy,
              };
            };
            const statusView = () => ({
              world,
              modOk: !!(st && st),
              playerCount: st && typeof st.playerCount === 'number' ? st.playerCount : 0,
              players: st && Array.isArray(st.players) ? st.players : [],
              roleId: role.id,
              roleName: role.name,
              paused: value.wakerEnabled === false,
              muted: cfg ? cfg['settings.narration'] === false : null,
              writingStopped: value.writeAiChapters === false,
              writing: {
                writeAiChapters: value.writeAiChapters !== false,
                appendAuthorMain: value.appendAuthorMain !== false,
                appendAuthorSide: value.appendAuthorSide !== false,
                appendRewardsEnabled: value.appendRewardsEnabled !== false,
              },
              codex: cx ? codexSummary(cx) : null,
              memory: store ? memoryStats(store) : null,
              legacy: {
                learnings: !!lFile && fs.existsSync(lFile),
                story: !!storyFile && fs.existsSync(storyFile),
                codexBackup: !!cxBackup && fs.existsSync(cxBackup),
                migratedLearnings: store && store.legacy ? store.legacy.learningsIds.length : 0,
                migratedStory: store && store.legacy ? store.legacy.storyHashes.length : 0,
              },
              files: { codex: cxFile, memory: mkFile, backup: cxBackup },
            });
            const requireWorld = () => { if (!world || !cx) throw new Error('world codex unavailable (no world loaded yet)'); };
            if (action === 'status' || action === 'pause' || action === 'stopWriting' || action === 'mute') {
              writeJson(res, 200, Object.assign({ ok: true }, statusView()));
              return;
            }
            if (action === 'codex' || action === 'codex_edit' || action === 'codex_volume_edit' || action === 'codex_delete' || action === 'codex_clear' || action === 'codex_rebuild' || action === 'codex_restore') requireWorld();
            if (action === 'codex') {
              writeJson(res, 200, Object.assign({ ok: true, entries: cx.worldbook.entries, storybook: cx.storybook, source: cx.source, notes: cx.notes, summary: codexSummary(cx) }, statusView()));
              return;
            }
            if (action === 'codex_edit') {
              const id = body && body.id ? String(body.id) : '';
              const patch = body && body.patch && typeof body.patch === 'object' ? body.patch : {};
              const cur = cx.worldbook.entries.find((e) => e.id === id);
              if (!cur) throw new Error('codex entry not found: ' + id);
              const merged = Object.assign({}, cur);
              for (const k of ['name', 'type', 'keys', 'text', 'priority', 'enabled', 'constant']) {
                if (patch[k] !== undefined) merged[k] = patch[k];
              }
              const r = mergeCodex(runDir, world, { worldbook: { entries: [merged] } });
              cx = r.codex;
              writeJson(res, 200, Object.assign({ ok: true, entry: merged, summary: codexSummary(cx) }, statusView()));
              return;
            }
            if (action === 'codex_volume_edit') {
              const code = body && body.code ? String(body.code).toUpperCase() : '';
              const patch = body && body.patch && typeof body.patch === 'object' ? body.patch : {};
              const sb = cx.storybook || { mainline: [], sideline: [], tutorial: [] };
              let found = false;
              for (const k of ['mainline', 'sideline', 'tutorial']) {
                for (const v of (sb[k] || [])) {
                  if (String(v.code || '').toUpperCase() !== code) continue;
                  if (patch.title !== undefined) v.title = String(patch.title);
                  if (patch.summary !== undefined) v.summary = String(patch.summary);
                  found = true;
                }
              }
              if (!found) throw new Error('storybook volume not found: ' + code);
              const next = Object.assign({}, cx, { updatedAtMs: Date.now(), storybook: sb });
              saveCodex(runDir, world, next);
              cx = next;
              writeJson(res, 200, Object.assign({ ok: true, summary: codexSummary(cx) }, statusView()));
              return;
            }
            if (action === 'codex_delete') {
              const id = body && body.id ? String(body.id) : '';
              const entries = cx.worldbook.entries || [];
              if (!entries.some((e) => e.id === id)) throw new Error('codex entry not found: ' + id);
              const next = Object.assign({}, cx, { updatedAtMs: Date.now(), worldbook: Object.assign({}, cx.worldbook, { entries: entries.filter((e) => e.id !== id) }) });
              next.built = next.worldbook.entries.length > 0 || Object.values(next.storybook || {}).some((arr) => Array.isArray(arr) && arr.length > 0);
              saveCodex(runDir, world, next);
              cx = next;
              writeJson(res, 200, Object.assign({ ok: true, deleted: id, summary: codexSummary(cx) }, statusView()));
              return;
            }
            if (action === 'codex_clear') {
              const what = body && body.what === 'worldbook' ? 'worldbook' : body && body.what === 'storybook' ? 'storybook' : 'all';
              if (cxFile && fs.existsSync(cxFile)) fs.copyFileSync(cxFile, cxBackup);
              const next = Object.assign({}, cx, { updatedAtMs: Date.now() });
              if (what !== 'storybook') next.worldbook = Object.assign({}, cx.worldbook, { entries: [] });
              if (what !== 'worldbook') next.storybook = { mainline: [], sideline: [], tutorial: [] };
              next.built = Object.values(next.storybook || {}).some((arr) => Array.isArray(arr) && arr.length > 0) || next.worldbook.entries.length > 0;
              next.notes = '已清空并备份（codex.backup.json 可恢复）';
              saveCodex(runDir, world, next);
              cx = next;
              writeJson(res, 200, Object.assign({ ok: true, cleared: what, backedUp: true, summary: codexSummary(cx) }, statusView()));
              return;
            }
            if (action === 'codex_rebuild') {
              if (cxFile && fs.existsSync(cxFile)) fs.copyFileSync(cxFile, cxBackup);
              const next = emptyCodex(world);
              next.notes = '重建通读待开始：下次唤醒将按 readNextOffset=0 重新通读任务书';
              saveCodex(runDir, world, next);
              cx = next;
              try {
                const sf = defaultStateFile();
                const ws = loadWakerState(sf);
                if (ws.autoFirstReadKey === 'world:' + world) { ws.autoFirstReadKey = ''; saveWakerState(sf, ws); }
              } catch { /* state may not exist yet */ }
              writeJson(res, 200, Object.assign({ ok: true, backedUp: true, summary: codexSummary(cx) }, statusView()));
              return;
            }
            if (action === 'codex_restore') {
              if (!cxBackup || !fs.existsSync(cxBackup)) throw new Error('no codex backup found: ' + cxBackup);
              fs.copyFileSync(cxBackup, cxFile);
              cx = loadCodex(runDir, world);
              writeJson(res, 200, Object.assign({ ok: true, restored: true, summary: codexSummary(cx) }, statusView()));
              return;
            }
            if (action === 'memory' || action === 'memory_op' || action === 'migrate') {
              if (!world) throw new Error('world unavailable (no world loaded yet)');
              if (!store) store = emptyMemory(world);
              if (action === 'memory') {
                writeJson(res, 200, Object.assign({ ok: true }, statusView(), { memory: memoryView() }));
                return;
              }
              let report = null;
              if (action === 'migrate') {
                report = runMemoryAction(mkFile, { action: 'migrate' }, { world });
                try {
                  if (fs.existsSync(cxFile)) {
                    const n = loadCodex(runDir, world);
                    saveCodex(runDir, world, n);
                  }
                } catch { /* ignore codex normalize */ }
              } else {
                const op = body && body.op ? String(body.op) : '';
                if (!op) throw new Error('memory_op needs op');
                report = runMemoryAction(mkFile, Object.assign({}, body.args || {}, { action: op }), { world });
              }
              store = loadMemory(mkFile);
              writeJson(res, 200, Object.assign({ ok: true }, statusView(), { report, memory: memoryView() }));
              return;
            }
            if (action === 'codex_skip') {
              if (!world) throw new Error('world unavailable (no world loaded yet)');
              const next = emptyCodex(world);
              next.built = true; next.builtAtMs = Date.now();
              next.notes = '已跳过首次通读（可随时在管理面板「重建通读」）';
              saveCodex(runDir, world, next);
              cx = next;
              writeJson(res, 200, Object.assign({ ok: true, skipped: true, summary: codexSummary(cx) }, statusView()));
              return;
            }
            throw new Error('unknown manage action: ' + action);
          } catch (e) {
            writeJson(res, 400, { ok: false, error: e && e.message ? e.message : String(e) });
          }
        },
      },
      {
        kind: 'exact',
        path: `${BRIDGE_PREFIX}/setup`,
        handler: async (req, res) => {
          if (!guard(req, res)) return;
          const body = await readJsonBody(req);
          const action = body && typeof body.action === 'string' ? body.action : 'scan';
          const value0 = currentValue();
          const runDir = resolveRunDir(value0);
          const pluginDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
          const localWorld = async () => {
            try { const st = await modGetState(value0); if (st && st.world) return st.world; } catch { /* offline */ }
            try { return loadWakerState(defaultStateFile()).world || ''; } catch { return ''; }
          };
          try {
            if (action === 'scan') {
              writeJson(res, 200, { ok: true, pluginDir, runDir, instances: r44.scanInstances(), jar: r44.findModJar(), product: 'StoryWeaver · AI 导演', version: '0.4.0-beta' });
              return;
            }
            if (action === 'install') {
              const target = String(body.runDir || runDir || '').trim();
              if (!target) throw new Error('请选择一个整合包实例（或先填好运行目录）');
              const jar = body.jarPath ? String(body.jarPath) : r44.findModJar();
              const result = r44.installToInstance(target, jar);
              sctx.settings.mutate(NS, [{ op: 'set', path: ['runDir'], value: result.runDir }], findDescriptor() ? findDescriptor().revision : undefined);
              let baseline = null;
              if (body.baseline) {
                try { baseline = r44.createBaseline(result.runDir, await localWorld()); } catch (e) { baseline = { ok: false, error: r44.humanizeError(e) }; }
              }
              writeJson(res, 200, { ok: true, installed: result, baseline });
              return;
            }
            if (action === 'baseline') {
              const rd = body.runDir ? String(body.runDir) : runDir;
              writeJson(res, 200, r44.createBaseline(rd, await localWorld()));
              return;
            }
            if (action === 'cleanup') {
              const rd = body.runDir ? String(body.runDir) : runDir;
              const result = await r44.cleanupToBaseline(rd, await localWorld(), async (p) => modJson(value0, 'POST', p, {}));
              writeJson(res, 200, result);
              return;
            }
            if (action === 'diagnose') {
              const st = await modGetState(value0).catch((e) => ({ error: r44.humanizeError(e) }));
              let cx = null; let mem = null;
              const world = st && st.world ? st.world : await localWorld();
              if (world) {
                try { cx = loadCodex(runDir, world); cx = cx ? codexSummary(cx) : null; } catch { cx = null; }
                try { mem = fs.existsSync(memoryFileFor(runDir, world)) ? memoryStats(loadMemory(memoryFileFor(runDir, world))) : null; } catch { mem = null; }
              }
              const val = value0;
              const info = {
                product: 'StoryWeaver · AI 导演', version: '0.4.0-beta', pluginDir, runDir,
                modOk: !!(st && !st.error), modError: st && st.error ? st.error : '', world, players: st ? st.playerCount : 0,
                role: (findRole(val.styleRole) || findRole(DEFAULT_ROLE)).name,
                paused: val.wakerEnabled === false, muted: false, writingStopped: val.writeAiChapters === false,
                codex: cx, memory: mem,
                settings: { styleRole: val.styleRole, wakerEnabled: val.wakerEnabled, writeAiChapters: val.writeAiChapters, appendAuthorMain: val.appendAuthorMain, appendAuthorSide: val.appendAuthorSide, mapViewEnabled: val.mapViewEnabled, loreStrictness: val.loreStrictness, dialogueMinIntervalSeconds: val.dialogueMinIntervalSeconds, newTaskCooldownSeconds: val.newTaskCooldownSeconds },
                checks: [], exportDir: body.exportDir ? String(body.exportDir) : '',
              };
              writeJson(res, 200, r44.exportDiagnostics(info));
              return;
            }
            if (action === 'status') {
              writeJson(res, 200, { ok: true, pluginDir, runDir, world: await localWorld(), jar: r44.findModJar(), instances: r44.scanInstances().length });
              return;
            }
            throw new Error('unknown setup action: ' + action);
          } catch (e) {
            writeJson(res, 200, { ok: false, error: r44.humanizeError(e, normalizeModUrl(value0.modUrl)) });
          }
        },
      },
    ];

    const resolveCurrentWorld = async (mctx) => {
      try {
        const st = await modGetState({ modUrl: mctx.modUrl, token: mctx.token });
        if (st && typeof st.world === 'string' && st.world) return st.world;
      } catch { /* fall through to the waker state */ }
      try {
        const ws = loadWakerState(defaultStateFile());
        if (ws && typeof ws.world === 'string' && ws.world) return ws.world;
      } catch { /* ignore */ }
      throw new Error('world unknown: start the game (or wait for a waker wake) before using storyweaver_learn');
    };
    // R41 spoiler gate context: codex + unlocked quest codes for the current world/player.
    const loadGateContext = async (mctx, value) => {
      const roleId = currentValue().styleRole || DEFAULT_ROLE;
      let codex = null;
      let unlocked = null;
      let chapters = null;
      try {
        const world = await resolveCurrentWorld(mctx);
        const runDir = resolveRunDir(currentValue());
        try { const c = loadCodex(runDir, world); if (c && c.built) codex = c; } catch { codex = null; }
        try {
          const st = await modGetState(value);
          const p = st && Array.isArray(st.players) && st.players[0] ? st.players[0] : null;
          const player = typeof p === 'string' ? p : (p && (p.name || p.player || p.username)) || null;
          const qs = player ? ('?player=' + encodeURIComponent(player)) : '';
          const prog = await modJson(value, 'GET', '/ftb/progress' + qs);
          unlocked = computeUnlockedSet(prog);
        } catch { unlocked = null; }
        try {
          const ch = await modJson(value, 'GET', '/ftb/chapters');
          if (ch && Array.isArray(ch.chapters)) chapters = ch.chapters;
        } catch { chapters = null; }
      } catch { codex = null; unlocked = null; }
      return { roleId, codex, unlocked, chapters };
    };
    const PLUGIN_TOOLS = [
      {
        name: 'codex_write',
        description: 'R37 世界书 + 剧情书（codex，saves/<world>/storyweaver/codex.json）。先 storyweaver_ftb_book 通读全任务书，再写入：storybook = { mainline:[], sideline:[], tutorial:[] }，每卷 { code(章节 16-hex), title, summary, keyNodes:[任务 16-hex], order }；worldbook = { entries:[ { id?, name, type(character|place|faction|item|concept|rule|history|term), keys[], text(只从原文提取), sources:["chapter:<16hex>"|"quest:<16hex>"|"mod:<modid>"], spoiler:{requires:[任务 16-hex]}, constant:false, priority:0-100, enabled:true } ] }；可增量 upsert（同 code/同 id 或同 type+name 覆盖）；replace=true 从空白重建。正文与来源必须来自原文，不得编造；未解锁的剧透内容放进 spoiler.requires。',
        parameters: {
          type: 'object',
          properties: {
            replace: { type: 'boolean', description: 'true = 清空后重建（全量重写时用），默认 false 增量合并。' },
            storybook: {
              type: 'object',
              properties: {
                mainline: { type: 'array', items: { type: 'object' } },
                sideline: { type: 'array', items: { type: 'object' } },
                tutorial: { type: 'array', items: { type: 'object' } },
              },
            },
            worldbook: {
              type: 'object',
              properties: { entries: { type: 'array', items: { type: 'object' } } },
            },
            notes: { type: 'string', maxLength: 4000, description: '整理说明 / 未决疑点（可选）' },
            readNextOffset: { type: 'integer', minimum: 0, description: '通读进度：最近读到的 nextOffset（尚未 done=true 时填写；读到 done=true 时传 0）' },
          },
        },
        run: async ({ mctx, value, args }) => {
          const world = await resolveCurrentWorld(mctx);
          const runDir = resolveRunDir(currentValue());
          let knownChapters = null;
          try {
            const data = await modJson({ modUrl: mctx.modUrl, token: mctx.token }, 'GET', '/ftb/chapters');
            knownChapters = new Set((data.chapters || []).map((c) => String(c.code || '').toUpperCase()));
          } catch {
            knownChapters = null;
          }
          const r = mergeCodex(runDir, world, args || {}, { knownChapters });
          return JSON.stringify({ ok: true, world, file: r.file, ...r.report, ...codexSummary(r.codex) });
        },
      },
      {
        name: 'codex_query',
        description: 'R37 查询世界书/剧情书：按关键词或 keys 匹配已启用的世界书条目，只返回已解锁（或常驻）的条目——带 spoiler.requires 的条目仅在所需任务 code 已解锁/完成时返回（解锁状态来自 storyweaver_ftb_get_progress）；同时返回剧情书卷列表。先通读建立 codex 后再用。',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: '关键词/问题（空格分隔），如 "拉普拉斯 锚点"' },
            keys: { type: 'array', items: { type: 'string' }, description: '额外关键词' },
            limit: { type: 'integer', minimum: 1, maximum: 40, description: '最多返回条目数（默认 8）' },
            includeLocked: { type: 'boolean', description: '管理员/规划用途：连未解锁条目一起返回（默认 false）' },
          },
        },
        run: async ({ mctx, value, args }) => {
          const a = args && typeof args === 'object' ? args : {};
          const world = await resolveCurrentWorld(mctx);
          const runDir = resolveRunDir(currentValue());
          let unlocked = null;
          try {
            const prog = await modJson({ modUrl: mctx.modUrl, token: mctx.token }, 'GET', '/ftb/progress');
            unlocked = computeUnlockedSet(prog);
          } catch {
            unlocked = null;
          }
          const res = queryCodex(runDir, world, { query: a.query, keys: a.keys, limit: a.limit, includeLocked: a.includeLocked === true, unlocked });
          return JSON.stringify(res);
        },
      },
      {
        name: 'recall',
        description: 'R39 世界书式检索：按关键词从作者世界书/剧情书（仅已解锁条目，带来源/归属/剧透标签）+ AI 记忆（仅 active 长期、关键词命中的中期/近期短期）取回带标签文本，按字符预算裁剪。每次唤醒已自动注入【检索注入（R39）】；需要更多再调用本工具。',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: '关键词或问题（中文可用，按关键词+二字词匹配）' },
            limit: { type: 'integer', description: '每区最多条数 1-30（默认 8）' },
            budget: { type: 'integer', description: '总字符预算 300-8000（默认 4000）' },
            includeWorldbook: { type: 'boolean', description: '是否检索作者世界书/剧情书（默认 true）' },
            includeMemory: { type: 'boolean', description: '是否检索 AI 记忆（默认 true）' },
          },
        },
        run: async ({ mctx, value, args }) => {
          const a = args && typeof args === 'object' ? args : {};
          const world = await resolveCurrentWorld(mctx);
          const runDir = resolveRunDir(currentValue());
          let cx = null;
          try { const c = loadCodex(runDir, world); if (c && c.built) cx = c; } catch { cx = null; }
          const memFile = memoryFileFor(runDir, world);
          let store;
          try { store = fs.existsSync(memFile) ? loadMemory(memFile) : emptyMemory(world); } catch { store = emptyMemory(world); }
          let player = null;
          try {
            const st = await modGetState(value);
            if (st && Array.isArray(st.players) && st.players[0]) {
              const p = st.players[0];
              player = typeof p === 'string' ? p : (p && (p.name || p.player || p.username)) || null;
            }
          } catch { player = null; }
          let unlocked = null;
          if (player) {
            try {
              const prog = await modJson(value, 'GET', '/ftb/progress?player=' + encodeURIComponent(player));
              unlocked = computeUnlockedSet(prog);
            } catch { unlocked = null; }
          }
          const res = recall({ codex: cx, memory: store, query: a.query || '', unlocked, world, limit: a.limit, budget: a.budget, includeMemory: a.includeMemory, includeWorldbook: a.includeWorldbook });
          safeBump('recallCalls', 1);
          return JSON.stringify({ ...res, file: { memory: memFile } });
        },
      },
      {
        name: 'memory',
        description: 'R38 记忆神殿（AI 可写记忆，saves/<world>/storyweaver/memory.json；作者世界书/剧情书在 codex.json 中只读，二者互不覆盖）。action: stats | add_short(text,type?,source?) | list_short | add_medium(kind,title,summary,refs?,importance?) | list_medium | consolidate(title,summary,kind?,refs?) 把短期缓冲整理成中期摘要 | add_long(kind,name?,text,keys?,sources?,related?,confidence?,importance?,status?) | list_long(kind?,status?,query?) | update(id, ...) | set_status(id,status) | remove(id) | clear(layer short|medium|long|all) | rollback(steps) | compact | migrate(导入旧 learnings.json 与 story.json 摘要，幂等)。短期层 = 本轮事件自动缓冲（waker 每轮追加）；中期层 = 章节/剧情摘要时间线；长期层 = 实体卡/关系/事实/偏好/踩坑/套路（kind: character|place|faction|item|concept|rule|history|term|relation|fact|player_preference|pitfall|pattern）。低置信(<0.6)默认进入 pending；仅 active 参与注入；每条带来源与时间。',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['stats', 'add_short', 'list_short', 'add_medium', 'list_medium', 'consolidate', 'add_long', 'list_long', 'update', 'set_status', 'remove', 'clear', 'rollback', 'compact', 'migrate'] },
            id: { type: 'string', description: '长期记忆条目 id（g1…）' },
            kind: { type: 'string', description: '中期 kind: chapter|day|arc|summary|scene|other；长期 kind: character|place|faction|item|concept|rule|history|term|relation|fact|player_preference|pitfall|pattern' },
            name: { type: 'string', maxLength: 80, description: '长期实体卡名称（可选）' },
            text: { type: 'string', description: '短期/长期正文（2–1000 字符，长期必填）' },
            title: { type: 'string', maxLength: 120, description: '中期条目标题' },
            summary: { type: 'string', maxLength: 2000, description: '中期条目摘要 / consolidate 的整理摘要' },
            type: { type: 'string', maxLength: 32, description: '短期条目类型（默认 note，对话用 dialogue）' },
            source: { type: 'string', maxLength: 120, description: '来源标签（可选）' },
            keys: { type: 'array', items: { type: 'string' }, description: '长期关键词/触发词（最多 10 个）' },
            tags: { type: 'array', items: { type: 'string' }, description: 'keys 的别名' },
            sources: { type: 'array', items: { type: 'string' }, description: '长期来源（章节/任务/事件 id）' },
            related: { type: 'array', items: { type: 'string' }, description: '相关实体 id/name（最多 10 个）' },
            refs: { type: 'array', items: { type: 'string' }, description: '中期引用的章节/任务 code' },
            confidence: { type: 'number', description: '长期置信度 0..1（<0.6 默认 pending）' },
            importance: { type: 'number', description: '重要度 0..1' },
            status: { type: 'string', enum: ['active', 'pending', 'disabled', 'archived'] },
            layer: { type: 'string', enum: ['short', 'medium', 'long', 'all'], description: 'clear 的层' },
            steps: { type: 'integer', description: 'rollback 回滚步数（默认 1）' },
            limit: { type: 'integer', description: 'list 返回条数上限（1–50）' },
            query: { type: 'string', description: 'list_long 的检索词' },
          },
        },
        run: async ({ mctx, value, args }) => {
          const a = args && typeof args === 'object' ? args : {};
          const action = a.action || 'stats';
          const world = await resolveCurrentWorld(mctx);
          const file = memoryFileFor(resolveRunDir(currentValue()), world);
          const result = runMemoryAction(file, a, { world });
          if (action !== 'stats' && !action.startsWith('list_')) safeBump('memoryWrites', 1);
          return JSON.stringify({ ...result, world, file });
        },
      },
      {
        name: 'learn',
        description: 'R29 经验库（世界级学习记忆，saves/<world>/storyweaver/learnings.json）。action: add（需 kind+text；可选 tags/evidence/confidence/status）把玩家偏好/世界事实/踩坑/有效套路沉淀为经验；list 查看（可按 status/kind 过滤）；update 修改；set_status 改状态（active/pending/disabled）；remove 删除；clear 清空（进归档）；rollback 回滚最近一次变更；compact 压缩归档。低置信或高影响条目会自动进入 pending 待审，不会注入提示词；仅 active 条目会按相关性注入每轮唤醒提示。kind: player_preference | world_fact | pitfall | pattern。',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['add', 'list', 'update', 'set_status', 'remove', 'clear', 'rollback', 'compact', 'inject_preview'] },
            id: { type: 'string', description: 'entry id like l1' },
            kind: { type: 'string', enum: ['player_preference', 'world_fact', 'pitfall', 'pattern'] },
            text: { type: 'string', description: '经验正文（2–500 字符，一句话教训/事实/偏好）' },
            tags: { type: 'array', items: { type: 'string' } },
            evidence: { type: 'string', description: '证据（<=300 字符）：事件/错误/玩家原话' },
            confidence: { type: 'number', description: '置信度 0..1；世界事实/玩家偏好需 >=0.8 才自动生效，踩坑/套路 >=0.6' },
            status: { type: 'string', enum: ['active', 'pending', 'disabled'] },
            limit: { type: 'integer', description: 'list/inject_preview 返回条数上限' },
            context: { type: 'string', description: 'inject_preview 用的上下文文本' },
            steps: { type: 'integer', description: 'rollback 回滚步数，默认 1' },
          },
        },
        run: async ({ mctx, value, args }) => {
          const a = args && typeof args === 'object' ? args : {};
          const world = await resolveCurrentWorld(mctx);
          const file = learningFileFor(resolveRunDir(currentValue()), world);
          const result = runLearningAction(file, a, { maxEntries: Number(value.learningMaxEntries) || DEFAULTS.learningMaxEntries });
          const action = a.action || 'add';
          if (action === 'add') safeBump('learningAdded', 1);
          else if (action === 'update') safeBump('learningUpdated', 1);
          else if (action === 'set_status') safeBump(a.status === 'active' ? 'learningApproved' : 'learningStatusChanged', 1);
          else if (action === 'rollback') safeBump('learningRolledBack', 1);
          return JSON.stringify({ ...result, world });
        },
      },
      {
        name: 'metrics',
        description: 'R29 指标：读取或重置插件侧学习/唤醒/写章质量指标（$DSH_HOME/storyweaver/metrics.json）。action: get（默认）返回 counters（wakeSucceeded/wakeFailed/wakeDeferred/writeAttempts/writeSuccess/writeFirstTrySuccess/writeGateRejected/writeGateExhausted/writeModError/learningAdded/learningInjected 等）与 errorCategories；reset 清空。',
        parameters: {
          type: 'object',
          properties: { action: { type: 'string', enum: ['get', 'reset'] } },
        },
        run: async ({ args }) => {
          const action = (args && args.action) || 'get';
          if (action === 'reset') return JSON.stringify({ ok: true, ...resetMetrics(metricsFile) });
          if (action !== 'get') throw new Error('action must be get or reset');
          const data = getMetrics(metricsFile);
          return JSON.stringify({ ok: true, file: metricsFile, ...data });
        },
      },
    ];
    const ALL_TOOLS = [...MOD_TOOLS, ...SNAPSHOT_TOOLS, ...PLUGIN_TOOLS];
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
        let pendingNarration = null;
        let a = args && typeof args === 'object' ? args : {};
        if ((def.name === 'say' || def.name === 'title') && !value.keepSpecialTags) {
          a = sanitizeNarrationArgs(def.name, a);
        }
        if ((def.name === 'ftb_book' || def.name === 'ftb_list_chapters' || def.name === 'ftb_list_quests') && value.mapViewEnabled === false) {
          safeBump('mapViewBlocked', 1, 'settings');
          throw new Error('map view disabled: quest map viewing is turned off by settings (mapViewEnabled=false); rely on storyweaver_codex_query and storyweaver_memory, or ask the player');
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
          // R41: style gate (role card limits + cliches + repetition) and per-wake narration budget.
          const roleId = value.styleRole || DEFAULT_ROLE;
          const role = findRole(roleId) || findRole(DEFAULT_ROLE);
          const text = def.name === 'say'
            ? String(a.message || '')
            : [a.title, a.subtitle].filter((x) => typeof x === 'string' && x.trim()).join(' ');
          const wakeMs = (() => {
            try { return loadWakerState(defaultStateFile()).lastWakeMs || 0; } catch { return 0; }
          })();
          if (styleState.wakeMs !== wakeMs || styleState.roleId !== roleId) styleState = { wakeMs, roleId, say: 0, title: 0 };
          const perWake = def.name === 'say' ? Number(role.style.maxSayPerWake) : Number(role.style.maxTitlePerWake);
          const used = def.name === 'say' ? styleState.say : styleState.title;
          if (Number.isFinite(perWake) && perWake >= 0 && used >= perWake) {
            safeBump('styleGateRejected', 1, 'style');
            throw new Error(`style gate rejected ${def.name} (per-wake limit reached: ${used}/${perWake} for role ${role.name}); stay silent until the next wake`);
          }
          const styleVerdict = validateStyleText(text, { roleId, kind: def.name, recent: narrationRecent });
          if (!styleVerdict.ok) {
            safeBump('styleGateRejected', 1, 'style');
            const lines = styleVerdict.issues.map((it) => `- ${it.rule}: ${it.reason}`).join('\n');
            throw new Error(`style gate rejected ${def.name} (role ${role.name}); rewrite it and call storyweaver_${def.name} again:\n${lines}`);
          }
          let gateCtx = null;
          try { gateCtx = await loadGateContext(mctx, value); } catch { gateCtx = null; }
          if (gateCtx && gateCtx.codex && gateCtx.unlocked) {
            const sp = validateSpoilers(text, { codex: gateCtx.codex, unlocked: gateCtx.unlocked, roleId });
            if (!sp.ok) {
              safeBump('spoilerGateRejected', 1, 'spoiler');
              const lines = sp.issues.map((it) => `- ${it.rule}: ${it.reason}`).join('\n');
              throw new Error(`spoiler gate rejected ${def.name} (role ${role.name}); rewrite without unlocking-progress leaks:\n${lines}`);
            }
          }
          pendingNarration = { kind: def.name, text };
        }
        let quota = null;
        let gatePassedFirst = false;
        if (def.name === 'ftb_write_chapter') {
          safeBump('writeAttempts', 1);
          let modState = null;
          try {
            modState = await modGetState(value);
          } catch {
            modState = null;
          }
          if (modState && modState.rewardRules) {
            const gate = validateChapter(a, { ...modState.rewardRules, appendRewardsEnabled: value.appendRewardsEnabled !== false });
            const styleIssues = [];
            try {
              const roleId = value.styleRole || DEFAULT_ROLE;
              const styleVerdict = validateChapterStyle(a, { roleId });
              for (const it of styleVerdict.issues || []) styleIssues.push({ path: it.path || 'style', rule: it.rule || 'style', reason: it.reason || 'style violation' });
              const gateCtx = await loadGateContext(mctx, value);
              if (gateCtx && gateCtx.codex && gateCtx.unlocked) {
                const sp = validateSpoilers(chapterText(a), { codex: gateCtx.codex, unlocked: gateCtx.unlocked, roleId });
                for (const it of sp.issues || []) styleIssues.push({ path: 'spoilers', rule: 'spoiler', reason: it.reason });
              }
              // R42: writing scope switches (four-layer model) — only AI-owned chapters and author chapters per switches.
              const norm = (s) => String(s || '').toUpperCase();
              const appendTo = typeof a.appendTo === 'string' ? a.appendTo.trim() : '';
              if (!appendTo) {
                if (value.writeAiChapters === false) {
                  styleIssues.push({ path: 'scope', rule: 'writing scope', reason: 'AI-written side chapters are turned off (writeAiChapters=false); enable it in Writing scope settings or only append to author chapters' });
                }
              } else if (gateCtx && Array.isArray(gateCtx.chapters)) {
                const target = gateCtx.chapters.find((c) => c && (norm(c.filename) === norm(appendTo) || norm(c.code) === norm(appendTo)));
                if (target) {
                  const layer = String(target.layer || target.origin || '');
                  // Owner is origin (author chapters keep origin "author" even after AI nodes are appended).
                  const owner = target.origin ? String(target.origin) : (layer === 'ai_side' ? 'ai' : 'author');
                  if (owner === 'ai') {
                    if (value.writeAiChapters === false) {
                      styleIssues.push({ path: 'scope', rule: 'writing scope', reason: `AI-written chapters are turned off (writeAiChapters=false); cannot append to AI-owned chapter ${appendTo}` });
                    }
                  } else {
                    const code = norm(target.code);
                    const sb = gateCtx.codex && gateCtx.codex.storybook ? gateCtx.codex.storybook : null;
                    const hasVol = (arr) => Array.isArray(arr) && arr.some((v) => norm(v && v.code) === code);
                    const isMain = sb ? (hasVol(sb.mainline) || (!hasVol(sb.sideline) && !hasVol(sb.tutorial))) : true;
                    if (isMain && value.appendAuthorMain === false) {
                      styleIssues.push({ path: 'scope', rule: 'writing scope', reason: 'appending to author main-line chapters is turned off (appendAuthorMain=false)' });
                    } else if (!isMain && value.appendAuthorSide === false) {
                      styleIssues.push({ path: 'scope', rule: 'writing scope', reason: 'appending to author side-line chapters is turned off (appendAuthorSide=false)' });
                    }
                  }
                }
              }
              // R42: strict lore — task/reward item ids must belong to namespaces loaded in this modpack.
              if (value.loreStrictness === 'strict' && modState && Array.isArray(modState.mods)) {
                const loaded = new Set(modState.mods.map((m) => String((m && m.id) || '').toLowerCase()).filter(Boolean));
                loaded.add('minecraft');
                for (const q of Array.isArray(a.quests) ? a.quests : []) {
                  if (!q || typeof q !== 'object') continue;
                  const ids = [];
                  for (const t of Array.isArray(q.tasks) ? q.tasks : []) if (t && typeof t.item === 'string') ids.push(t.item);
                  for (const r of Array.isArray(q.rewards) ? q.rewards : []) {
                    if (r && typeof r.item === 'string') ids.push(r.item);
                    for (const it of Array.isArray(r && r.items) ? r.items : []) if (it && typeof it.item === 'string') ids.push(it.item);
                  }
                  for (const id of ids) {
                    const ns = String(id).includes(':') ? String(id).split(':')[0].toLowerCase() : 'minecraft';
                    if (!loaded.has(ns)) {
                      styleIssues.push({ path: 'lore', rule: 'lore strictness', reason: `strict lore: item "${id}" is not from a loaded modpack namespace (${ns})` });
                    }
                  }
                }
              }
            } catch (e) {
              log('style/spoiler gate failed: ' + (e && e.message ? e.message : e));
            }
            if (styleIssues.length) {
              const seen = new Set(gate.issues.map((it) => it.path));
              gate.issues = [...gate.issues, ...styleIssues.filter((it) => !seen.has(it.path))];
              gate.ok = false;
            }
            const wakeMs = (() => {
              try { return loadWakerState(defaultStateFile()).lastWakeMs || 0; } catch { return 0; }
            })();
            if (gateState.wakeMs !== wakeMs) gateState = { wakeMs, failures: 0 };
            if (!gate.ok) {
              gateState.failures++;
              safeBump('writeGateRejected', 1, categoryForIssues(gate.issues));
              const maxAttempts = 1 + Math.max(0, Number(value.qualityGateRetries ?? DEFAULTS.qualityGateRetries));
              const lines = gate.issues.slice(0, 20).map((it) => `- ${it.path || '(chapter)'}: ${it.reason}`).join('\n');
              if (gateState.failures >= maxAttempts) {
                safeBump('writeGateExhausted', 1);
                throw new Error(`quality gate rejected chapter (attempt ${gateState.failures}/${maxAttempts} - retry budget exhausted; stop retrying this wake and report):\n${lines}`);
              }
              throw new Error(`quality gate rejected chapter (attempt ${gateState.failures}/${maxAttempts}; fix the listed fields and call storyweaver_ftb_write_chapter again):\n${lines}`);
            }
            gatePassedFirst = gateState.failures === 0;
          }
          const baseName = (typeof a.appendTo === 'string' && a.appendTo.trim()) ? a.appendTo.trim() : a.filename;
          quota = await checkNewChapterQuota(mctx, value, baseName);
          // R27: automatic snapshot before every chapter write; abort if the snapshot fails.
          let snapName = null;
          let snapErr = null;
          for (let attempt = 1; attempt <= 5; attempt++) {
            const candidate = autoSnapshotName(baseName, attempt);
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
            safeBump('autoSnapshotFailed', 1, 'snapshot');
            throw new Error('auto snapshot before ftb_write_chapter failed, write aborted: ' + (snapErr && snapErr.message ? snapErr.message : snapErr));
          }
          a = { ...a, snapshot: snapName };
        }
        let result;
        try {
          result = def.name.startsWith('snapshot_') ? await def.call(mctx, a) : def.run ? await def.run({ mctx, value, args: a }) : await callModTool(mctx, def.name, a);
        } catch (error) {
          if (def.name === 'ftb_write_chapter') safeBump('writeModError', 1, 'mod_bridge');
          throw error;
        }
        if (quota && quota.isNew) {
          const now = Date.now();
          quota.times.push(now);
          saveNewTaskTimes(quota.file, quota.times.filter((t) => now - t < 3600000));
        }
        if (def.name === 'ftb_write_chapter') {
          safeBump('writeSuccess', 1);
          if (gatePassedFirst) safeBump('writeFirstTrySuccess', 1);
          gateState.failures = 0;
        }
        if (pendingNarration) {
          narrationRecent.unshift(pendingNarration.text);
          if (narrationRecent.length > 12) narrationRecent.length = 12;
          if (pendingNarration.kind === 'say') styleState.say += 1;
          else styleState.title += 1;
          pendingNarration = null;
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
    const toolMap = new Map(ALL_TOOLS.map((def) => {
      const t = makeTool(def);
      return [t.name, t];
    }));
    sctx.effect(() => {
      const disposers = [...toolMap.values()].map((tool) => sctx.tools.register(tool));
      return () => {
        for (const dispose of disposers) {
          try { dispose(); } catch { /* ignore */ }
        }
      };
    }, 'storyweaver: tools');

    // In-process waker: available once the desktop runtime exposes session control services.
    try {
      sctx.inject(['sessionController', 'agentDefaultModel'], (wctx) => {
        let groupRegistry;
        wctx.inject(['workspaceRegistry'], (wsctx) => {
          groupRegistry = wsctx.workspaceRegistry;
          wsctx.effect(() => {
            let stopped = false;
            (async () => {
              try {
                const dir = ensureDir(workspaceDirFor(resolveRunDir(currentValue())));
                const ws = await ensureWorkspace(wsctx.workspaceRegistry, dir, WORKSPACE_TITLE);
                if (stopped || !ws) return;
                const r = await attachProjectSessions(ws, dir, sessionsRoot(), (m) => log(m));
                log('workspace group "' + ws.title + '" (' + ws.id + ') ready at ' + dir + ': attached ' + r.attached + ', skipped ' + r.skipped + ' of ' + r.total);
              } catch (e) {
                log('workspace group setup failed: ' + (e && e.message ? e.message : e));
              }
            })();
            return () => { stopped = true; };
          }, 'storyweaver: workspace group');
        });
        const stateFile = defaultStateFile();
        const toolSchemas = [...toolMap.values()].map((t) => ({
          name: t.name,
          description: t.description || '',
          parameters: t.parameters || { type: 'object', properties: {} },
        }));
        const executeToolForApi = async (name, args) => {
          const tool = toolMap.get(name);
          if (!tool) throw new Error('unknown tool: ' + name);
          const out = await tool.execute(args);
          return typeof out === 'string' ? out : JSON.stringify(out ?? null);
        };
        const client = {
          async createSession({ cwd, agentPreset }) {
            let group;
            if (groupRegistry) {
              try {
                const dir = ensureDir(workspaceDirFor(resolveRunDir(currentValue())));
                group = await ensureWorkspace(groupRegistry, dir, WORKSPACE_TITLE);
              } catch (e) {
                log('workspace group resolve failed, falling back to cwd: ' + (e && e.message ? e.message : e));
              }
            }
            const value = group
              ? await wctx.sessionController.create({ workspaceId: group.id, agentPreset })
              : await wctx.sessionController.create({ cwd, agentPreset });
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
            resolveClient: (cfg) => {
              if (cfg.modelSource === 'api') {
                return createApiClient({
                  baseUrl: cfg.apiBaseUrl,
                  apiKey: cfg.apiKey,
                  model: cfg.apiModel,
                  timeoutMs: Math.max(1000, (Number(cfg.apiTimeoutSeconds) || 60) * 1000),
                  maxSteps: Number(cfg.apiMaxSteps) || 8,
                  tools: toolSchemas,
                  executeTool: executeToolForApi,
                  stateDir: path.dirname(stateFile),
                  log: (m) => log('api: ' + m),
                });
              }
              return client;
            },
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
                styleRole: v.styleRole,
                persona: v.persona,
                writeAiChapters: v.writeAiChapters,
                appendAuthorMain: v.appendAuthorMain,
                appendAuthorSide: v.appendAuthorSide,
                mapViewEnabled: v.mapViewEnabled,
                loreStrictness: v.loreStrictness,
                appendRewardsEnabled: v.appendRewardsEnabled,
                rewardRulePreset: v.rewardRulePreset,
                maxNewTasksPerWake: v.maxNewTasksPerWake,
                newTaskCooldownSeconds: v.newTaskCooldownSeconds,
                maxNewTasksPerHour: v.maxNewTasksPerHour,
                learningEnabled: v.learningEnabled,
                learningInjectLimit: v.learningInjectLimit,
                modelSource: v.modelSource,
                apiBaseUrl: v.apiBaseUrl,
                apiModel: v.apiModel,
                apiKey: v.apiKey,
                apiTimeoutSeconds: v.apiTimeoutSeconds,
                apiMaxSteps: v.apiMaxSteps,
              };
            },
            learningProvider: async (stateInfo, events) => {
              const v = currentValue();
              if (v.learningEnabled === false) return '';
              let world = stateInfo && typeof stateInfo.world === 'string' ? stateInfo.world : '';
              if (!world) {
                try { world = loadWakerState(defaultStateFile()).world || ''; } catch { world = ''; }
              }
              if (!world) return '';
              try {
                const store = loadLearningStore(learningFileFor(resolveRunDir(currentValue()), world));
                const contextText = world + ' ' + (events || []).map((e) => e.type + ' ' + JSON.stringify(e.data || {})).join(' ');
                const text = injectLearnings(store, contextText, { limit: Number(v.learningInjectLimit) || DEFAULTS.learningInjectLimit });
                if (text) safeBump('learningInjected', 1);
                return text;
              } catch (e) {
                log('learning injection failed: ' + (e && e.message ? e.message : e));
                return '';
              }
            },
            firstReadProvider: async (stateInfo, state) => {
              const v = currentValue();
              if (v.codexAutoBuild === false) return null;
              let world = stateInfo && typeof stateInfo.world === 'string' ? stateInfo.world : '';
              if (!world) {
                try { world = loadWakerState(defaultStateFile()).world || ''; } catch { world = ''; }
              }
              if (!world) return null;
              const key = 'world:' + world;
              if (state && state.autoFirstReadKey === key) return null;
              try {
                const cx = loadCodex(resolveRunDir(v), world);
                if (cx) {
                  const entries = cx.worldbook && Array.isArray(cx.worldbook.entries) ? cx.worldbook.entries.length : 0;
                  const sb = cx.storybook || {};
                  const vols = ['mainline', 'sideline', 'tutorial'].reduce((n, k) => n + (Array.isArray(sb[k]) ? sb[k].length : 0), 0);
                  const started = (Number(cx.readNextOffset) || 0) > 0 || entries > 0 || vols > 0 || cx.built === true || (typeof cx.notes === 'string' && cx.notes.includes('跳过'));
                  if (started) return null;
                }
                return { key, event: { seq: 0, type: 'first_read', data: { world, note: '首次进入这个世界：先用一两句向玩家问好（storyweaver_say），然后调用 storyweaver_ftb_book 分页阅读全部章节，建立世界书/剧情书；不想现在做可先告知玩家可在管理面板跳过或重建。' } } };
              } catch (e) {
                log('first read provider failed: ' + (e && e.message ? e.message : e));
                return null;
              }
            },
            codexProvider: async (stateInfo) => {
              const v = currentValue();
              let world = stateInfo && typeof stateInfo.world === 'string' ? stateInfo.world : '';
              if (!world) {
                try { world = loadWakerState(defaultStateFile()).world || ''; } catch { world = ''; }
              }
              if (!world) return '';
              try {
                const cx = loadCodex(resolveRunDir(currentValue()), world);
                if (!cx) {
                  return v.codexAutoBuild === false
                    ? '世界书/剧情书自动建立已关闭；如需引用可用 storyweaver_ftb_book 与 storyweaver_codex_query。'
                    : codexPromptSummary(null);
                }
                if (!cx.built) {
                  const entries0 = cx.worldbook && Array.isArray(cx.worldbook.entries) ? cx.worldbook.entries.length : 0;
                  const sb0 = cx.storybook || {};
                  const vols0 = ['mainline', 'sideline', 'tutorial'].reduce((n, k) => n + (Array.isArray(sb0[k]) ? sb0[k].length : 0), 0);
                  if (entries0 > 0 || vols0 > 0 || (Number(cx.readNextOffset) || 0) > 0) return codexPromptSummary(cx);
                  return '世界书/剧情书尚未建立；首次进世界会自动通读，也可由玩家在管理面板跳过或重建。';
                }
                const entriesB = cx.worldbook && Array.isArray(cx.worldbook.entries) ? cx.worldbook.entries.length : 0;
                const sbB = cx.storybook || {};
                const volsB = ['mainline', 'sideline', 'tutorial'].reduce((n, k) => n + (Array.isArray(sbB[k]) ? sbB[k].length : 0), 0);
                if ((typeof cx.notes === 'string' && cx.notes.includes('跳过')) || entriesB + volsB === 0) return '世界书/剧情书已跳过首次通读（可在管理面板「重建通读」）。';
                return codexPromptSummary(cx);
              } catch (e) {
                log('codex provider failed: ' + (e && e.message ? e.message : e));
                return '';
              }
            },
            memoryProvider: async (stateInfo, events) => {
              let world = stateInfo && typeof stateInfo.world === 'string' ? stateInfo.world : '';
              if (!world) {
                try { world = loadWakerState(defaultStateFile()).world || ''; } catch { world = ''; }
              }
              if (!world) return '';
              try {
                const file = memoryFileFor(resolveRunDir(currentValue()), world);
                const store = fs.existsSync(file) ? loadMemory(file) : emptyMemory(world);
                const added = mergeShortEvents(store, events || [], { maxShort: 60 });
                if (added > 0) { store.updatedAtMs = Date.now(); saveMemory(file, store); }
                return memoryPromptSummary(store);
              } catch (e) {
                log('memory provider failed: ' + (e && e.message ? e.message : e));
                return '';
              }
            },
            recallProvider: async (stateInfo, events) => {
              let world = stateInfo && typeof stateInfo.world === 'string' ? stateInfo.world : '';
              if (!world) {
                try { world = loadWakerState(defaultStateFile()).world || ''; } catch { world = ''; }
              }
              if (!world) return '';
              try {
                const v = currentValue();
                const runDir = resolveRunDir(v);
                let cx = null;
                try { const c = loadCodex(runDir, world); if (c && c.built) cx = c; } catch { cx = null; }
                const memFile = memoryFileFor(runDir, world);
                let store;
                try { store = fs.existsSync(memFile) ? loadMemory(memFile) : emptyMemory(world); } catch { store = emptyMemory(world); }
                const ctxText = (events || []).map((e) => {
                  const d = (e && e.data) || {};
                  return [e && e.type, d.player || '', Array.isArray(d.players) ? d.players.join(' ') : '', d.message || '', d.title || '', d.name || '', d.entity || '', d.code || ''].filter(Boolean).join(' ');
                }).join(' ');
                let player = null;
                if (stateInfo && Array.isArray(stateInfo.players) && stateInfo.players[0]) {
                  const p = stateInfo.players[0];
                  player = typeof p === 'string' ? p : (p && (p.name || p.player || p.username)) || null;
                }
                if (!player) {
                  for (const e of events || []) {
                    const d = (e && e.data) || {};
                    if (d.player) { player = d.player; break; }
                    if (Array.isArray(d.players) && d.players[0]) { player = d.players[0]; break; }
                  }
                }
                let unlocked = null;
                if (player) {
                  try {
                    const prog = await modJson(v, 'GET', '/ftb/progress?player=' + encodeURIComponent(player));
                    unlocked = computeUnlockedSet(prog);
                  } catch { unlocked = null; }
                }
                const res = recall({ codex: cx, memory: store, query: ctxText, unlocked, world, budget: RECALL_DEFAULT_BUDGET });
                if (res.worldbook.length + res.memories.length > 0) safeBump('recallInjected', 1);
                return res.text;
              } catch (e) {
                log('recall provider failed: ' + (e && e.message ? e.message : e));
                return '';
              }
            },
            onResult: (r) => {
              if (r && r.error) safeBump('wakeFailed', 1, 'waker');
              else if (r && r.woke) safeBump('wakeSucceeded', 1);
              else if (r && r.deferred) safeBump('wakeDeferred', 1);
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

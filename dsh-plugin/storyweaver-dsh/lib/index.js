import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import z from '@deepseek-ai/schemastery';
import { MOD_TOOLS, callModTool } from './modtools.js';
import { SNAPSHOT_TOOLS } from './snapshots.js';
import { startWakerLoop, defaultStateFile } from './waker.js';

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
};

export const Config = z.object({
  modUrl: z.string().default(DEFAULTS.modUrl).volatile(),
  token: z.string().default(DEFAULTS.token).volatile(),
  wakerEnabled: z.boolean().default(DEFAULTS.wakerEnabled).volatile(),
  wakeTypes: z.array(z.string()).default([...WAKE_TYPES_DEFAULT]).volatile(),
  pollMs: z.number().default(DEFAULTS.pollMs).volatile(),
  minWakeIntervalMs: z.number().default(DEFAULTS.minWakeIntervalMs).volatile(),
  persona: z.string().default(DEFAULTS.persona).volatile(),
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

    const ALLOWED_PATHS = new Set(['modUrl', 'token', 'wakerEnabled', 'wakeTypes', 'pollMs', 'minWakeIntervalMs', 'persona']);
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
        const a = args && typeof args === 'object' ? args : {};
        if (def.name.startsWith('snapshot_')) return await def.call(mctx, a);
        return await callModTool(mctx, def.name, a);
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

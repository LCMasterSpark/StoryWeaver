// StoryWeaver MCP server (stateless Streamable HTTP JSON-RPC).
// Exposes the mod's local HTTP bridge (127.0.0.1:25585) as MCP tools for DSH.
// DSH's MCP client probes the modern `server/discover` method first; answering -32601
// sends it down the legacy initialize handshake, which is all this server speaks.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SNAPSHOT_TOOLS, callSnapshotTool } from './snapshots.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
export const DEFAULT_MOD_URL = 'http://127.0.0.1:25585';
export const DEFAULT_PORT = 25586;
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05', '2024-10-07'];
const SERVER_INFO = { name: 'storyweaver', version: '0.1.0' };
const INSTRUCTIONS = 'StoryWeaver host tools for a modded Minecraft world: read state and recent game events, broadcast chat with say, announce with title, read and edit the per-world story book (story.json) with story_get / story_set_worldview / story_open_chapter / story_add_summary, read the FTB Quests book with ftb_list_chapters / ftb_list_quests / ftb_get_progress, add new quest chapters with ftb_write_chapter + ftb_reload (files on disk only; the mod validates every field), and save/restore snapshots of the story book, FTB book and config with snapshot_create / snapshot_list / snapshot_restore.';

// Returns STORYWEAVER_TOKEN, or the bearer token the mod wrote into its config file.
export function readModToken() {
  if (process.env.STORYWEAVER_TOKEN) return process.env.STORYWEAVER_TOKEN.trim();
  const file = process.env.STORYWEAVER_CONFIG || path.join(REPO, 'mod', 'run', 'config', 'storyweaver-common.toml');
  try {
    const m = fs.readFileSync(file, 'utf8').match(/^\s*token\s*=\s*"([^"]*)"/m);
    if (m && m[1]) return m[1];
  } catch {}
  return '';
}

const TOOLS = [
  {
    name: 'get_state',
    description: 'Current world and player state from the StoryWeaver mod: world, difficulty, dayTime, gameTime, players, latest event seq.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_events',
    description: 'Game events recorded by the mod (server_started, player_join, player_leave, player_death, advancement, chat). Newest last.',
    inputSchema: {
      type: 'object',
      properties: {
        since: { type: 'integer', minimum: 0, description: 'Only events with seq greater than this (default 0 = all buffered events).' },
        limit: { type: 'integer', minimum: 1, maximum: 512, description: 'Max events to return (default 100).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'say',
    description: 'Broadcast a chat message to all players in the game, as the StoryWeaver host.',
    inputSchema: {
      type: 'object',
      properties: { message: { type: 'string', minLength: 1, maxLength: 1000 } },
      required: ['message'],
      additionalProperties: false,
    },
  },
  {
    name: 'title',
    description: 'Show a big title and/or subtitle on every player screen.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        subtitle: { type: 'string' },
        fadeIn: { type: 'integer', minimum: 0, maximum: 200 },
        stay: { type: 'integer', minimum: 0, maximum: 2000 },
        fadeOut: { type: 'integer', minimum: 0, maximum: 200 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'ftb_list_chapters',
    description: 'List the chapters of the FTB Quests book loaded in the world (id, code, filename, title, subtitle, group, questCount). Read-only.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'ftb_list_quests',
    description: 'List FTB Quests quests (id, code, title, subtitle, description, chapterId, tasks) for one chapter (use code, the 16-hex string from ftb_list_chapters - large numeric ids lose precision in tool arguments) or from every chapter when both are omitted. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Chapter code (16-hex string from ftb_list_chapters); preferred over chapter.' },
        chapter: { type: 'integer', description: 'Chapter id from ftb_list_chapters; omit or use code to avoid precision loss.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'ftb_get_progress',
    description: 'Read FTB Quests progress: per-quest started/completed/completionCount/relativeProgress and per-task progress for a player (or the first online player when player is omitted). Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        player: { type: 'string', description: 'Player name; omit to use the first online player.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'ftb_write_chapter',
    description: 'Write a NEW FTB Quests chapter file to disk under the FTB Quests quests folder (chapters/<filename>.snbt). This never edits the running quest book by itself: call ftb_reload afterwards so FTB Quests loads it. Refuses to overwrite an existing chapter unless overwrite=true. Task types: item {type:"item", item:"minecraft:oak_log", count:4} or checkmark {type:"checkmark"}.',
    inputSchema: {
      type: 'object',
      properties: {
        filename: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$', description: 'File name without .snbt; letters, digits, _ and - only.' },
        title: { type: 'string', maxLength: 200 },
        subtitle: { type: 'string', maxLength: 200 },
        overwrite: { type: 'boolean', description: 'Replace an existing chapter file with the same filename (default false).' },
        quests: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', maxLength: 200 },
              subtitle: { type: 'string', maxLength: 200 },
              description: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' }, maxItems: 50 }] },
              tasks: {
                type: 'array',
                maxItems: 20,
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['item', 'checkmark'] },
                    title: { type: 'string', maxLength: 200 },
                    item: { type: 'string', description: 'Item id for type=item, e.g. minecraft:oak_log' },
                    count: { type: 'integer', minimum: 1, maximum: 9999 },
                  },
                  required: ['type'],
                  additionalProperties: false,
                },
              },
            },
            required: ['title'],
            additionalProperties: false,
          },
        },
      },
      required: ['filename', 'title', 'quests'],
      additionalProperties: false,
    },
  },
  {
    name: 'ftb_reload',
    description: 'Reload the FTB Quests book from disk by running the ftbquests reload command on the server, then report the resulting chapter and quest counts. Use after ftb_write_chapter.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'story_get',
    description: 'Read the StoryWeaver story book (story.json) of the current world: worldview, tone, chapters (id, title, summary, status, times), summaries (timeMs, text), lastEventSeq, updatedAt. Read-only.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'story_set_worldview',
    description: 'Set the story book worldview (and optional tone). Writes story.json on the server immediately and returns the updated book.',
    inputSchema: {
      type: 'object',
      properties: {
        worldview: { type: 'string', minLength: 1, maxLength: 4000 },
        tone: { type: 'string', maxLength: 400 },
      },
      required: ['worldview'],
      additionalProperties: false,
    },
  },
  {
    name: 'story_open_chapter',
    description: 'Open a new story chapter in story.json (the previous active chapter is marked finished). Writes story.json immediately and returns the updated book.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 200 },
        summary: { type: 'string', maxLength: 2000 },
      },
      required: ['title'],
      additionalProperties: false,
    },
  },
  {
    name: 'story_add_summary',
    description: 'Append a short summary of what just happened to the story book (keeps the latest 100 summaries). Writes story.json immediately and returns the updated book.',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', minLength: 1, maxLength: 2000 } },
      required: ['text'],
      additionalProperties: false,
    },
  },
  ...SNAPSHOT_TOOLS,
];

async function callMod(ctx, method, urlPath, body) {
  const headers = {};
  const token = ctx.token();
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(ctx.modUrl + urlPath, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('mod bridge HTTP ' + res.status + ': ' + text.slice(0, 160)); }
  if (!res.ok || data.ok === false) throw new Error('mod bridge HTTP ' + res.status + ': ' + (data.error || text.slice(0, 160)));
  return text;
}

async function callTool(ctx, name, args) {
  const a = args && typeof args === 'object' ? args : {};
  if (name.startsWith('snapshot_')) return await callSnapshotTool(ctx, name, a, (m, u, b) => callMod(ctx, m, u, b));
  if (name === 'get_state') return await callMod(ctx, 'GET', '/state');
  if (name === 'get_events') {
    const q = new URLSearchParams();
    if (Number.isInteger(a.since)) q.set('since', String(a.since));
    if (Number.isInteger(a.limit)) q.set('limit', String(a.limit));
    const qs = q.toString();
    return await callMod(ctx, 'GET', '/events' + (qs ? '?' + qs : ''));
  }
  if (name === 'say') {
    if (typeof a.message !== 'string' || !a.message) throw new Error('message must be a non-empty string');
    return await callMod(ctx, 'POST', '/tool/say', { message: a.message });
  }
  if (name === 'title') {
    const body = {};
    for (const k of ['title', 'subtitle']) if (typeof a[k] === 'string') body[k] = a[k];
    for (const k of ['fadeIn', 'stay', 'fadeOut']) if (Number.isInteger(a[k])) body[k] = a[k];
    if (!body.title && !body.subtitle) throw new Error('title or subtitle is required');
    return await callMod(ctx, 'POST', '/tool/title', body);
  }
  if (name === 'story_get') return await callMod(ctx, 'GET', '/story');
  if (name === 'story_set_worldview') {
    if (typeof a.worldview !== 'string' || !a.worldview) throw new Error('worldview must be a non-empty string');
    const body = { worldview: a.worldview };
    if (typeof a.tone === 'string') body.tone = a.tone;
    return await callMod(ctx, 'POST', '/story/worldview', body);
  }
  if (name === 'story_open_chapter') {
    if (typeof a.title !== 'string' || !a.title) throw new Error('title must be a non-empty string');
    const body = { title: a.title };
    if (typeof a.summary === 'string') body.summary = a.summary;
    return await callMod(ctx, 'POST', '/story/chapter', body);
  }
  if (name === 'story_add_summary') {
    if (typeof a.text !== 'string' || !a.text) throw new Error('text must be a non-empty string');
    return await callMod(ctx, 'POST', '/story/summary', { text: a.text });
  }
  if (name === 'ftb_list_chapters') return await callMod(ctx, 'GET', '/ftb/chapters');
  if (name === 'ftb_list_quests') {
    const q = new URLSearchParams();
    if (typeof a.code === 'string' && a.code.trim()) q.set('code', a.code.trim());
    else if (Number.isInteger(a.chapter)) q.set('chapter', String(a.chapter));
    const qs = q.toString();
    return await callMod(ctx, 'GET', '/ftb/quests' + (qs ? '?' + qs : ''));
  }
  if (name === 'ftb_get_progress') {
    const q = new URLSearchParams();
    if (typeof a.player === 'string' && a.player) q.set('player', a.player);
    const qs = q.toString();
    return await callMod(ctx, 'GET', '/ftb/progress' + (qs ? '?' + qs : ''));
  }
  if (name === 'ftb_write_chapter') return await callMod(ctx, 'POST', '/ftb/chapters', a);
  if (name === 'ftb_reload') return await callMod(ctx, 'POST', '/ftb/reload', a);
  throw new Error('unknown tool: ' + name);
}

const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const toolResult = (content, isError = false) => ({ content: [{ type: 'text', text: content }], isError });

async function handleMessage(msg, ctx) {
  const hasId = msg && typeof msg === 'object' && msg.id !== undefined && msg.id !== null;
  if (!msg || typeof msg !== 'object' || typeof msg.method !== 'string') {
    return hasId ? rpcError(msg?.id ?? null, -32600, 'Invalid Request') : null;
  }
  const { method, params } = msg;
  if (!hasId) return null; // notification (notifications/initialized, ...) -> 202 with no body
  if (method === 'initialize') {
    const requested = typeof params?.protocolVersion === 'string' ? params.protocolVersion : '';
    return rpcResult(msg.id, {
      protocolVersion: PROTOCOLS.includes(requested) ? requested : PROTOCOLS[0],
      capabilities: { tools: { listChanged: false } },
      serverInfo: SERVER_INFO,
      instructions: INSTRUCTIONS,
    });
  }
  if (method === 'ping') return rpcResult(msg.id, {});
  if (method === 'tools/list') return rpcResult(msg.id, { tools: TOOLS });
  if (method === 'tools/call') {
    const name = typeof params?.name === 'string' ? params.name : '';
    if (!TOOLS.some((t) => t.name === name)) return rpcResult(msg.id, toolResult('Unknown tool: ' + name, true));
    try {
      const text = await callTool(ctx, name, params.arguments);
      console.log(`[storyweaver-mcp] tool ${name} ok`);
      return rpcResult(msg.id, toolResult(text));
    } catch (e) {
      console.log(`[storyweaver-mcp] tool ${name} failed: ${e?.message ?? e}`);
      return rpcResult(msg.id, toolResult('StoryWeaver error: ' + (e?.message ?? e), true));
    }
  }
  return rpcError(msg.id, -32601, 'Method not found: ' + method);
}

export function startMcpServer(opts = {}) {
  const host = opts.host || '127.0.0.1';
  const port = opts.port ?? DEFAULT_PORT;
  const ctx = {
    modUrl: String(opts.modUrl || process.env.STORYWEAVER_MOD_URL || DEFAULT_MOD_URL).replace(/\/+$/, ''),
    token: typeof opts.token === 'function' ? opts.token : typeof opts.token === 'string' ? () => opts.token : readModToken,
    runDir: opts.runDir || process.env.STORYWEAVER_RUN_DIR || path.join(REPO, 'mod', 'run'),
    snapshotRoot: opts.snapshotRoot || process.env.STORYWEAVER_SNAPSHOT_ROOT || path.join(REPO, 'mod', 'run', '.snapshots'),
  };
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST', 'Content-Type': 'application/json' });
      res.end('{"error":"POST only"}');
      return;
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(rpcError(null, -32700, 'Parse error')));
      return;
    }
    const batch = Array.isArray(body);
    const messages = batch ? body : [body];
    const replies = [];
    for (const m of messages) {
      try { const r = await handleMessage(m, ctx); if (r) replies.push(r); }
      catch (e) { replies.push(rpcError(m && m.id !== undefined ? m.id : null, -32603, String(e?.message ?? e))); }
    }
    if (!replies.length) { res.writeHead(202); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(batch ? replies : replies[0]));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ server, port: server.address().port }));
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.STORYWEAVER_MCP_PORT || DEFAULT_PORT);
  startMcpServer({ port }).then(({ port }) => {
    console.log(`[storyweaver-mcp] listening on http://127.0.0.1:${port}/mcp (mod ${process.env.STORYWEAVER_MOD_URL || DEFAULT_MOD_URL})`);
  }).catch((e) => { console.error('[storyweaver-mcp] failed to start:', e.message); process.exit(1); });
}

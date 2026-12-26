// Minimal DSH Web API client for the StoryWeaver event waker (no dependencies).
// Wire protocol copied from qq-bridge's src/dsh-client.js:
//   POST /api/<method> {type:'client-request', rpcId, method, payload:{args}}
//   response {type:'server-response', rpcId, result:{ok, value|error}}
// Auth: browser-session cookie minted from $DSH_HOME/.credentials.yaml (client-connection/browser-session).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, createHmac, randomUUID } from 'node:crypto';

const b64url = (buf) => Buffer.from(buf).toString('base64')
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

export function readBrowserSessionSecret(dshHome = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')) {
  const file = process.env.STORYWEAVER_CREDENTIALS || path.join(dshHome, '.credentials.yaml');
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === 'client-connection/browser-session:');
  if (start < 0) throw new Error('browser-session grant not found in ' + file);
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    const indent = (line.match(/^\s*/) || [''])[0].length;
    if (line.trim() && indent <= 2) break;
    const m = line.match(/^\s+secret:\s*['"]?([A-Za-z0-9_-]+)['"]?\s*$/);
    if (m) return Buffer.from(m[1], 'base64url');
  }
  throw new Error('secret missing in browser-session grant of ' + file);
}

export function mintCookie(baseUrl, secret, { lifetimeMs = 3600_000 } = {}) {
  const authority = new URL(baseUrl).host;
  const issuedAt = Date.now();
  const body = b64url(Buffer.from(JSON.stringify({ version: 1, authority, issuedAt, expiresAt: issuedAt + lifetimeMs }), 'utf8'));
  const signature = b64url(createHmac('sha256', secret).update(body).digest());
  const name = 'dsh-auth-' + b64url(createHash('sha256').update(authority).digest());
  return `${name}=v1.${body}.${signature}`;
}

export class DshApi {
  constructor(baseUrl, { secret } = {}) {
    this.baseUrl = String(baseUrl).replace(/\/+$/, '');
    this.secret = secret ?? readBrowserSessionSecret();
  }

  async call(method, payload, { timeoutMs = 30_000 } = {}) {
    const envelope = { type: 'client-request', rpcId: randomUUID(), method, payload };
    const res = await fetch(`${this.baseUrl}/api/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: mintCookie(this.baseUrl, this.secret) },
      body: JSON.stringify(envelope),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`DSH ${method}: HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 160)}`);
    const full = await res.json();
    if (!full || full.type !== 'server-response' || full.rpcId !== envelope.rpcId || !full.result) {
      throw new Error(`DSH ${method}: invalid server-response`);
    }
    if (!full.result.ok) throw new Error(`DSH ${method} failed: ${full.result.error?.code}: ${full.result.error?.message}`);
    return full.result.value;
  }

  // session/create wraps its body in {args:{request}}. agentPreset selects the DSH agent preset.
  async createSession({ cwd, agentPreset } = {}) {
    const request = {};
    if (cwd) request.cwd = cwd;
    if (agentPreset) request.agentPreset = agentPreset;
    const value = await this.call('session/create', { args: { request } });
    if (!value || !value.sessionId) throw new Error('DSH session/create returned no sessionId');
    return value.sessionId;
  }

  // session/prompt requires a client-generated requestId in the request body.
  async promptSession(sessionId, text) {
    const request = { sessionId, mode: 'queue', content: [{ type: 'text', text }], requestId: randomUUID() };
    return await this.call('session/prompt', { args: { request } });
  }

  // models/catalog gives the default provider/model/reasoningEffort for new sessions.
  // DSH 0.3 moved this from session/modelCatalog to the models namespace.
  async modelCatalog() {
    return await this.call('models/catalog', { args: {} });
  }

  // API-created sessions have no model until selectModel is called; without it a turn ends with no LLM call.
  async selectModel(sessionId, { provider, model, reasoningEffort } = {}) {
    const request = { sessionId, provider, model };
    if (reasoningEffort) request.reasoningEffort = reasoningEffort;
    const value = await this.call('session/selectModel', { args: { request } });
    if (!value || !value.selected) throw new Error('DSH session/selectModel returned no selection');
    return value.selected;
  }
}

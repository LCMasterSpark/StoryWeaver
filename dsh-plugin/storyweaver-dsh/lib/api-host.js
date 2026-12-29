// R46: OpenAI-compatible API host for StoryWeaver.
// Talks to any /chat/completions endpoint directly (no DSH session) and runs the
// StoryWeaver tool loop: model -> tool_calls -> storyweaver_* tools -> model -> ...
// Every wake is recorded under <stateDir>/api-<session>.jsonl and summarised in
// <stateDir>/api-<session>-summary.json. Keys are never written into either file.
import fs from 'node:fs';
import path from 'node:path';

export const API_HOST_DEFAULTS = {
  modelSource: 'dsh',
  apiBaseUrl: 'https://api.deepseek.com/v1',
  apiModel: 'deepseek-chat',
  apiKey: '',
  apiTimeoutSeconds: 60,
  apiMaxSteps: 8,
};

export function normalizeApiBaseUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s) throw new Error('API 地址不能为空，例如 https://api.deepseek.com/v1');
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new Error('API 地址格式不对，应形如 https://api.deepseek.com/v1');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('API 地址必须以 http:// 或 https:// 开头');
  return s.replace(/\/+$/, '');
}

export function chatCompletionsUrl(baseUrl) {
  const b = normalizeApiBaseUrl(baseUrl);
  if (/\/chat\/completions$/.test(b)) return b;
  return `${b}/chat/completions`;
}

export function apiKeyConfigured(value) {
  return typeof value?.apiKey === 'string' && value.apiKey.trim().length > 0;
}

function providerMessage(body) {
  const raw = String(body ?? '').trim();
  if (!raw) return '';
  try {
    const j = JSON.parse(raw);
    const m = j?.error?.message || j?.message || (typeof j?.error === 'string' ? j.error : '');
    if (typeof m === 'string' && m.trim()) return m.trim().slice(0, 200);
  } catch { /* not JSON */ }
  return raw.slice(0, 200);
}

function scrub(text, key) {
  if (!key || typeof text !== 'string') return text;
  return text.split(key).join('***');
}

/**
 * Turn an API failure into a player-facing Chinese sentence. ctx = { baseUrl, timeoutSeconds }.
 * error = { code, status, body, message } (code: missing_key|missing_model|timeout|network|bad_json|empty_response|http).
 */
export function humanizeApiError(error, ctx = {}) {
  const status = Number(error?.status) || 0;
  const code = String(error?.code || '');
  const raw = scrub(providerMessage(error?.body), ctx.apiKey);
  const base = ctx.baseUrl ? `（${ctx.baseUrl}）` : '';
  if (code === 'missing_key') return '还没有填写 API Key：请在高级设置填好密钥后点「测试 AI 连接」。';
  if (code === 'missing_model') return '还没有填写 API 模型名称，例如 deepseek-chat。';
  if (code === 'missing_base') return '还没有填写 API 地址，例如 https://api.deepseek.com/v1。';
  if (code === 'bad_url') return `API 地址格式不对${raw ? '：' + raw : ''}；应形如 https://api.deepseek.com/v1。`;
  if (code === 'timeout') return `API 请求超时（等待超过 ${ctx.timeoutSeconds ?? '?'} 秒）；请检查网络，或在高级设置调大超时时间。`;
  if (code === 'network') return `连不上 API 服务${base}${raw ? '：' + raw : '（网络请求失败）'}。请检查 API 地址、端口和网络。`;
  if (code === 'bad_json') return 'API 返回的内容不是合法 JSON；请检查 API 地址是否为 OpenAI 兼容接口（通常以 /v1 结尾）。';
  if (code === 'empty_response') return 'API 返回里没有可用的消息内容；可能是模型名称不对或服务异常。';
  if (status === 401) return 'API Key 无效或已过期（HTTP 401）；请检查密钥是否正确、是否属于这个 API 地址对应的服务商。';
  if (status === 402) return 'API 账户余额不足（HTTP 402）；请到服务商处充值后再试。';
  if (status === 403) return 'API 服务拒绝访问（HTTP 403）；请检查密钥权限、模型权限或是否地区受限。';
  if (status === 404) return `API 地址或模型不存在（HTTP 404）${raw ? '：' + raw : ''}；请检查 API 地址是否以 /v1 结尾、模型名称是否正确。`;
  if (status === 429) return 'API 请求太频繁或额度用完了（HTTP 429）；请稍后再试或检查账户配额。';
  if (status >= 500) return `API 服务端暂时出错（HTTP ${status}）${raw ? '：' + raw : ''}；这是对方服务的问题，稍后再试。`;
  if (status >= 400) return `API 拒绝了这次请求（HTTP ${status}）${raw ? '：' + raw : ''}；请检查模型名称、参数或密钥。`;
  return `API 调用失败${raw ? '：' + raw : (error?.message ? '：' + error.message : '')}`;
}

export class ApiHostError extends Error {
  constructor(message, { status = 0, code = '', body = '' } = {}) {
    super(message);
    this.name = 'ApiHostError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

function makeError(code, ctx, extra = {}) {
  const raw = { code, status: extra.status || 0, body: scrub(String(extra.body ?? ''), ctx.apiKey), message: extra.message || code };
  return new ApiHostError(humanizeApiError(raw, ctx), { status: raw.status, code, body: raw.body });
}

/** One chat completion request. Exported for the test-connection route and the mock tests. */
export async function postChat(cfg) {
  const timeoutMs = Math.max(1000, Number(cfg.timeoutMs) || 60000);
  const ctx = { timeoutSeconds: Math.round(timeoutMs / 1000), baseUrl: String(cfg.baseUrl ?? '').trim(), apiKey: cfg.apiKey || '' };
  const apiKey = String(cfg.apiKey ?? '').trim();
  const model = String(cfg.model ?? '').trim();
  if (!apiKey) throw makeError('missing_key', ctx);
  if (!model) throw makeError('missing_model', ctx);
  if (!ctx.baseUrl) throw makeError('missing_base', ctx);
  let url;
  try {
    url = chatCompletionsUrl(ctx.baseUrl);
  } catch (e) {
    throw makeError('bad_url', ctx, { body: e && e.message ? e.message : String(e) });
  }
  const body = { model, messages: cfg.messages, stream: false };
  if (Array.isArray(cfg.tools) && cfg.tools.length > 0) {
    body.tools = cfg.tools;
    if (cfg.toolChoice !== false) body.tool_choice = 'auto';
  }
  if (cfg.maxTokens) body.max_tokens = cfg.maxTokens;
  const fetchImpl = cfg.fetchImpl || ((...a) => fetch(...a));
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const name = String(error?.name || '');
    if (name === 'TimeoutError' || name === 'AbortError') throw makeError('timeout', ctx);
    const cause = error?.cause?.message || error?.message || '';
    throw makeError('network', ctx, { body: cause });
  }
  let text = '';
  try {
    text = await res.text();
  } catch (error) {
    throw makeError('network', ctx, { body: error?.message || '' });
  }
  if (!res.ok) {
    const status = Number(res.status) || 0;
    throw makeError('http', ctx, { status, body: text || `HTTP ${status}` });
  }
  try {
    return JSON.parse(text);
  } catch {
    throw makeError('bad_json', ctx, { body: text.slice(0, 200) });
  }
}

function authHeaders(apiKey) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${String(apiKey ?? '').trim()}` };
}

/** Probe an OpenAI-compatible endpoint with a tiny chat request. Never returns the key. */
export async function testApiConnection({ baseUrl, apiKey, model, timeoutMs = 60000, fetchImpl } = {}) {
  const started = Date.now();
  const key = String(apiKey ?? '').trim();
  try {
    const data = await postChat({
      baseUrl, apiKey: key, model,
      messages: [
        { role: 'system', content: 'You are a connectivity test.' },
        { role: 'user', content: 'Reply with OK.' },
      ],
      maxTokens: 8,
      timeoutMs,
      fetchImpl,
    });
    const reply = typeof data?.choices?.[0]?.message?.content === 'string' ? data.choices[0].message.content : '';
    return { ok: true, baseUrl: String(baseUrl ?? '').trim().replace(/\/+$/, ''), model: String(model ?? '').trim(), reply: reply.slice(0, 80), latencyMs: Date.now() - started };
  } catch (error) {
    return { ok: false, error: error && error.message ? error.message : String(error), latencyMs: Date.now() - started };
  }
}

/** Create a session-controller-shaped client (createSession/selectModel/promptSession) for API mode. */
export function createApiClient(options = {}) {
  const apiKey = String(options.apiKey ?? '').trim();
  const model = String(options.model ?? options.apiModel ?? '').trim();
  const baseUrlRaw = String(options.baseUrl ?? options.apiBaseUrl ?? '').trim();
  const timeoutMs = Math.max(1000, Number(options.timeoutMs ?? (Number(options.apiTimeoutSeconds) || 60) * 1000));
  const maxSteps = Math.max(1, Math.min(64, Math.floor(Number(options.maxSteps ?? options.apiMaxSteps) || 8)));
  const stateDir = options.stateDir ? String(options.stateDir) : null;
  const world = typeof options.world === 'string' ? options.world : '';
  const tools = Array.isArray(options.tools) ? options.tools : [];
  const toolMap = new Map(tools.map((t) => [t.name, t]));
  const executeTool = typeof options.executeTool === 'function' ? options.executeTool : async () => 'ok';
  const fetchImpl = options.fetchImpl;
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const log = typeof options.log === 'function' ? options.log : () => {};
  let lastAssistant = '';
  let seq = 0;
  const sessionIds = [];

  function recordFileFor(sessionId) {
    if (!stateDir) return '';
    const safe = String(sessionId || 'default').replace(/[^A-Za-z0-9._-]/g, '_');
    return path.join(stateDir, `api-${safe}.jsonl`);
  }
  function summaryFileFor(sessionId) {
    if (!stateDir) return '';
    const safe = String(sessionId || 'default').replace(/[^A-Za-z0-9._-]/g, '_');
    return path.join(stateDir, `api-${safe}-summary.json`);
  }
  function appendRecord(sessionId, entry) {
    const file = recordFileFor(sessionId);
    if (!file) return;
    try {
      fs.mkdirSync(stateDir, { recursive: true });
      fs.appendFileSync(file, JSON.stringify({ ts: now(), ...entry }) + '\n');
    } catch (e) {
      log('failed to write api record: ' + (e && e.message ? e.message : e));
    }
  }
  function writeSummary(sessionId, patch) {
    const file = summaryFileFor(sessionId);
    if (!file) return '';
    try {
      fs.mkdirSync(stateDir, { recursive: true });
      let prior = {};
      try { prior = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { prior = {}; }
      const wakes = Array.isArray(prior.wakesLog) ? prior.wakesLog : [];
      const wake = Object.assign({ atMs: now(), model, baseUrl: baseUrlRaw }, patch);
      const summary = Object.assign(
        { sessionId, model, baseUrl: baseUrlRaw, world: world || prior.world || '', createdAtMs: prior.createdAtMs || now() },
        prior,
        { updatedAtMs: now(), wakes: (Number(prior.wakes) || 0) + 1, lastWake: wake, wakesLog: [...wakes, wake].slice(-10) },
      );
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(summary, null, 2));
      fs.renameSync(tmp, file);
      return file;
    } catch (e) {
      log('failed to write api summary: ' + (e && e.message ? e.message : e));
      return file;
    }
  }

  return {
    mode: 'api',
    get lastAssistant() { return lastAssistant; },
    async createSession() {
      const id = `api-${now().toString(36)}-${(seq++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      sessionIds.push(id);
      return id;
    },
    async selectModel() { return undefined; },
    async promptSession(sessionId, promptText) {
      const sid = String(sessionId || sessionIds[0] || `api-${now().toString(36)}`);
      const ctx = { timeoutSeconds: Math.round(timeoutMs / 1000), baseUrl: baseUrlRaw, apiKey };
      const startedAt = now();
      appendRecord(sid, { role: 'system', content: String(promptText || '') });
      const messages = [
        { role: 'system', content: String(promptText || '') },
        { role: 'user', content: '请按上面的系统提示开始本轮工作：需要时调用工具；完成后用一两句话总结这轮做了什么。' },
      ];
      const schemas = tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description || '', parameters: t.parameters || { type: 'object', properties: {} } },
      }));
      let steps = 0;
      let toolCalls = 0;
      let limitReached = false;
      let lastError = null;
      let info = null;
      lastAssistant = '';
      try {
        while (true) {
          if (steps >= maxSteps) { limitReached = true; break; }
          steps++;
          const data = await postChat({
            baseUrl: baseUrlRaw, apiKey, model,
            messages, tools: schemas, timeoutMs, fetchImpl,
          });
          const msg = data?.choices?.[0]?.message;
          if (!msg || typeof msg !== 'object') {
            throw makeError('empty_response', ctx, { body: JSON.stringify(data ?? null).slice(0, 200) });
          }
          lastAssistant = typeof msg.content === 'string' ? msg.content : '';
          const rawCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
          appendRecord(sid, {
            role: 'assistant', step: steps, content: lastAssistant,
            tool_calls: rawCalls.map((tc) => ({ id: tc.id, name: tc?.function?.name || '', arguments: tc?.function?.arguments || '' })),
          });
          if (!rawCalls.length) break;
          messages.push({
            role: 'assistant',
            content: typeof msg.content === 'string' ? msg.content : null,
            tool_calls: rawCalls.map((tc) => ({ id: tc.id, type: 'function', function: { name: tc?.function?.name || '', arguments: tc?.function?.arguments || '' } })),
          });
          if (steps >= maxSteps) { limitReached = true; break; }
          for (const tc of rawCalls) {
            toolCalls++;
            const name = tc?.function?.name || '';
            const rawArgs = tc?.function?.arguments || '';
            let args = {};
            let argError = '';
            try {
              const parsed = rawArgs ? JSON.parse(rawArgs) : {};
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) args = parsed;
              else argError = '工具参数必须是 JSON 对象';
            } catch (e) {
              argError = '工具参数不是合法 JSON：' + (e && e.message ? e.message : e);
            }
            let out;
            if (argError) out = `Error: ${argError}; fix the arguments and call the tool again`;
            else if (!toolMap.has(name)) out = `Error: unknown tool ${name}; available tools: ${[...toolMap.keys()].join(', ')}`;
            else {
              try {
                const r = await executeTool(name, args);
                out = typeof r === 'string' ? r : JSON.stringify(r ?? null);
              } catch (e) {
                out = 'Error: ' + (e && e.message ? e.message : String(e));
              }
            }
            appendRecord(sid, { role: 'tool', step: steps, name, arguments: rawArgs.slice(0, 2000), content: out.slice(0, 4000) });
            messages.push({ role: 'tool', tool_call_id: tc.id || name, name, content: out });
          }
        }
        info = { steps, toolCalls, limitReached, lastAssistant: lastAssistant.slice(0, 500) };
      } catch (error) {
        lastError = error;
        appendRecord(sid, { role: 'error', content: error && error.message ? error.message : String(error), code: error?.code || '', status: error?.status || 0 });
        info = { steps, toolCalls, limitReached, error: error && error.message ? error.message : String(error) };
      }
      const recordFile = recordFileFor(sid);
      const summaryFile = writeSummary(sid, Object.assign({ durationMs: now() - startedAt }, info || {}));
      if (lastError) {
        lastError.recordFile = recordFile;
        lastError.summaryFile = summaryFile;
        throw lastError;
      }
      appendRecord(sid, { role: 'summary', content: lastAssistant.slice(0, 1000), steps, toolCalls, limitReached });
      return {
        ok: true, sessionId: sid, mode: 'api', steps, toolCalls, limitReached,
        lastAssistant, recordFile, summaryFile,
      };
    },
  };
}

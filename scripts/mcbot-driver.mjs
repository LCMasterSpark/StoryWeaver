#!/usr/bin/env node
// Persistent mcbot stdio MCP driver: keeps one mineflayer bot alive and executes
// tool calls requested via files in scripts/.run (mcbot_cmd.json -> mcbot_resp.json).
// Usage: node scripts/mcbot-driver.mjs <LAN port>   (env: MCBOT_VENDOR, MCBOT_TMP)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const HERE = import.meta.dirname;
const VENDOR = process.env.MCBOT_VENDOR || path.resolve(HERE, '..', 'dsh-plugin/mcbot-dsh/vendor/minecraft-mcp-server');
const TMP = process.env.MCBOT_TMP || path.join(HERE, '.run');
fs.mkdirSync(TMP, { recursive: true });
const cmdFile = path.join(TMP, 'mcbot_cmd.json');
const respFile = path.join(TMP, 'mcbot_resp.json');
const logFile = path.join(TMP, 'mcbot_driver.log');
const PORT = process.argv[2] || '25565';

const logStream = fs.createWriteStream(logFile, { flags: 'a' });
logStream.write(`\n=== driver start ${new Date().toISOString()} port ${PORT} ===\n`);

const child = spawn(process.execPath, [path.join(VENDOR, 'dist/main.js'), '--host', '127.0.0.1', '--port', PORT, '--username', 'ClaudeBot'], { cwd: VENDOR, stdio: ['pipe', 'pipe', 'pipe'] });
let tail = '';
let spawned = false;
child.stderr.on('data', (d) => {
  logStream.write(d);
  tail = (tail + d.toString()).slice(-4000);
  if (/Bot spawned in world/.test(tail)) spawned = true;
});
const pending = new Map();
let nextId = 1;
let buf = '';
child.stdout.on('data', (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    }
  }
});
child.on('exit', (code, signal) => {
  logStream.write(`=== driver child exit ${code} ${signal} ===\n`);
  process.exit(1);
});
function rpc(method, params) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}

await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'tw-driver', version: '0.1' } });
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
logStream.write('=== initialized, waiting for bot spawn ===\n');

function respond(obj) {
  const tmp = respFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj));
  fs.renameSync(tmp, respFile);
}

let busy = false;
setInterval(async () => {
  if (busy || !fs.existsSync(cmdFile)) return;
  let req;
  try { req = JSON.parse(fs.readFileSync(cmdFile, 'utf-8')); } catch { return; }
  fs.unlinkSync(cmdFile);
  busy = true;
  const t0 = Date.now();
  try {
    if (!spawned) {
      for (let i = 0; i < 100 && !spawned; i++) await new Promise(r => setTimeout(r, 150));
    }
    if (!spawned) throw new Error('bot not spawned yet (see mcbot_driver.log)');
    const result = await rpc('tools/call', { name: req.tool, arguments: req.args || {} });
    const text = (result.content || []).map(c => c.text ?? '').join('\n');
    respond({ id: req.id, ok: !result.isError, text, elapsedMs: Date.now() - t0 });
  } catch (e) {
    respond({ id: req.id, ok: false, text: 'DRIVER ERROR: ' + (e && e.message ? e.message : String(e)), elapsedMs: Date.now() - t0 });
  }
  busy = false;
}, 200);

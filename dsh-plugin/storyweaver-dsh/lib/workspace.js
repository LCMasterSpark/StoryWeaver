import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const WORKSPACE_TITLE = 'StoryWeaver';
export const LEGACY_WORKSPACE_TITLE = 'StoryWeaver（旧会话）';

/** Workspace directory for the current Minecraft instance (sibling of folders like tacz/). */
export function workspaceDirFor(runDir) {
  return path.join(runDir, 'storyweaver');
}

/** Create the workspace directory if needed; returns it. */
export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Same directory-key algorithm as DSH session persistence (format.ts projectKey):
 * separators become '-', other unsafe code units become '~XXXX', wrapped in '--'.
 */
export function projectKey(cwd) {
  if (!cwd) throw new Error('cannot encode an empty project path');
  let readable = '';
  let separatorRun = false;
  for (let i = 0; i < cwd.length; i++) {
    const code = cwd.charCodeAt(i);
    const ch = String.fromCharCode(code);
    if (ch === '/' || ch === '\\' || ch === ':') {
      if (!separatorRun) readable += '-';
      separatorRun = true;
    } else if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) {
      readable += ch;
      separatorRun = false;
    } else {
      readable += '~' + code.toString(16).toUpperCase().padStart(4, '0');
      separatorRun = false;
    }
  }
  const slug = readable.replace(/^-+/, '') || 'root';
  return '--' + slug.slice(0, 251) + '--';
}

export function sessionsRoot(env = process.env, home = os.homedir()) {
  return path.join(env.DSH_HOME || path.join(home, '.dsh'), 'sessions');
}

/**
 * Find the Workspace record for cwd, creating one (titled `title`) when missing.
 * Returns undefined when no workspaceRegistry is available.
 */
export async function ensureWorkspace(registry, cwd, title = WORKSPACE_TITLE) {
  if (!registry) return undefined;
  const existing = await registry.resolveByPath(cwd);
  if (existing) return existing;
  return registry.create(cwd, title);
}

/**
 * Attach sessions already stored under the project directory for cwd.
 * Sessions that fail validation (e.g. header cwd mismatch) are skipped and logged.
 */
export async function attachProjectSessions(workspace, cwd, sessionsDir, log) {
  if (!workspace) return { attached: 0, skipped: 0, total: 0 };
  const dir = path.join(sessionsDir, projectKey(cwd));
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.startsWith('session-'));
  } catch (e) {
    if (e && e.code !== 'ENOENT') log && log('workspace session scan failed: ' + (e.message || e));
    return { attached: 0, skipped: 0, total: 0 };
  }
  const have = new Set(workspace.sessionIds || []);
  let attached = 0;
  let skipped = 0;
  for (const id of names) {
    if (have.has(id)) continue;
    try {
      await workspace.attachSession(id);
      attached++;
    } catch (e) {
      skipped++;
      log && log('workspace attach skipped ' + id + ': ' + (e && e.message ? e.message : e));
    }
  }
  return { attached, skipped, total: names.length };
}

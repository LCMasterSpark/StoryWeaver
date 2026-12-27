// R29 metrics: lightweight cross-world counters in $DSH_HOME/storyweaver/metrics.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const METRICS_VERSION = 1;
const COUNTER_MAX = 1000000;

export function defaultMetricsFile(env = process.env, home = os.homedir()) {
  const root = env.DSH_HOME || path.join(home, '.dsh');
  return path.join(root, 'storyweaver', 'metrics.json');
}

export function emptyMetrics() {
  return { version: METRICS_VERSION, counters: {}, errorCategories: {}, updatedAtMs: 0 };
}

export function loadMetrics(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return emptyMetrics();
    throw error;
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`metrics file is not valid JSON (${file}): ${error.message}`);
  }
  if (!data || typeof data !== 'object' || !data.counters || typeof data.counters !== 'object') {
    throw new Error(`metrics file has an invalid shape (${file})`);
  }
  return {
    version: METRICS_VERSION,
    counters: data.counters,
    errorCategories: data.errorCategories && typeof data.errorCategories === 'object' ? data.errorCategories : {},
    updatedAtMs: Number(data.updatedAtMs) || 0,
  };
}

export function saveMetrics(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

function bumpOne(map, key, amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 1));
  map[key] = Math.min(COUNTER_MAX, (Number(map[key]) || 0) + n);
}

/** Add amount to counters[name]; if category is given also add to errorCategories[category]. */
export function bumpMetric(file, name, amount = 1, category = null) {
  const data = loadMetrics(file);
  if (typeof name !== 'string' || !name) throw new Error('metric name is required');
  bumpOne(data.counters, name, amount);
  if (category) bumpOne(data.errorCategories, String(category), amount);
  data.updatedAtMs = Date.now();
  saveMetrics(file, data);
  return data;
}

export function getMetrics(file) {
  return loadMetrics(file);
}

export function resetMetrics(file) {
  const data = emptyMetrics();
  data.updatedAtMs = Date.now();
  saveMetrics(file, data);
  return data;
}

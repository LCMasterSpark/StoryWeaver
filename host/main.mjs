#!/usr/bin/env node
// StoryWeaver · AI 导演 — standalone host entry point (launched by the Minecraft mod).
import { startHost } from './core.mjs';

const hostDir = process.env.STORYWEAVER_HOST_DIR || process.cwd();
startHost({ hostDir, env: process.env }).catch((err) => {
  console.error('[storyweaver-host] fatal: ' + (err && err.stack ? err.stack : err));
  process.exit(1);
});

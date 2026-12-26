#!/usr/bin/env bash
# Stop the processes started by scripts/start-storyweaver.sh (leaves the game/runClient alone).
# Matches node.exe Windows processes by script path (MSYS pids from $! are not usable here).
set -u
for pat in "scripts/mcbot-driver.mjs" "mcbot-dsh/vendor/minecraft-mcp-server/dist/main.js" "bridge/waker.mjs" "bridge/mcp-server.mjs"; do
  pids="$(powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { \$_.CommandLine -like '*$pat*' } | ForEach-Object { \$_.ProcessId }" 2>/dev/null | tr -d '\r' | tr '\n' ' ')"
  if [ -n "${pids// /}" ]; then
    powershell -NoProfile -Command "Stop-Process -Id $(echo $pids | tr ' ' ',') -Force -ErrorAction SilentlyContinue"
    echo "stopped $pat (winpid $pids)"
  else
    echo "not running: $pat"
  fi
done
rm -f "$(cd "$(dirname "$0")" && pwd)/.run/"*.pid

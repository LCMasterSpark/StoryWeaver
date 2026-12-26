#!/usr/bin/env bash
# Start the local StoryWeaver stack: MCP server (:25586) + event waker + mcbot driver.
# Usage: scripts/start-storyweaver.sh [LAN port]   (default: --port in dsh-plugin/mcbot-dsh/cordis.patch.yml)
# Env: NODE_BIN (default DSH runtime node), DSH_WEB_URL (default http://127.0.0.1:54209),
#      STORYWEAVER_* passed through, MCBOT_TMP (default scripts/.run).
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ROOTW="$(cygpath -m "$ROOT" 2>/dev/null || echo "$ROOT")" # Windows-style path for node.exe args
RUN="$ROOT/scripts/.run"; mkdir -p "$RUN"
NODE="${NODE_BIN:-/c/Users/lenovo/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe}"
[ -x "$NODE" ] || NODE="$(command -v node || true)"
[ -n "$NODE" ] || { echo "node not found: set NODE_BIN"; exit 1; }
export DSH_WEB_URL="${DSH_WEB_URL:-http://127.0.0.1:54209}"
PORT="${1:-$(awk '/--port/ {getline; gsub(/[^0-9]/, "", $0); print; exit}' "$ROOT/dsh-plugin/mcbot-dsh/cordis.patch.yml")}"

# Windows node PIDs whose command line contains $1 (MSYS $! is not a Windows PID here).
winpids() {
  powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { \$_.CommandLine -like '*$1*' } | ForEach-Object { \$_.ProcessId }" 2>/dev/null | tr -d '\r' | tr '\n' ' '
}

start() { # name pattern logfile cmd...
  local name=$1 pat=$2 log="$RUN/$1.log"; shift 2
  local pids="$(winpids "$pat")"
  if [ -n "${pids// /}" ]; then echo "$name already running (winpid $pids)"; return; fi
  nohup "$@" </dev/null > "$log" 2>&1 &
  echo "started $name (launcher pid $!) log $log"
}

start mcp-server "bridge/mcp-server.mjs" "$NODE" "$ROOTW/bridge/mcp-server.mjs"
start waker "bridge/waker.mjs" "$NODE" "$ROOTW/bridge/waker.mjs"
if [ -n "$PORT" ]; then start mcbot-driver "scripts/mcbot-driver.mjs" "$NODE" "$ROOTW/scripts/mcbot-driver.mjs" "$PORT"; else echo "no LAN port: started mcp-server + waker only"; fi
sleep 3
for n in mcp-server waker mcbot-driver; do
  [ -f "$RUN/$n.log" ] && echo "--- $n: $(tail -n 1 "$RUN/$n.log" | tr -d '\r')"
done

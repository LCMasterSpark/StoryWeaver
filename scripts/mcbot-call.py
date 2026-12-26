#!/usr/bin/env python3
"""Send one tool call to the mcbot driver.
Usage: python scripts/mcbot-call.py <tool> '<json args>' [timeoutSec=120]
Reads/writes scripts/.run/mcbot_cmd.json -> mcbot_resp.json (override via MCBOT_TMP)."""
import sys, json, time, os
tool = sys.argv[1]
args = json.loads(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2].strip() else {}
limit = float(sys.argv[3]) if len(sys.argv) > 3 else 120
tmp = os.environ.get('MCBOT_TMP') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '.run')
cmd = os.path.join(tmp, 'mcbot_cmd.json')
resp = os.path.join(tmp, 'mcbot_resp.json')
os.makedirs(tmp, exist_ok=True)
rid = str(time.time())
if os.path.exists(resp):
    try:
        os.remove(resp)
    except OSError:
        pass
open(cmd + '.tmp', 'w', encoding='utf-8').write(json.dumps({'id': rid, 'tool': tool, 'args': args}, ensure_ascii=False))
os.replace(cmd + '.tmp', cmd)
t0 = time.time()
while time.time() - t0 < limit:
    if os.path.exists(resp):
        try:
            d = json.load(open(resp, encoding='utf-8'))
        except Exception:
            time.sleep(0.1)
            continue
        if d.get('id') == rid:
            print(d.get('text', ''))
            print(f'[ok={d.get("ok")} {d.get("elapsedMs")}ms]')
            sys.exit(0 if d.get('ok') else 2)
    time.sleep(0.15)
print('TIMEOUT waiting for response')
sys.exit(3)

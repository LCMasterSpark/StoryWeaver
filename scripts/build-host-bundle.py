#!/usr/bin/env python3
"""Build the StoryWeaver standalone host bundle embedded in the mod jar (R47).

Bundles: host/ (main.mjs, core.mjs, ui.html, package.json) + the pure lib modules copied from
dsh-plugin/storyweaver-dsh/lib + a portable Windows node.exe + its LICENSE.
Output: mod/build/host/storyweaver-host.zip (placed at jar root as storyweaver-host.zip).

Usage: python scripts/build-host-bundle.py [--node PATH] [--out PATH]
Node lookup: --node, $STORYWEAVER_NODE_EXE, common DSH location, or `node` on PATH.
"""
import argparse, os, shutil, sys, time, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOST = ROOT / 'host'
LIB = ROOT / 'dsh-plugin' / 'storyweaver-dsh' / 'lib'
OUT = ROOT / 'mod' / 'build' / 'host' / 'storyweaver-host.zip'

# Pure Node modules imported by host/core.mjs (must not import DSH/workspace.js).
LIB_FILES = [
    'modtools.js', 'ftbguide.js', 'snapshots.js', 'waker.js', 'api-host.js', 'qualitygate.js', 'stylegate.js',
    'roles.js', 'narration.js', 'codex.js', 'memory.js', 'learning.js', 'recall.js',
    'metrics.js', 'r44.js', 'presets.js', 'catalog.js',
]

def find_node(explicit=None):
    cands = []
    if explicit: cands.append(explicit)
    if os.environ.get('STORYWEAVER_NODE_EXE'): cands.append(os.environ['STORYWEAVER_NODE_EXE'])
    # default dsh runtime location (current dev machine)
    cands.append(os.path.expandvars(r'%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'))
    w = shutil.which('node')
    if w: cands.append(w)
    for c in cands:
        p = Path(c)
        if p.is_file() and p.name.lower().startswith('node'):
            return p
    raise SystemExit('node.exe not found; pass --node or set STORYWEAVER_NODE_EXE')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--node')
    ap.add_argument('--out')
    args = ap.parse_args()
    node = find_node(args.node)
    out = Path(args.out) if args.out else OUT
    out.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    entries = 0
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name in ['main.mjs', 'core.mjs', 'ui.html', 'package.json']:
            z.write(HOST / name, 'storyweaver-host/host/' + name); entries += 1
        for name in LIB_FILES:
            p = LIB / name
            if not p.exists():
                raise SystemExit('missing lib module: ' + str(p))
            z.write(p, 'storyweaver-host/host/lib/' + name); entries += 1
        z.write(node, 'storyweaver-host/runtime/node.exe'); entries += 1
        for lic in [node.parent / 'LICENSE', node.parent / 'LICENSE.txt', node.parent.parent / 'LICENSE']:
            if lic.exists():
                z.write(lic, 'storyweaver-host/runtime/LICENSE'); entries += 1; break
        z.writestr('storyweaver-host/VERSION', '0.4.0-beta\n'); entries += 1
    dt = time.time() - t0
    print(f'wrote {out} ({out.stat().st_size} bytes, {entries} entries, {dt:.1f}s)')
    print(f'node: {node} ({node.stat().st_size} bytes)')
    return 0

if __name__ == '__main__':
    sys.exit(main())

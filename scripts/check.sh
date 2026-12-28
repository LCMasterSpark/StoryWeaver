#!/usr/bin/env bash
# StoryWeaver 一键门禁（R31）：mod 测试/编译/静态检查 + 插件自测。
# 用法：bash scripts/check.sh   （CI 中直接执行同两步，见 .github/workflows/ci.yml）
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# 本机（Windows/MSYS）环境不在默认位置时的兜底；CI/Linux 走 PATH。
if [ -z "${JAVA_HOME:-}" ] && [ -d /d/Tools/jdk17 ]; then
  export JAVA_HOME='D:\Tools\jdk17'
fi
if [ -z "${GRADLE_USER_HOME:-}" ] && [ -d /d/Tools/gradle-home ]; then
  export GRADLE_USER_HOME='D:\Tools\gradle-home'
fi
if [ -z "${JAVA_TOOL_OPTIONS:-}" ] && [ -d /d/Tools/jdk17 ]; then
  export JAVA_TOOL_OPTIONS='-Djava.net.preferIPv4Stack=true -Djava.io.tmpdir=D:/JAVA项目/tools/tmp'
fi

NODE_BIN="${NODE_BIN:-node}"
if ! command -v "$NODE_BIN" >/dev/null 2>&1; then
  for cand in "/c/Users/lenovo/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe" \
              "/d/Tools/node/node.exe"; do
    if [ -x "$cand" ]; then
      NODE_BIN="$cand"
      break
    fi
  done
fi
if ! command -v "$NODE_BIN" >/dev/null 2>&1; then
  echo "check.sh: node not found (set NODE_BIN)" >&2
  exit 1
fi

echo "== [1/3] mod: gradle test + compileJava + checkstyle + spotbugs =="
(cd "$ROOT/mod" && bash gradlew test compileJava checkstyleMain spotbugsMain --console=plain --no-configuration-cache)

echo "== [2/3] plugin: node test/test.mjs =="
(cd "$ROOT/dsh-plugin/storyweaver-dsh" && "$NODE_BIN" test/test.mjs)

echo "== [3/3] reports =="
echo "checkstyle: $ROOT/mod/build/reports/checkstyle/main.html"
echo "spotbugs:   $ROOT/mod/build/reports/spotbugs/main.html"
echo "OK: all checks passed."

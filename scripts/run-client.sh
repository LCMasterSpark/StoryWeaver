#!/usr/bin/env bash
# Start the Forge 1.20.1 client dev run (acceptance / local play).
# The StoryWeaver waker and tools run inside the DSH plugin; no other Node process is needed.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RUN="$ROOT/scripts/.run"; mkdir -p "$RUN"
export JAVA_HOME="${JAVA_HOME:-D:/Tools/jdk17}" JDK8="${JDK8:-D:/Tools/jdk8}" JAVA_HOME_8="${JAVA_HOME_8:-D:/Tools/jdk8}" JAVA_HOME_8_X64="${JAVA_HOME_8_X64:-D:/Tools/jdk8}" GRADLE_USER_HOME="${GRADLE_USER_HOME:-D:/Tools/gradle-home}"
export JAVA_TOOL_OPTIONS="${JAVA_TOOL_OPTIONS:--Djava.net.preferIPv4Stack=true -Djava.io.tmpdir=D:/JAVA项目/tools/tmp}"
cd "$ROOT/mod" || exit 1
./gradlew runClient --console=plain --no-configuration-cache > "$RUN/runclient.log" 2>&1 &
echo "runClient started (log $RUN/runclient.log)"

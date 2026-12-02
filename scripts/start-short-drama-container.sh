#!/bin/sh
# Supervise the anonymous loopback core and unchanged LunaTV/proxy startup.
set -eu

core_pid=
app_pid=

cleanup() {
  trap '' INT TERM
  if [ -n "$core_pid" ]; then kill -TERM "$core_pid" 2>/dev/null || true; fi
  if [ -n "$app_pid" ]; then kill -TERM "$app_pid" 2>/dev/null || true; fi
  if [ -n "$core_pid" ]; then wait "$core_pid" 2>/dev/null || true; fi
  if [ -n "$app_pid" ]; then wait "$app_pid" 2>/dev/null || true; fi
}
trap cleanup 0
trap 'exit 143' TERM
trap 'exit 130' INT

# Executed as nextjs (UID 1001); never chown or overwrite existing site data.
mkdir -p "$HONGGUO_ANONYMOUS_DIR" "$MINIREEL_CACHE_DIR"
/app/hongguo-core -port 18797 -data-dir "$HONGGUO_ANONYMOUS_DIR" &
core_pid=$!
/app/start.sh &
app_pid=$!

while :; do
  if ! kill -0 "$core_pid" 2>/dev/null; then
    echo 'FATAL: Hongguo core exited; stopping LunaTV for container restart.' >&2
    exit 1
  fi
  if ! kill -0 "$app_pid" 2>/dev/null; then
    echo 'FATAL: LunaTV exited; stopping Hongguo core for container restart.' >&2
    exit 1
  fi
  sleep 1
done

#!/bin/sh
# telemetry-wrapper.sh: POSIX shell wrapper for telemetry.mjs
# Checks Node 20+ is available before running the telemetry hook.
# In reduced mode (no Node), skips telemetry silently (harmless).

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Source the Node check utilities
. "$PLUGIN_ROOT/scripts/node-check.sh"

if check_node; then
  # Node is available: run the actual telemetry hook
  exec "$NODE_CMD" "$SCRIPT_DIR/telemetry.mjs" "$@"
else
  # Reduced mode: skip telemetry (harmless, don't warn repeatedly)
  # Telemetry is optional; missing it doesn't affect the work.
  exit 0
fi

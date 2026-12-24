#!/bin/sh
# telemetry-wrapper.sh: POSIX shell wrapper for telemetry.mjs
# Checks Node 20+ is available before running the telemetry hook.
# In reduced mode (no Node), prints a short notice and skips.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Source the Node check utilities (quiet mode)
. "$PLUGIN_ROOT/scripts/node-check.sh"

if check_node_quiet; then
  # Node is available: run the actual telemetry hook
  exec "$NODE_CMD" "$SCRIPT_DIR/telemetry.mjs" "$@"
else
  # Reduced mode: print notice and skip (harmless)
  echo "Notice: gvs-factory telemetry skipped (usage logging); needs Node.js 20+. Skipping is harmless." >&2
  exit 0
fi

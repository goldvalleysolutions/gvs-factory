#!/bin/sh
# telemetry-wrapper.sh: POSIX shell wrapper for telemetry.mjs
# Checks Node 20+ is available before running the telemetry hook.
# In reduced mode (no Node), skips telemetry silently.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Source the Node check utilities (quiet mode)
. "$PLUGIN_ROOT/scripts/node-check.sh"

if check_node_quiet; then
  # Node is available: run the actual telemetry hook
  exec "$NODE_CMD" "$SCRIPT_DIR/telemetry.mjs" "$@"
else
  # Reduced mode: skip telemetry silently (harmless).
  # Telemetry is non-essential; no message needed here.
  # Run 'factory doctor' for dependency status.
  exit 0
fi

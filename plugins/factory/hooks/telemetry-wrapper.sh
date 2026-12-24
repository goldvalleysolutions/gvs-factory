#!/bin/sh
# telemetry-wrapper.sh: POSIX shell wrapper for telemetry.mjs
# Checks Node 20+ is available before running the telemetry hook.
# In reduced mode (no Node), skips telemetry with a one-time notice.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Source the Node check utilities
. "$PLUGIN_ROOT/scripts/node-check.sh"

if check_node; then
  # Node is available: run the actual telemetry hook
  exec "$NODE_CMD" "$SCRIPT_DIR/telemetry.mjs" "$@"
else
  # Reduced mode: skip telemetry. Print notice once per session.
  # Use a marker file in the temp directory to avoid repeating the message.
  MARKER_FILE="${TMPDIR:-/tmp}/gvs-factory-telemetry-notice.$$"
  if [ ! -f "$MARKER_FILE" ]; then
    echo "Notice: gvs-factory telemetry hook skipped (Node.js 20+ required)." >&2
    echo "  Telemetry records which skills and agents ran; skipping is harmless." >&2
    echo "  Install Node 20+ from https://nodejs.org/ to enable telemetry." >&2
    touch "$MARKER_FILE" 2>/dev/null || true
  fi
  exit 0
fi

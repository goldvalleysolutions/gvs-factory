#!/bin/sh
# guard-wrapper.sh: POSIX shell wrapper for guard.mjs
# Checks Node 20+ is available before running the guard hook.
# In reduced mode (no Node), lets the command through with a warning.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Source the Node check utilities
. "$PLUGIN_ROOT/scripts/node-check.sh"

if check_node_quiet; then
  # Node is available: run the actual guard
  exec "$NODE_CMD" "$SCRIPT_DIR/guard.mjs" "$@"
else
  # Reduced mode: guard cannot protect this session (one message only)
  cat >&2 <<'EOF'
Warning: gvs-factory guard is not protecting this session (Node.js 20+ required).
Destructive git commands (force push, reset --hard, etc.) are NOT blocked.
Run 'sh <plugin-root>/scripts/factory-wrapper.sh doctor' for dependency status.
EOF
  # Let the command through (exit 0)
  exit 0
fi

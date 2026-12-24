#!/bin/sh
# factory-wrapper.sh: POSIX shell wrapper for factory.mjs
# Checks Node 20+ is available before running the engine.
# Without Node, the engine cannot run at all.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Source the Node check utilities
. "$SCRIPT_DIR/node-check.sh"

if check_node; then
  # Node is available: run the engine
  exec "$NODE_CMD" "$SCRIPT_DIR/factory.mjs" "$@"
else
  # Node is required for the engine; it cannot run without it.
  node_unavailable_message "engine"
  exit 1
fi

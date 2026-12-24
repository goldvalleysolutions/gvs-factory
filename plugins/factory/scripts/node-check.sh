#!/bin/sh
# node-check.sh: POSIX shell functions to check Node availability and version.
# Sourced by entry-point wrappers. No external dependencies beyond sh.

# Returns 0 if Node 20+ is available, 1 otherwise. Sets NODE_CMD to the binary.
# When failing, prints a clear message and install guidance.
check_node() {
  NODE_CMD=""
  
  # Find node binary
  for cmd in node nodejs; do
    if command -v "$cmd" >/dev/null 2>&1; then
      NODE_CMD="$cmd"
      break
    fi
  done
  
  if [ -z "$NODE_CMD" ]; then
    cat >&2 <<'EOF'
Error: Node.js is not installed.

The gvs-factory engine requires Node.js 20 or later.

Install it from one of these sources:
  - https://nodejs.org/ (official installer or binary)
  - https://github.com/nvm-sh/nvm (Node Version Manager)
  - Your system package manager (ensure it provides Node 20+)

After installing, add the node binary to your PATH and try again.
EOF
    return 1
  fi
  
  # Get version: node --version prints "vX.Y.Z"
  node_version=$("$NODE_CMD" --version 2>/dev/null) || {
    echo "Error: Failed to get Node.js version from $NODE_CMD" >&2
    return 1
  }
  
  # Extract major version number (strip leading 'v', take first part before '.')
  major_version=$(echo "$node_version" | sed 's/^v//' | cut -d. -f1)
  
  # Check it's a number and >= 20
  case "$major_version" in
    ''|*[!0-9]*)
      echo "Error: Could not parse Node.js version from: $node_version" >&2
      return 1
      ;;
  esac
  
  if [ "$major_version" -lt 20 ]; then
    cat >&2 <<EOF
Error: Node.js version $node_version is too old.

The gvs-factory engine requires Node.js 20 or later (found $node_version).

Upgrade from one of these sources:
  - https://nodejs.org/ (official installer or binary)
  - https://github.com/nvm-sh/nvm (Node Version Manager)
  - Your system package manager (ensure it provides Node 20+)

If you have multiple Node versions installed, ensure the Node 20+ binary
is first in your PATH.
EOF
    return 1
  fi
  
  return 0
}

# Prints reduced-mode message when Node is unavailable
# Usage: node_unavailable_message <component>
node_unavailable_message() {
  component="${1:-factory}"
  cat >&2 <<EOF
gvs-factory $component: Node.js 20+ is required but not available.

The $component cannot run without Node.js 20 or later.
Run 'factory doctor' (once Node is available) to check all dependencies.
EOF
}

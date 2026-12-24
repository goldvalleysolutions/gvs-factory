#!/bin/sh
# node-check.sh: POSIX shell functions to check Node availability and version.
# Sourced by entry-point wrappers. No external dependencies beyond sh.

# Internal: check Node availability without printing.
# Returns 0 if Node 20+ is available, 1 otherwise. Sets NODE_CMD and NODE_ERR.
_check_node_internal() {
  NODE_CMD=""
  NODE_ERR=""
  
  # Find node binary
  for cmd in node nodejs; do
    if command -v "$cmd" >/dev/null 2>&1; then
      NODE_CMD="$cmd"
      break
    fi
  done
  
  if [ -z "$NODE_CMD" ]; then
    NODE_ERR="not_installed"
    return 1
  fi
  
  # Get version: node --version prints "vX.Y.Z"
  node_version=$("$NODE_CMD" --version 2>/dev/null) || {
    NODE_ERR="version_failed"
    return 1
  }
  
  # Extract major version number (strip leading 'v', take first part before '.')
  major_version=$(echo "$node_version" | sed 's/^v//' | cut -d. -f1)
  
  # Check it's a number and >= 20
  case "$major_version" in
    ''|*[!0-9]*)
      NODE_ERR="parse_failed:$node_version"
      return 1
      ;;
  esac
  
  if [ "$major_version" -lt 20 ]; then
    NODE_ERR="too_old:$node_version"
    return 1
  fi
  
  return 0
}

# Quiet check: returns 0 if Node 20+ available, 1 otherwise. No output.
# Sets NODE_CMD on success.
check_node_quiet() {
  _check_node_internal
}

# Verbose check: returns 0 if Node 20+ available, 1 otherwise.
# Prints detailed error message and install guidance on failure.
# Sets NODE_CMD on success.
check_node() {
  if _check_node_internal; then
    return 0
  fi
  
  case "$NODE_ERR" in
    not_installed)
      cat >&2 <<'EOF'
Error: Node.js is not installed.

The gvs-factory engine requires Node.js 20 or later.

Install it from one of these sources:
  - https://nodejs.org/ (official installer or binary)
  - https://github.com/nvm-sh/nvm (Node Version Manager)
  - Your system package manager (ensure it provides Node 20+)

After installing, add the node binary to your PATH and try again.
EOF
      ;;
    version_failed)
      echo "Error: Failed to get Node.js version from $NODE_CMD" >&2
      ;;
    parse_failed:*)
      echo "Error: Could not parse Node.js version from: ${NODE_ERR#parse_failed:}" >&2
      ;;
    too_old:*)
      node_version="${NODE_ERR#too_old:}"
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
      ;;
  esac
  return 1
}

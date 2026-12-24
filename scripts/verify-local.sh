#!/usr/bin/env bash
# verify-local.sh: run all checks locally and print a Markdown "Local verification" block.
# Usage: verify-local.sh [--allow-missing] [-h]
# Env:   SEMGREP_CONFIG=p/ci (default) or auto
#        VERIFY_DIRS="frontend backend"  directories to check (default: auto-detect . and first-level subdirs)
#        VERIFY_COMPOSE_FILE=compose.yaml  compose file (default: auto-detect compose.yaml/yml, docker-compose.yaml/yml at the root)
#        VERIFY_COMPOSE_TEST="cmd"  run cmd against the stack (docker compose up -d --wait ... down -v)
#        VERIFY_E2E_CMD="cmd"  end-to-end command; default "npx playwright test" when tests/e2e/ exists; runs while the compose stack is up, if any
#          (no tests/e2e/ and no VERIFY_E2E_CMD: FAIL unless native docs-only N/A below)
#          (COMPOSE_PROJECT_NAME and COMPOSE_FILE are exported to both, so inner `docker compose` calls hit the stack)
#        VERIFY_E2E_NA_REASON="text"  native docs-only N/A. Accepted only when there is no application
#          runtime (no detected project dirs, no compose), no tests/e2e/, and no VERIFY_E2E_CMD.
#          Records N/A with that rationale. Not a PASS. Ineligible or missing rationale is FAIL.
#        VERIFY_DOCKER_TARGET=app  build target for ./Dockerfile; VERIFY_DOCKERFILES="Dockerfile.worker"  extra Dockerfiles
#        VERIFY_DOCKER_BUILD_ARGS="--network host"  extra flags for docker build (not compose)
#        VERIFY_SKIP="mypy"  checks to skip (first word or full label); reason: VERIFY_SKIP_REASON
#          (gitleaks and semgrep are never skipped)
#        A repo may set any VERIFY_* / SEMGREP_CONFIG in .verify-local.env (KEY=VALUE lines; the environment wins)
# Exit:  0 = PASS, 1 = FAIL, 3 = INCOMPLETE (missing scanner or Node; not acceptable for merge)
set -u

ALLOW_MISSING=0
PRINT_COMPOSE_PORTS=""
for arg in "$@"; do
  case "$arg" in
    --allow-missing) ALLOW_MISSING=1 ;;
    --compose-ports)
      PRINT_COMPOSE_PORTS=next
      ;;
    -h|--help) sed -n '2,18p' "$0"; exit 0 ;;
    *)
      if [ "$PRINT_COMPOSE_PORTS" = next ]; then PRINT_COMPOSE_PORTS=$arg
      else echo "unknown argument: $arg" >&2; exit 1
      fi
      ;;
  esac
done

# Check if we're in a git repo. If not, we can still run but version-control checks are "not checked".
HAS_GIT=0
ROOT=""
if git rev-parse --show-toplevel >/dev/null 2>&1; then
  HAS_GIT=1
  ROOT=$(git rev-parse --show-toplevel)
  cd "$ROOT" || exit 1
else
  ROOT=$(pwd)
fi

# Check Node 20+ availability. If missing, we continue but mark it as INCOMPLETE.
NODE_OK=0
NODE_MSG=""
check_node() {
  local node_cmd=""
  for cmd in node nodejs; do
    if command -v "$cmd" >/dev/null 2>&1; then
      node_cmd="$cmd"
      break
    fi
  done
  if [ -z "$node_cmd" ]; then
    NODE_MSG="Node.js not installed"
    return 1
  fi
  local version major
  version=$("$node_cmd" --version 2>/dev/null | sed 's/^v//')
  major=$(echo "$version" | cut -d. -f1)
  case "$major" in ''|*[!0-9]*) NODE_MSG="Could not parse Node.js version"; return 1 ;; esac
  if [ "$major" -lt 20 ]; then
    NODE_MSG="Node.js $version too old (requires 20+)"
    return 1
  fi
  NODE_OK=1
  return 0
}
check_node

# Repo-level settings: KEY=VALUE lines, only VERIFY_* and SEMGREP_CONFIG; never sourced.
if [ -f .verify-local.env ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in ''|'#'*) continue ;; esac
    key=${line%%=*}; val=${line#*=}
    case "$key" in VERIFY_*|SEMGREP_CONFIG) ;; *) echo "ignoring $key in .verify-local.env" >&2; continue ;; esac
    val=${val#\"}; val=${val%\"}
    [ -z "${!key+x}" ] && export "$key=$val"
  done < .verify-local.env
fi
read -r -a SKIPS <<<"${VERIFY_SKIP:-}"
SKIP_REASON=${VERIFY_SKIP_REASON:-not part of this repo\'s gate}
read -r -a BUILD_ARGS <<<"${VERIFY_DOCKER_BUILD_ARGS:-}"
LOG_DIR=$(mktemp -d "${TMPDIR:-/tmp}/verify-local.XXXXXX")
ROWS=()
FAILED=0
INCOMPLETE=0

have() { command -v "$1" >/dev/null 2>&1; }
add_row() { ROWS+=("| \`$1\` | $2 | $3 |"); }

# log_name <text>: short, safe log file stem. A slug of the first 60 characters
# plus an 8-hex hash of the full text, so long labels never exceed NAME_MAX and
# labels sharing a 60-character prefix still get distinct files.
log_name() {
  local slug hash
  slug=$(printf '%s' "$1" | tr -c 'A-Za-z0-9._-' '_' | cut -c1-60)
  hash=$(printf '%s' "$1" | cksum | awk '{printf "%08x", $1}')
  printf '%s-%s' "$slug" "$hash"
}

# run <dir> <label> [--required] <command...>
run() {
  local dir=$1 label=$2; shift 2
  local required=0 start end rc logf k
  if [ "${1:-}" = --required ]; then required=1; shift; fi
  if [ $required -eq 0 ]; then
    for k in "${SKIPS[@]}"; do
      if [ "$k" = "${label%% *}" ] || [ "$k" = "$label" ]; then skip "$dir" "$label" "$SKIP_REASON"; return 0; fi
    done
  fi
  logf="$LOG_DIR/$(log_name "$dir-$label").log"
  start=$(date +%s)
  ( cd "$dir" && "$@" ) >"$logf" 2>&1
  rc=$?
  end=$(date +%s)
  local shown=$label
  [ "$dir" != "." ] && shown="$dir: $label"
  if [ $rc -eq 0 ]; then
    add_row "$shown" PASS "$((end - start))s"
  else
    add_row "$shown" "FAIL (exit $rc, log $logf)" "$((end - start))s"
    FAILED=1
  fi
}
skip() { local shown=$2; [ "$1" != "." ] && shown="$1: $2"; add_row "$shown" "SKIP ($3)" "0s"; }
not_checked() { local shown=$2; [ "$1" != "." ] && shown="$1: $2"; add_row "$shown" "not checked ($3)" "0s"; }
# missing <tool> [reason]
missing() {
  local why=${2:-not installed}
  if [ $ALLOW_MISSING -eq 1 ]; then
    add_row "$1" "SKIP (MISSING: $1 $why, allowed)" "0s"
  else
    add_row "$1" "FAIL (MISSING: $1 $why)" "0s"; FAILED=1
  fi
}
DOCKER_OK=
DOCKER_BIN=()
docker_ok() {
  if [ -z "$DOCKER_OK" ]; then
    if have docker && docker info >/dev/null 2>&1; then
      DOCKER_OK=yes
      DOCKER_BIN=(docker)
    elif have sudo && sudo -n docker info >/dev/null 2>&1; then
      # Shared Linux hosts often expose Docker only through passwordless sudo.
      DOCKER_OK=yes
      DOCKER_BIN=(sudo -n docker)
    elif have docker; then DOCKER_OK=down
    else DOCKER_OK=none; fi
  fi
  [ "$DOCKER_OK" = yes ]
}
docker_cmd() { "${DOCKER_BIN[@]}" "$@"; }
docker_missing() {
  if [ "$DOCKER_OK" = none ]; then missing docker; else missing docker "daemon not reachable"; fi
}

# Host port from a compose ports list item. Handles:
#   - "8092:80"   - '8092:80'   - 8092:80
#   - "127.0.0.1:8092:80"   - 127.0.0.1:8092:80
compose_host_port_from_line() {
  local line=$1
  line=${line%%#*}
  line=$(printf '%s' "$line" | tr -d "\"'")
  if [[ "$line" =~ (^|[[:space:]-])(([0-9]+\.){3}[0-9]+:)?([0-9]+):([0-9]+)(/[A-Za-z0-9]+)?([[:space:]]|$) ]]; then
    printf '%s' "${BASH_REMATCH[4]}"
    return 0
  fi
  return 1
}

compose_published_host_ports() {
  local file=$1 line port
  while IFS= read -r line || [ -n "$line" ]; do
    port=$(compose_host_port_from_line "$line") || continue
    [ -n "$port" ] && printf '%s\n' "$port"
  done < "$file"
}

# Before bringing a verify stack up, detect conflicts with a running demo (fixed
# container_name or published host ports). Prefer leaving the demo running: fail
# with a clear message that names the conflict instead of forcing it down.
compose_conflict_check() {
  local file=$1 line name port conflict=""
  local -a names=() ports=()
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      *container_name:*)
        name=${line#*container_name:}
        name=${name%%#*}
        name=$(printf '%s' "$name" | tr -d '[:space:]"'"'")
        [ -n "$name" ] && names+=("$name")
        ;;
    esac
    port=$(compose_host_port_from_line "$line") || true
    [ -n "${port:-}" ] && ports+=("$port")
    port=""
  done < "$file"
  for name in "${names[@]:-}"; do
    [ -z "$name" ] && continue
    if docker_cmd ps -a --format '{{.Names}}' 2>/dev/null | grep -Fxq "$name"; then
      conflict="container_name '$name' is already in use"
      break
    fi
  done
  if [ -z "$conflict" ]; then
    for port in "${ports[@]:-}"; do
      [ -z "$port" ] && continue
      if docker_cmd ps --format '{{.Ports}}' 2>/dev/null | grep -Eq "(^|[, ])0\.0\.0\.0:${port}->|:::${port}->|:${port}->"; then
        conflict="host port $port is already published by another container"
        break
      fi
      if have ss && ss -ltn 2>/dev/null | grep -Eq ":${port}[[:space:]]"; then
        conflict="host port $port is already in use"
        break
      fi
    done
  fi
  if [ -n "$conflict" ]; then
    echo "verify-local: compose conflict — $conflict." >&2
    echo "  A running demo or other stack is using that name or port." >&2
    echo "  Leave it running; stop or free it yourself, then re-run verification." >&2
    echo "  (This check does not stop or remove any container.)" >&2
    add_row "docker compose up" "FAIL (conflict: $conflict)" "0s"
    FAILED=1
    return 1
  fi
  return 0
}

if [ -n "$PRINT_COMPOSE_PORTS" ] && [ "$PRINT_COMPOSE_PORTS" != next ]; then
  compose_published_host_ports "$PRINT_COMPOSE_PORTS"
  exit 0
fi

# has_npm_script requires Node; returns false if Node unavailable
has_npm_script() {
  [ $NODE_OK -eq 0 ] && return 1
  (cd "$1" && node -e "const s=require(process.cwd()+'/package.json').scripts||{};process.exit(s[process.argv[1]]?0:1)" "$2") 2>/dev/null
}
pyproj_has() { grep -Eq "$2" "$1/pyproject.toml" 2>/dev/null; }

# build_scan <dir> <dockerfile relative to dir>
build_scan() {
  local d=$1 f=$2 img label
  local args=("${BUILD_ARGS[@]}")
  # VERIFY_DOCKER_TARGET applies to the primary Dockerfile only.
  [ "$f" = Dockerfile ] && [ -n "${VERIFY_DOCKER_TARGET:-}" ] && args+=(--target "$VERIFY_DOCKER_TARGET")
  if docker_ok; then
    img="verify-local-$(basename "$(cd "$d" && pwd)" | tr '[:upper:]' '[:lower:]')-$(printf '%s' "$f" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9.-' '-'):scan"
    label="docker build"; [ "$f" != Dockerfile ] && label="docker build -f $f"
    run "$d" "$label" "${DOCKER_BIN[@]}" build -q "${args[@]}" -f "$f" -t "$img" .
    case "${ROWS[-1]}" in
      *"| PASS |"*)
        if have trivy; then
          label="trivy image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1"
          [ "$f" != Dockerfile ] && label="$label ($f)"
          run "$d" "$label" \
            trivy image --quiet --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 "$img"
        else missing trivy; fi ;;
      *"SKIP"*) ;;
      *) label="trivy image"; [ "$f" != Dockerfile ] && label="$label ($f)"
         skip "$d" "$label" "image did not build" ;;
    esac
  else docker_missing; fi
}

# Directories to check
if [ -n "${VERIFY_DIRS:-}" ]; then
  read -r -a DIRS <<<"$VERIFY_DIRS"
else
  DIRS=()
  for d in . */; do
    d=${d%/}
    case "$d" in node_modules|.git|.venv|venv|dist|build) continue ;; esac
    if [ -f "$d/package.json" ] || [ -f "$d/pyproject.toml" ] || [ -f "$d/requirements.txt" ] || [ -f "$d/Dockerfile" ]; then
      DIRS+=("$d")
    fi
  done
fi

# Tree state (version-control check)
DIRTY=0
if [ $HAS_GIT -eq 1 ]; then
  if [ -n "$(git status --porcelain)" ]; then TREE="DIRTY (uncommitted changes; results do not match the head SHA)"; DIRTY=1; else TREE="clean"; fi
else
  TREE="not checked (no git)"
fi

for d in "${DIRS[@]}"; do
  [ -d "$d" ] || { add_row "$d" "FAIL (directory not found)" "0s"; FAILED=1; continue; }
  if [ -f "$d/package.json" ]; then
    if [ $NODE_OK -eq 0 ]; then
      not_checked "$d" "npm ci" "$NODE_MSG"
      for s in lint typecheck test test:e2e; do
        not_checked "$d" "npm run $s" "$NODE_MSG"
      done
      not_checked "$d" "npm audit" "$NODE_MSG"
      INCOMPLETE=1
    elif have npm; then
      run "$d" "npm ci" npm ci --no-audit --no-fund
      for s in lint typecheck test test:e2e; do
        if has_npm_script "$d" "$s"; then run "$d" "npm run $s" npm run "$s"; else skip "$d" "npm run $s" "no script"; fi
      done
      run "$d" "npm audit --audit-level=high" npm audit --audit-level=high
    else missing npm; fi
  fi
  if [ -f "$d/pyproject.toml" ] || [ -f "$d/requirements.txt" ]; then
    if have ruff && { pyproj_has "$d" '\[tool\.ruff' || [ -f "$d/ruff.toml" ] || [ -f "$d/.ruff.toml" ]; }; then
      run "$d" "ruff check ." ruff check .
    else skip "$d" "ruff check ." "not configured or not installed"; fi
    if have mypy && { pyproj_has "$d" '\[tool\.mypy' || [ -f "$d/mypy.ini" ]; }; then
      run "$d" "mypy ." mypy .
    else skip "$d" "mypy ." "not configured or not installed"; fi
    if have pytest; then
      # shellcheck disable=SC2016  # expanded by the inner bash
      run "$d" "pytest -q" bash -c 'pytest -q; rc=$?; [ $rc -eq 5 ] && exit 0; exit $rc'
    else skip "$d" "pytest -q" "pytest not installed"; fi
    if have pip-audit; then
      if [ -f "$d/requirements.txt" ]; then run "$d" "pip-audit -r requirements.txt" pip-audit -r requirements.txt
      else run "$d" "pip-audit ." pip-audit .; fi
    else missing pip-audit; fi
  fi
  if [ -f "$d/Dockerfile" ]; then build_scan "$d" Dockerfile; fi
done

for f in ${VERIFY_DOCKERFILES:-}; do
  if [ -f "$f" ]; then build_scan "$(dirname "$f")" "$(basename "$f")"
  else add_row "docker build -f $f" "FAIL (file not found)" "0s"; FAILED=1; fi
done

# Playwright e2e suite (standing rule 2026-10-30): default command when tests/e2e/ exists
if [ -z "${VERIFY_E2E_CMD:-}" ] && [ -d tests/e2e ]; then VERIFY_E2E_CMD="npx playwright test"; fi

# Containers: compose stack and end-to-end tests (opt-in through env vars)
COMPOSE_FILE_FOUND=${VERIFY_COMPOSE_FILE:-}
if [ -z "$COMPOSE_FILE_FOUND" ]; then
  for f in compose.yaml compose.yml docker-compose.yaml docker-compose.yml; do
    [ -f "$f" ] && { COMPOSE_FILE_FOUND=$f; break; }
  done
fi
STACK_UP=0
if [ -n "$COMPOSE_FILE_FOUND" ] && [ -n "${VERIFY_COMPOSE_TEST:-}${VERIFY_E2E_CMD:-}" ]; then
  if docker_ok; then
    export COMPOSE_PROJECT_NAME="verify-local-$$" COMPOSE_FILE="$COMPOSE_FILE_FOUND"
    COMPOSE=("${DOCKER_BIN[@]}" compose -f "$COMPOSE_FILE" -p "$COMPOSE_PROJECT_NAME")
    if compose_conflict_check "$COMPOSE_FILE_FOUND"; then
      run . "docker compose up -d --build --wait" "${COMPOSE[@]}" up -d --build --wait
      case "${ROWS[-1]}" in *"| PASS |"*) STACK_UP=1 ;; esac
    fi
  else docker_missing; fi
elif [ -n "$COMPOSE_FILE_FOUND" ]; then
  skip . "docker compose up" "VERIFY_COMPOSE_TEST not set"
fi
if [ -n "${VERIFY_COMPOSE_TEST:-}" ]; then
  if [ $STACK_UP -eq 1 ]; then run . "$VERIFY_COMPOSE_TEST" bash -c "$VERIFY_COMPOSE_TEST"
  else skip . "$VERIFY_COMPOSE_TEST" "compose stack not up"; fi
fi
if [ -n "${VERIFY_E2E_CMD:-}" ]; then
  if [ -n "$COMPOSE_FILE_FOUND" ] && [ $STACK_UP -eq 0 ]; then skip . "$VERIFY_E2E_CMD" "compose stack not up"
  else run . "$VERIFY_E2E_CMD" bash -c "$VERIFY_E2E_CMD"; fi
elif [ -n "${VERIFY_E2E_NA_REASON:-}" ]; then
  if [ ${#DIRS[@]} -eq 0 ] && [ -z "$COMPOSE_FILE_FOUND" ] && [ ! -d tests/e2e ]; then
    add_row "playwright e2e" "N/A ($VERIFY_E2E_NA_REASON)" "0s"
  else
    add_row "playwright e2e" "FAIL (N/A claim ineligible: application runtime, tests/e2e, or configured command)" "0s"
    FAILED=1
  fi
else
  add_row "playwright e2e (tests/e2e/)" "FAIL (no tests/e2e/ and no VERIFY_E2E_CMD; docs-only N/A requires VERIFY_E2E_NA_REASON and no application runtime)" "0s"
  FAILED=1
fi
if [ -n "${COMPOSE+x}" ]; then
  # Always tear down, even after a failed up or test.
  run . "docker compose down -v" "${COMPOSE[@]}" down -v --remove-orphans
fi

# Repo-wide security scans (never skipped; missing scanners mark INCOMPLETE by default)
# INCOMPLETE is distinct from PASS: a merge decision must not treat INCOMPLETE as passing.
if have gitleaks; then
  run . "gitleaks detect --no-git ." --required gitleaks detect --no-git --source . --redact --no-banner
else
  add_row "gitleaks" "INCOMPLETE (MISSING: gitleaks not installed; install to complete verification)" "0s"
  INCOMPLETE=1
  echo "Warning: gitleaks not installed. Verification is INCOMPLETE." >&2
  echo "  Install from: https://github.com/gitleaks/gitleaks/releases" >&2
  echo "  Download the binary to ~/.local/bin and add it to PATH." >&2
fi
# Semgrep free registry rules. p/ci works with metrics off (--config auto requires metrics on).
SEMGREP_CONFIG=${SEMGREP_CONFIG:-p/ci}
if have semgrep; then
  run . "semgrep scan --config $SEMGREP_CONFIG --error" --required semgrep scan --config "$SEMGREP_CONFIG" --error --quiet --metrics=off --disable-version-check
else
  add_row "semgrep" "INCOMPLETE (MISSING: semgrep not installed; install to complete verification)" "0s"
  INCOMPLETE=1
  echo "Warning: semgrep not installed. Verification is INCOMPLETE." >&2
  echo "  Install with: pip install semgrep (into ~/.local/bin or a venv)" >&2
  echo "  Requires Python 3.10+." >&2
fi

[ $DIRTY -eq 1 ] && FAILED=1

# Output block
REPO_NAME=$(basename "$(git config --get remote.origin.url 2>/dev/null || echo "$ROOT")" .git)
if [ $HAS_GIT -eq 1 ]; then
  BRANCH=$(git rev-parse --abbrev-ref HEAD)
  HEAD_SHA=$(git rev-parse HEAD)
else
  BRANCH="(no git)"
  HEAD_SHA="(no git)"
fi

cat <<OUT
## Local verification

- Repo: $REPO_NAME
- Branch: $BRANCH
- Head SHA: $HEAD_SHA
- Tree: $TREE
- Time: $(TZ=America/New_York date '+%Y-%m-%d %H:%M') America/New_York
- Directories: ${DIRS[*]:-(none detected)}

| Command | Result | Duration |
|---|---|---|
OUT
printf '%s\n' "${ROWS[@]}"
echo
if [ $FAILED -eq 1 ]; then
  echo "Overall: FAIL"
  exit 1
elif [ $INCOMPLETE -eq 1 ]; then
  echo "Overall: INCOMPLETE (missing dependency; not acceptable for merge)"
  exit 3
else
  echo "Overall: PASS"
  exit 0
fi

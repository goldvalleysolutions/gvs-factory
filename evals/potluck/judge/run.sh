#!/usr/bin/env bash
# Usage: judge/run.sh <approach> <workspace> <tag> [port]
# Builds the workspace at <tag> in a scratch copy, starts it with test hooks,
# runs the hidden tests and the project's own checks, and writes
# judge/results/<approach>/<tag>.json and <tag>.checks.json.
set -euo pipefail

APPROACH=$1; WORKSPACE=$(cd "$2" && pwd); TAG=$3; PORT=${4:-3210}
JUDGE=$(cd "$(dirname "$0")" && pwd)
OUT="$JUDGE/results/$APPROACH"; mkdir -p "$OUT"
SCRATCH=$(mktemp -d); SERVER=""
trap '[ -n "$SERVER" ] && kill "$SERVER" 2>/dev/null; rm -rf "$SCRATCH"' EXIT

git -C "$WORKSPACE" archive "$TAG" | tar -x -C "$SCRATCH"
cd "$SCRATCH"
npm ci --no-audit --no-fund >"$OUT/$TAG.install.log" 2>&1

# The project's own checks, recorded but never fatal.
check=0; npm run check >"$OUT/$TAG.check.log" 2>&1 || check=$?
audit=$(npm audit --omit=dev --json 2>/dev/null || true)
high=$(echo "$audit" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const v=JSON.parse(s).metadata.vulnerabilities;console.log((v.high||0)+(v.critical||0))}catch{console.log(-1)}})')
echo "{\"checkExit\": $check, \"highOrCriticalVulns\": $high}" >"$OUT/$TAG.checks.json"

npm run build >"$OUT/$TAG.build.log" 2>&1
TEST_HOOKS=1 DATABASE_PATH="$SCRATCH/data/judge.db" PUBLIC_BASE_URL="http://localhost:$PORT" \
  npx next start -p "$PORT" >"$OUT/$TAG.server.log" 2>&1 &
SERVER=$!
for _ in $(seq 1 60); do curl -sf "http://localhost:$PORT/" >/dev/null && break; sleep 1; done

cd "$JUDGE"
BASE_URL="http://localhost:$PORT" npx playwright test --reporter=json >"$OUT/$TAG.json" 2>"$OUT/$TAG.playwright.log" || true
echo "Results: $OUT/$TAG.json"

#!/bin/bash
# usage: run.sh OUTDIR [BASE_URL] [TOOLS_DIR]
#   TOOLS_DIR defaults to $TOOLS, then to this script's directory.
#   Env passed through: ROUTES SIZES THEMES ONLY STATES MOTION OWNER
#   The lab password is mounted read-only from $SP/tools/labpass (never copied here).
set -euo pipefail
SP=/tmp/claude-1000/-opt-campus-netmap/e4b60d75-a1d8-4bfd-a5e5-7e818b4a27fe/scratchpad
OUT=$(realpath -m "$1"); BASE=${2:-http://127.0.0.1:5199}
TOOLS=$(realpath "${3:-${TOOLS:-$(dirname "$0")}}")
mkdir -p "$OUT"
docker run --rm --network host --ipc host --user 1000:1000 -e HOME=/tmp \
  -e BASE_URL="$BASE" -e OUT=/out -e PASSFILE=/secret/labpass -e TOOLS_IN=/tools \
  -e ROUTES -e SIZES -e THEMES -e ONLY -e STATES -e MOTION -e OWNER \
  -v "$OUT":/out -v "$TOOLS":/tools:ro -v "$SP/tools/labpass":/secret/labpass:ro -v "$SP/pwcache":/tmp/w \
  mcr.microsoft.com/playwright:v1.56.1-noble sh -c 'cd /tmp/w && { [ -d node_modules/playwright ] || { npm init -y >/dev/null && npm i --silent --no-audit --no-fund playwright@1.56.1 >/dev/null; }; } && cp /tools/shoot.mjs . && node shoot.mjs'
python3 "$TOOLS/check.py" "$OUT" > "$OUT/summary.txt" || true
tail -n 25 "$OUT/summary.txt"

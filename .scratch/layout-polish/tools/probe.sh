#!/bin/bash
# usage: probe.sh SCRIPT.mjs [BASE_URL] [OUTDIR]
#   SCRIPT default-exports async (page, base, ctx) => result; it can write files to /out (OUTDIR).
#   Env MOTION THEME pass through. The lab password is mounted read-only, never copied.
set -euo pipefail
SP=/tmp/claude-1000/-opt-campus-netmap/e4b60d75-a1d8-4bfd-a5e5-7e818b4a27fe/scratchpad
TOOLS=$(realpath "$(dirname "$0")")
S=$(realpath "$1")
BASE=${2:-http://127.0.0.1:5200}
OUT=$(realpath -m "${3:-$SP/probe-out}")
mkdir -p "$OUT"
docker run --rm --network host --ipc host --user 1000:1000 -e HOME=/tmp \
  -e BASE_URL="$BASE" -e PASSFILE=/secret/labpass -e SCRIPT="/s/$(basename "$S")" -e MOTION -e THEME -e OUT=/out \
  -v "$OUT":/out -v "$(dirname "$S")":/s:ro -v "$TOOLS":/tools:ro -v "$SP/tools/labpass":/secret/labpass:ro -v "$SP/pwcache":/tmp/w \
  mcr.microsoft.com/playwright:v1.56.1-noble sh -c 'cd /tmp/w && cp /tools/probe.mjs ./probe-run.mjs && node probe-run.mjs'

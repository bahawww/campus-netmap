#!/bin/sh
# pakai: run.sh <skrip.mjs> <port> [outdir] [env...]
S=/tmp/claude-1000/-opt-campus-netmap/4bca7dc3-1675-42ed-b1e7-8dd08bf1c698/scratchpad
SCR=$1; PORT=$2; OUT=${3:-/tmp/claude-1000/uxout}; mkdir -p $OUT; shift 3 2>/dev/null
docker run --rm --network host --ipc host --user 1000:1000 -e HOME=/tmp -e BASE_URL=http://127.0.0.1:$PORT "$@" \
  -v $OUT:/out -v /opt/campus-netmap/.scratch/editor-ux/tools:/tools:ro -v /opt/campus-netmap/.scratch/layout-polish/tools:/lp:ro \
  -v $S/tools/labpass:/secret/labpass:ro -v $S/pwcache:/tmp/w \
  mcr.microsoft.com/playwright:v1.56.1-noble sh -c "cd /tmp/w && cp /tools/*.mjs . && node $SCR"

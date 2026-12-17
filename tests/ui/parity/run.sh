#!/bin/sh
# Bangun, jalankan server uji, ambil tangkapan Astryx vs src/ui di satu container Playwright.
# Pakai: docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -v $PWD:/w -w /w mcr.microsoft.com/playwright:v1.66.0-noble sh tests/ui/parity/run.sh
set -e
export E2E_USER=pw E2E_PASS=pw-parity-w4 E2E_PORT=5194 NETMAP_DEV_PAGES=1
[ -n "$SKIP_BUILD" ] || npx next build >/tmp/build.log 2>&1 || { tail -30 /tmp/build.log; exit 1; }
node e2e/serve.ts >/tmp/serve.log 2>&1 &
for i in $(seq 1 40); do curl -sf http://127.0.0.1:5194/login >/dev/null 2>&1 && break; sleep 1; done
BASE=http://127.0.0.1:5194 node tests/ui/parity/run.mjs
BASE=http://127.0.0.1:5194 node tests/ui/parity/keyboard.mjs

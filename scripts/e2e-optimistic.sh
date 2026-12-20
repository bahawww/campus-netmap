#!/usr/bin/env bash
# Tes optimistic UI (V1, O3-O8): pembungkus scripts/e2e-interact.sh dengan skrip e2e-optimistic.mjs.
# Container "campus-netmap-e2e-opt" di 127.0.0.1:5178 (bawaan), user admin sekali pakai, data sementara.
# Port 5173-5177 dan 3073-3075 ditolak. Penggunaan: scripts/e2e-optimistic.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
case "${E2E_PORT:-5178}" in
  5173|5174|5175|5176|5177|3073|3074|3075)
    echo "GAGAL: E2E_PORT ${E2E_PORT} dilarang (5173-5177 dan 3073-3075 dipakai instance lain)" >&2
    exit 1
    ;;
esac

export E2E_SCRIPT=e2e-optimistic.mjs E2E_ROLE=admin
export E2E_PORT="${E2E_PORT:-5178}"
export E2E_CONTAINER="${E2E_CONTAINER:-campus-netmap-e2e-opt}"
exec "$SCRIPT_DIR/e2e-interact.sh"

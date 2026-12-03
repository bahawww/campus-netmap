#!/usr/bin/env bash
# Gerbang kualitas UI (PLAN.md §9). Urutan: typecheck, lint, test (termasuk tests/palette.test.ts),
# grep warna mentah (ratchet: jumlah tidak boleh naik dari scripts/ui-gate.colors), lalu screenshot + axe
# lewat container Playwright sekali pakai (bukan dependensi proyek).
#
#   GATE_CRED_FILE=/path/di/luar/repo BASE_URL=http://127.0.0.1:5175 scripts/ui-gate.sh [OUT_DIR]
#
# GATE_CRED_FILE: dua baris, user lalu password (atau GATE_USER_FILE + GATE_PASS_FILE). Jangan pernah simpan di repo atau .scratch.
# AXE_BASELINE: report.json pembanding (default baseline 2026-11-28 di .scratch). Exit 0 LULUS, 2 RATCHET, 3 PARSIAL, 1 GAGAL.
# SKIP_BROWSER=1: hanya cek statis. SKIP_STATIC=1: lewati typecheck/lint/test (grep warna tetap jalan).
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=${1:-$(mktemp -d /tmp/ui-gate.XXXXXX)}
fail=0 ratchet=0
skipped=()
step() { printf '\n== %s\n' "$*"; }

mkdir -p "$OUT"
if [ "${SKIP_STATIC:-}" != 1 ]; then
step typecheck; npm run --silent typecheck || fail=1
step lint; npm run --silent lint || fail=1
step test; npm test > "$OUT/test.log" 2>&1 || fail=1
grep -E 'Test Files|Tests |FAIL|runs=|fail=' "$OUT/test.log" || true
# §9.1: build lewat Docker Node 22 (host bisa Node lain). Tag terpisah supaya tidak menimpa image deploy.
step 'docker build (Node 22) → campus-netmap:gate'
docker build -q -t campus-netmap:gate . > "$OUT/build.log" 2>&1 && echo ok || { tail -20 "$OUT/build.log"; fail=1; }
else
skipped+=(statis)
fi

step 'warna mentah (§9.3)'
# Allowlist: tokens.css (sumber token), mapPalette.ts (sumber peta), plan.ts (warna ruangan DB),
# basemap.ts (konversi style JSON), deviceIcons.ts (mask putih SDF), ui.ts (helper kontras textOn), themes/ (tema Astryx hasil generate = sumber token).
hex=$({ grep -rnE '#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl\(' src --include='*.ts' --include='*.tsx' --include='*.css' || true; } \
  | { grep -vE '^src/(themes/[^:]*|formwork/tokens\.css|mapPalette\.ts|plan\.ts|basemap\.ts|deviceIcons\.ts|ui\.ts):' || true; } | wc -l)
named=$({ grep -rnE '\b(slate|violet|purple|indigo|sky|amber|emerald|red|orange|blue|primary)-[0-9]{2,3}\b|dash-' src \
  --include='*.ts' --include='*.tsx' --include='*.css' || true; } | wc -l)
read -r base_hex base_named < scripts/ui-gate.colors
echo "hex/rgb/hsl: $hex (batas $base_hex) · kelas warna bernama/dash-: $named (batas $base_named)"
if [ "$hex" -gt "$base_hex" ] || [ "$named" -gt "$base_named" ]; then echo 'GAGAL: warna mentah bertambah'; fail=1; fi
if [ "$hex" -lt "$base_hex" ] || [ "$named" -lt "$base_named" ]; then echo "turun: perbarui scripts/ui-gate.colors ke '$hex $named'"; fi

if [ "${SKIP_BROWSER:-}" != 1 ]; then
  step "screenshot + axe → $OUT"
  : "${BASE_URL:?BASE_URL wajib}"
  if [ -n "${GATE_CRED_FILE:-}" ]; then
    GATE_USER=$(sed -n 1p "$GATE_CRED_FILE"); GATE_PASS=$(sed -n 2p "$GATE_CRED_FILE")
  else # satu file per nilai (format request_secret)
    GATE_USER=$(cat "${GATE_USER_FILE:?GATE_CRED_FILE atau GATE_USER_FILE+GATE_PASS_FILE wajib}"); GATE_PASS=$(cat "${GATE_PASS_FILE:?}")
  fi
  export GATE_USER GATE_PASS
  AXE_BASELINE=${AXE_BASELINE:-.scratch/ui-overhaul/baseline-2026-11-28/report.json}
  extra=()
  if [ -f "$AXE_BASELINE" ]; then extra=(-v "$(realpath "$AXE_BASELINE"):/baseline.json:ro" -e AXE_BASELINE=/baseline.json); fi
  # -e NAMA tanpa nilai: kredensial diambil dari env, tidak muncul di argumen proses.
  rc=0
  docker run --rm --network host --ipc host --user "$(id -u):$(id -g)" -e HOME=/tmp \
    -e BASE_URL -e GATE_USER -e GATE_PASS -e OUT=/out "${extra[@]}" \
    -v "$OUT:/out" -v "$PWD/scripts/ui-gate.mjs:/gate/ui-gate.mjs:ro" \
    mcr.microsoft.com/playwright:v1.56.1-noble \
    sh -c 'mkdir -p /tmp/w && cd /tmp/w && npm init -y >/dev/null && npm i --silent --no-audit --no-fund playwright@1.56.1 @axe-core/playwright@4.11.0 >/dev/null && cp /gate/ui-gate.mjs . && node ui-gate.mjs' \
    || rc=$?
  if [ "$rc" -eq 2 ]; then ratchet=1; elif [ "$rc" -ne 0 ]; then fail=1; fi
else
  skipped+=(browser)
fi

step hasil
if [ "$fail" -ne 0 ]; then echo 'GAGAL'; exit 1; fi
# Tidak ada regresi, tapi axe/halaman belum 0: bukan LULUS penuh.
if [ "$ratchet" -eq 1 ]; then echo 'RATCHET: tidak ada temuan baru, target §9.4/§9.5 belum 0'; exit 2; fi
if [ "${#skipped[@]}" -gt 0 ]; then IFS=', '; echo "PARSIAL (dilewati: ${skipped[*]})"; exit 3; fi
echo 'LULUS'

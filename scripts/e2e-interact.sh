#!/usr/bin/env bash
# Tes interaksi browser E2E (butir A6, pola scripts/ui-gate.sh): Playwright di container sekali pakai,
# BUKAN dependensi proyek. Bisa dijalankan terhadap commit/cabang MANA PUN tanpa mengubah kode produk.
#
# Penggunaan bawaan (membangun image dari checkout aktif, container unik "campus-netmap-e2e" port 5177,
# data di direktori sementara, user "e2e" kata sandi acak di /tmp mode 600, membersihkan semuanya di akhir;
# bila gagal, screenshot kegagalan dibiarkan dan path-nya dicetak):
#   scripts/e2e-interact.sh
#
# Menguji checkout/cabang lain (mis. worktree terpisah):
#   TARGET_DIR=/path/ke/checkout scripts/e2e-interact.sh
#
# Memakai server sekali pakai yang sudah berjalan (WAJIB selain port 5173-5176 dan 3073-3075):
#   GATE_CRED_FILE=/path/di/luar/repo BASE_URL=http://127.0.0.1:5177 scripts/e2e-interact.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
TARGET_DIR="$(cd "${TARGET_DIR:-$ROOT_DIR}" && pwd)"

CONTAINER_NAME="${E2E_CONTAINER:-campus-netmap-e2e}"
E2E_PORT="${E2E_PORT:-5177}"
# Skrip Playwright yang dijalankan (di scripts/); e2e-optimistic.sh memakai e2e-optimistic.mjs
SCRIPT_NAME="${E2E_SCRIPT:-e2e-interact.mjs}"
TARGET_USER=""
IMAGE_TAG="campus-netmap:e2e-$$"
MANAGED=0
BUILT=0
CONTAINER_ID=""
KEEP_OUT=0
DATA_DIR=""
CRED_FILE=""
OUT_DIR=""

url_port() {
  local u="$1" auth
  u="${u#*://}"
  auth="${u%%[/?#]*}"
  if [[ "$auth" =~ :([0-9]+)$ ]]; then
    echo "${BASH_REMATCH[1]}"
  fi
}

check_port() {
  local p="$1" label="$2"
  case "$p" in
    5173|5174|5175|5176|3073|3074|3075)
      echo "GAGAL: $label memakai port $p (3073=prod, 3074=beta, 3075=alpha, 5173-5175=port lama, 5176=f0 dilarang disentuh)" >&2
      exit 1
      ;;
  esac
}

# Tolak lebih dulu sebelum menyentuh Docker atau direktori sementara.
check_port "$E2E_PORT" "E2E_PORT"
if [ -n "${BASE_URL:-}" ]; then
  base_port="$(url_port "$BASE_URL")"
  if [ -n "$base_port" ]; then
    check_port "$base_port" "BASE_URL"
  fi
fi

# Hanya menghapus container yang dibuat run ini (ID dicatat saat docker run), tidak pernah berdasarkan nama.
cleanup() {
  if [ "$MANAGED" -eq 1 ] && [ -n "$CONTAINER_ID" ]; then
    docker rm -f "$CONTAINER_ID" >/dev/null 2>&1 || true
  fi
  if [ "$BUILT" -eq 1 ]; then
    docker rmi -f "$IMAGE_TAG" >/dev/null 2>&1 || true
  fi
  [ -n "$DATA_DIR" ] && rm -rf "$DATA_DIR"
  [ -n "$CRED_FILE" ] && rm -f "$CRED_FILE"
  if [ -n "$OUT_DIR" ] && [ "$KEEP_OUT" -eq 0 ]; then rm -rf "$OUT_DIR"; fi
  return 0
}
# INT/TERM hanya keluar; cleanup jalan sekali lewat trap EXIT.
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

step() { printf '\n== %s\n' "$*"; }

OUT_DIR="$(mktemp -d /tmp/campus-netmap-e2e-out.XXXXXX)"

if [ -n "${BASE_URL:-}" ]; then
  if [ -n "${GATE_CRED_FILE:-}" ]; then
    GATE_USER=$(sed -n 1p "$GATE_CRED_FILE")
    GATE_PASS=$(sed -n 2p "$GATE_CRED_FILE")
  elif [ -n "${GATE_USER_FILE:-}" ] && [ -n "${GATE_PASS_FILE:-}" ]; then
    GATE_USER=$(cat "$GATE_USER_FILE")
    GATE_PASS=$(cat "$GATE_PASS_FILE")
  else
    echo "GAGAL: bila BASE_URL diisi, GATE_CRED_FILE (atau GATE_USER_FILE + GATE_PASS_FILE) wajib diisi" >&2
    exit 1
  fi
else
  # Container milik run lain (berjalan atau berhenti) dibiarkan; run ini keluar tanpa menghapus apa pun.
  if [ -n "$(docker ps -aq --filter "name=^/${CONTAINER_NAME}$")" ]; then
    echo "GAGAL: container $CONTAINER_NAME sudah ada (run lain?); hentikan atau hapus manual bila yatim, lalu ulangi" >&2
    exit 1
  fi

  DATA_DIR="$(mktemp -d /tmp/campus-netmap-e2e-data.XXXXXX)"
  CRED_FILE="$(umask 077 && mktemp /tmp/campus-netmap-e2e-cred.XXXXXX)"
  chmod 600 "$CRED_FILE"
  GATE_USER="e2e"
  GATE_PASS="$(od -An -tx1 -N16 /dev/urandom | tr -d ' \n')"
  printf '%s\n%s\n' "$GATE_USER" "$GATE_PASS" > "$CRED_FILE"

  step "docker build → $IMAGE_TAG (dari $TARGET_DIR)"
  docker build -q -t "$IMAGE_TAG" "$TARGET_DIR" >/dev/null
  BUILT=1

  step "impor public/data + tambah pengguna e2e (server mati)"
  docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e NETMAP_DATA=/data \
    -v "$DATA_DIR:/data" "$IMAGE_TAG" \
    node server/cli.ts import public/data >/dev/null

  printf '%s\n' "$GATE_PASS" | docker run --rm -i --user "$(id -u):$(id -g)" -e HOME=/tmp -e NETMAP_DATA=/data \
    -v "$DATA_DIR:/data" "$IMAGE_TAG" \
    node server/cli.ts user add "$GATE_USER" "${E2E_ROLE:-editor}" >/dev/null

  if [ "$SCRIPT_NAME" = "e2e-optimistic.mjs" ]; then
    step "seed optimistic: pengguna viewer e2e-target, e2e-pass + 5 alarm terbuka"
    TARGET_USER="e2e-target"
    target_pass="$(od -An -tx1 -N16 /dev/urandom | tr -d ' \n')"
    printf '%s\n' "$target_pass" | docker run --rm -i --user "$(id -u):$(id -g)" -e HOME=/tmp -e NETMAP_DATA=/data \
      -v "$DATA_DIR:/data" "$IMAGE_TAG" \
      node server/cli.ts user add "$TARGET_USER" viewer >/dev/null
    PWD_USER="e2e-pass"
    PWD_PASS="$(od -An -tx1 -N16 /dev/urandom | tr -d ' \n')"
    printf '%s\n' "$PWD_PASS" | docker run --rm -i --user "$(id -u):$(id -g)" -e HOME=/tmp -e NETMAP_DATA=/data \
      -v "$DATA_DIR:/data" "$IMAGE_TAG" \
      node server/cli.ts user add "$PWD_USER" viewer >/dev/null
    # Alarm dibuat langsung di SQLite data sementara (sebelum server jalan); tidak menyentuh DB live
    docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e NETMAP_DATA=/data \
      -v "$DATA_DIR:/data" "$IMAGE_TAG" \
      node --input-type=module -e "import {DatabaseSync} from 'node:sqlite'; const d = new DatabaseSync('/data/netmap.db'); const s = d.prepare(\"INSERT INTO alarms (device,name,kind,opened,state,suppressed) VALUES ('e2e-alarm',?,'down',?,'open',0)\"); for (let i = 1; i <= 5; i++) s.run('E2E alarm ' + i, Date.now() - i * 1000)" >/dev/null
  fi

  step "mulai container sekali pakai $CONTAINER_NAME di 127.0.0.1:$E2E_PORT"
  CONTAINER_ID="$(docker run -d --name "$CONTAINER_NAME" --label "netmap.e2e.run=$$" --user "$(id -u):$(id -g)" -e HOME=/tmp \
    -e NETMAP_DATA=/data -p "127.0.0.1:${E2E_PORT}:3073" -v "$DATA_DIR:/data" \
    "$IMAGE_TAG")" || {
    # Container yang sudah terbentuk tapi gagal start hanya ditandai label run ini, jadi milik run lain aman.
    ids="$(docker ps -aq --filter "label=netmap.e2e.run=$$")"
    [ -n "$ids" ] && docker rm -f $ids >/dev/null 2>&1
    echo "GAGAL: tidak bisa membuat $CONTAINER_NAME (dipakai run lain atau port $E2E_PORT terpakai)" >&2
    exit 1
  }
  MANAGED=1

  BASE_URL="http://127.0.0.1:${E2E_PORT}"
  ready=0
  for _ in $(seq 1 40); do
    if docker exec "$CONTAINER_NAME" wget -qO- http://127.0.0.1:3073/healthz >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 0.5
  done
  if [ "$ready" -ne 1 ]; then
    echo "GAGAL: $CONTAINER_NAME tidak sehat setelah 20 detik" >&2
    docker logs "$CONTAINER_NAME" >&2 || true
    exit 1
  fi
fi

export BASE_URL GATE_USER GATE_PASS TARGET_USER PWD_USER PWD_PASS

step "jalankan Playwright ($BASE_URL)"
rc=0
docker run --rm --network host --ipc host --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -e BASE_URL -e GATE_USER -e GATE_PASS -e TARGET_USER -e PWD_USER -e PWD_PASS -e OUT=/out -e SEED_DIR=/seed \
  -v "$OUT_DIR:/out" \
  -v "$SCRIPT_DIR/$SCRIPT_NAME:/gate/$SCRIPT_NAME:ro" \
  -v "$TARGET_DIR/public/data:/seed:ro" \
  mcr.microsoft.com/playwright:v1.56.1-noble \
  sh -c "mkdir -p /tmp/w && cd /tmp/w && npm init -y >/dev/null && npm i --silent --no-audit --no-fund playwright@1.56.1 >/dev/null && cp /gate/$SCRIPT_NAME . && node $SCRIPT_NAME" \
  || rc=$?

if [ "$rc" -ne 0 ]; then
  echo "GAGAL (exit $rc)" >&2
  if compgen -G "$OUT_DIR/fail-*.png" >/dev/null; then
    KEEP_OUT=1
    for shot in "$OUT_DIR"/fail-*.png; do
      echo "Screenshot kegagalan: $shot" >&2
    done
  fi
  exit "$rc"
fi
echo "LULUS"

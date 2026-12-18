#!/usr/bin/env bash
# Pixel-parity harness: bangun <baseRef> dan pohon kerja sekarang, sajikan keduanya dari salinan DB demo yang sama,
# rekam/putar ulang API + jam palsu, ambil tangkapan layar, hitung piksel beda, tulis tabel + PNG selisih.
#
# Pakai:   scripts/parity/run.sh <baseRef> <outDir> [route ...]
#   contoh: scripts/parity/run.sh fd82903d /tmp/parity-out /alarm /perangkat
#   route bawaan: / /digital-twin /perangkat /alarm /laporan /akses /pemantauan /akun
# Hasil:   <outDir>/table.md (rute x viewport x tema -> piksel), <outDir>/diff/*.png (pasangan terbaik, merah = beda), <outDir>/shots/*.png
# Env:     REPEATS=2    ulangan per sisi; angka = MINIMUM atas semua pasangan base-vs-new (derau tak stabil tersaring);
#                       tabel juga memuat derau base-vs-base dan new-vs-new (maksimum) sebagai lantai derau
#          HOOKS=berkas  modul CommonJS: module.exports = { states: [{ name, route, async run(page) {...} }] }
#                       tiap state = tangkapan ekstra "<route>~<name>" (panel terbuka, dialog, dll.) setelah goto + run(page)
#          SKIP_BUILD_NEW=1  pakai .next yang sudah ada di pohon sekarang
#          NM_SRC=...    node_modules sumber hardlink (bawaan /opt/campus-netmap/.worktrees/next-tailwind/node_modules)
#          KEEP=1        jangan bersihkan container/worktree (debug)
# Syarat:  docker (node:22, mcr.microsoft.com/playwright:v1.66.0-noble), git. Tanpa port host: tiap run punya network + nama unik.
# Lintasan: 0 piksel = paritas. Angka kecil stabil (mis. tepi anti-alias) perlu dijelaskan; lihat diff/*.png.
set -euo pipefail
BASE_REF=${1:?pakai: run.sh <baseRef> <outDir> [route ...]}; OUT=$(mkdir -p "${2:?outDir}" && cd "$2" && pwd); shift 2
ROUTES=("$@"); [ ${#ROUTES[@]} -gt 0 ] || ROUTES=(/ /digital-twin /perangkat /alarm /laporan /akses /pemantauan /akun)
REPEATS=${REPEATS:-2}; NM_SRC=${NM_SRC:-/opt/campus-netmap/.worktrees/next-tailwind/node_modules}
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(git -C "$HERE" rev-parse --show-toplevel)
ID="parity-$(date +%s)-$$"; NET=$ID; BASEWT="$(dirname "$ROOT")/$ID-base"; DATA=$(mktemp -d); U=$(id -u):$(id -g)
USERN=pxadmin; PASSW="px-$RANDOM$RANDOM$RANDOM"
NODE="docker run --rm -u $U -e HOME=/tmp"; PW=mcr.microsoft.com/playwright:v1.66.0-noble
cleanup() {
  [ "${KEEP:-}" = 1 ] && { echo "KEEP=1: $ID ($BASEWT, $DATA) dibiarkan"; return; }
  docker rm -f "$ID-base" "$ID-new" >/dev/null 2>&1 || true; docker network rm "$NET" >/dev/null 2>&1 || true
  git -C "$ROOT" worktree remove --force "$BASEWT" >/dev/null 2>&1 || true; rm -rf "$DATA"
}
trap cleanup EXIT

echo "[1/5] worktree base $BASE_REF"
git -C "$ROOT" worktree add --detach "$BASEWT" "$BASE_REF" >/dev/null
cp -al "$NM_SRC" "$BASEWT/node_modules"
echo "[2/5] build"
build() { $NODE -v "$1":/w -w /w node:22 npx next build >"$OUT/build-$2.log" 2>&1 || { echo "build $2 gagal, lihat $OUT/build-$2.log"; return 1; }; }
build "$BASEWT" base & P1=$!
if [ "${SKIP_BUILD_NEW:-}" = 1 ]; then P2=; else build "$ROOT" new & P2=$!; fi
wait $P1; [ -z "${P2:-}" ] || wait $P2

echo "[3/5] server (DB demo disalin sekali, sama untuk kedua sisi)"
docker network create "$NET" >/dev/null; mkdir -p "$DATA/seed" "$DATA/base" "$DATA/new"
serve() { # name worktree datadir
  docker run -d --name "$1" --network "$NET" -u $U -e HOME=/tmp -e NODE_ENV=production -e NETMAP_DATA=/nd -e PORT=5173 \
    -e NETMAP_USER=$USERN -e NETMAP_PASS="$PASSW" -v "$2":/w -v "$3":/nd -w /w node:22 node --disable-warning=ExperimentalWarning server/index.ts >/dev/null; }
wait_up() { for _ in $(seq 60); do docker exec "$1" node -e "fetch('http://127.0.0.1:5173/login').then(()=>process.exit(0),()=>process.exit(1))" 2>/dev/null && return 0; sleep 1; done; echo "server $1 tak naik"; docker logs "$1" | tail -5; return 1; }
serve "$ID-base" "$BASEWT" "$DATA/seed"; wait_up "$ID-base"; sleep 3
docker stop "$ID-base" >/dev/null; docker rm "$ID-base" >/dev/null
cp -r "$DATA/seed/." "$DATA/base/"; cp -r "$DATA/seed/." "$DATA/new/"
serve "$ID-base" "$BASEWT" "$DATA/base"; serve "$ID-new" "$ROOT" "$DATA/new"; wait_up "$ID-base"; wait_up "$ID-new"

echo "[4/5] tangkapan (REPEATS=$REPEATS)"
mkdir -p "$OUT/shots" "$OUT/diff"; rm -f "$OUT"/shots/* "$OUT"/diff/* "$OUT/api.json"
shoot() { # server tag rec
  docker run --rm --network "$NET" -u $U -e HOME=/tmp -e NODE_PATH=/w/node_modules -e REC=$3 -e HOST="http://$1:5173" -e TAG=$2 \
    -e USERN=$USERN -e PASSW="$PASSW" -e ROUTES="${ROUTES[*]}" -e HOOKS="${HOOKS:+/hooks.cjs}" \
    -v "$ROOT":/w:ro -v "$HERE":/p:ro -v "$OUT":/o ${HOOKS:+-v "$(readlink -f "$HOOKS")":/hooks.cjs:ro} -w /p $PW node shoot.cjs; }
for i in $(seq "$REPEATS"); do
  shoot "$ID-base" "b$i" $([ "$i" = 1 ] && echo 1 || echo 0)   # base ulangan 1 merekam API, sisanya memutar ulang
  shoot "$ID-new" "n$i" 0
done
echo "[5/5] bandingkan"
$NODE -e NODE_PATH=/w/node_modules -e REPEATS="$REPEATS" -v "$ROOT":/w:ro -v "$HERE":/p:ro -v "$OUT":/o -w /p node:22 node compare.cjs
echo; cat "$OUT/table.md"

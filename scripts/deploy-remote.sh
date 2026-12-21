#!/usr/bin/env bash
# Deploy campus-netmap di VPS. Dijalankan lewat SSH oleh .github/workflows/deploy.yml
# (ssh ... "bash -s -- <argumen>" < scripts/deploy-remote.sh), atau manual di VPS.
#
# Urutan: siapkan image -> backup (node server/cli.ts backup) -> stop container lama -> salin database (predeploy)
#         -> container lama diganti nama jadi <nama>-prev-<tag> -> jalankan container baru -> cek /healthz
#         -> gagal: container baru disimpan sebagai <nama>-failed-<tag>-<waktu>, container lama dikembalikan.
#
# Argumen (semua wajib, urut):
#   1 SUMBER     build-on-vps | registry
#   2 SHA        commit 40 karakter yang dideploy
#   3 CONTAINER  nama container, mis. campus-netmap-alpha
#   4 PORT       port host yang dipetakan ke 3073 di container, mis. 3075
#   5 APP_DIR    folder clone repo di VPS (dipakai build-on-vps), mis. /opt/campus-netmap
#   6 DATA_DIR   folder data (volume /data), mis. /opt/campus-netmap-formwork-data
#   7 IMAGE_REF  (hanya registry) image lengkap, mis. ghcr.io/<pemilik>/campus-netmap:sha-<sha>
#   8 ENV_FILE   (opsional) file env di VPS untuk docker run --env-file; "-" = tidak ada
set -Eeuo pipefail

die() { echo "GAGAL: $*" >&2; exit 1; }
log() { echo "==> $*"; }

[ $# -ge 6 ] || die "argumen kurang. Pakai: deploy-remote.sh SUMBER SHA CONTAINER PORT APP_DIR DATA_DIR [IMAGE_REF] [ENV_FILE]"
SOURCE=$1 SHA=$2 C=$3 PORT=$4 APP_DIR=$5 DATA_DIR=$6 IMAGE_REF=${7:--} ENV_FILE=${8:--}

# ---- Validasi (nilai masuk ke perintah shell)
[[ $SOURCE =~ ^(build-on-vps|registry)$ ]] || die "SUMBER harus build-on-vps atau registry"
[[ $SHA =~ ^[0-9a-f]{40}$ ]] || die "SHA harus 40 karakter hex"
[[ $C =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$ ]] || die "nama container tidak sah"
[[ $PORT =~ ^[0-9]{2,5}$ ]] && [ "$PORT" -ge 1024 ] && [ "$PORT" -le 65535 ] || die "PORT harus 1024-65535"
for d in "$APP_DIR" "$DATA_DIR"; do
  [[ $d =~ ^/[A-Za-z0-9._/-]+$ && $d != *..* ]] || die "path tidak sah: $d"
done
[ -d "$DATA_DIR" ] || die "folder data $DATA_DIR tidak ada (deploy pertama: buat dulu dan beri izin untuk uid 1000)"
if [ "$SOURCE" = registry ]; then
  [[ $IMAGE_REF =~ ^[a-z0-9.-]+(:[0-9]+)?/[a-z0-9._/-]+:[A-Za-z0-9._-]+$ ]] || die "IMAGE_REF tidak sah"
fi
if [ "$ENV_FILE" != - ]; then
  [[ $ENV_FILE =~ ^/[A-Za-z0-9._/-]+$ && $ENV_FILE != *..* ]] || die "ENV_FILE tidak sah"
  [ -f "$ENV_FILE" ] || die "ENV_FILE $ENV_FILE tidak ada"
fi
command -v docker >/dev/null || die "docker tidak ada di VPS"

SHORT=${SHA:0:7}
TS=$(date -u +%Y%m%d-%H%M%S)
IMAGE="campus-netmap:alpha-$SHORT"
HEALTH_URL="http://127.0.0.1:$PORT/healthz"
health() { if command -v curl >/dev/null; then curl -fsS --max-time 3 "$HEALTH_URL"; else wget -qO- -T 3 "$HEALTH_URL"; fi; }
wait_healthy() { # $1 = nama container
  for _ in $(seq 1 45); do
    [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = true ] || return 1
    if out=$(health 2>/dev/null); then echo "healthz: $out"; return 0; fi
    sleep 2
  done
  return 1
}
exists() { docker container inspect "$1" >/dev/null 2>&1; }

# ---- 1. Siapkan image
if [ "$SOURCE" = build-on-vps ]; then
  [ -d "$APP_DIR/.git" ] || die "$APP_DIR bukan clone git"
  log "Ambil commit $SHORT dari origin di $APP_DIR (working tree tidak diubah)"
  git -C "$APP_DIR" fetch --quiet origin "$SHA" || git -C "$APP_DIR" fetch --quiet origin
  git -C "$APP_DIR" cat-file -e "$SHA^{commit}" || die "commit $SHA tidak ditemukan di origin"
  if docker image inspect "$IMAGE" >/dev/null 2>&1; then
    log "Image $IMAGE sudah ada, dipakai ulang"
  else
    log "Build image $IMAGE dari git archive $SHORT"
    git -C "$APP_DIR" archive --format=tar "$SHA" | docker build -t "$IMAGE" -
  fi
else
  log "Pull image $IMAGE_REF"
  docker pull "$IMAGE_REF"
  docker tag "$IMAGE_REF" "$IMAGE"
fi

# ---- 2. Backup dulu (wajib bila container lama ada)
OLD_RUNNING=false
if exists "$C"; then
  OLD_IMAGE=$(docker inspect -f '{{.Config.Image}}' "$C")
  OLD_TAG=${OLD_IMAGE##*:}; OLD_TAG=${OLD_TAG#alpha-}; [[ $OLD_TAG =~ ^[A-Za-z0-9._-]+$ ]] || OLD_TAG=$(docker inspect -f '{{.Id}}' "$C" | cut -c1-12)
  log "Container lama: $C (image $OLD_IMAGE)"
  if [ "$(docker inspect -f '{{.State.Running}}' "$C")" = true ]; then
    OLD_RUNNING=true
    log "Backup: node server/cli.ts backup"
    docker exec "$C" node server/cli.ts backup || die "backup gagal, deploy dibatalkan (container lama tetap jalan)"
  else
    log "Container lama tidak jalan, backup harian dilewati (salinan predeploy tetap dibuat)"
  fi
else
  OLD_IMAGE="" OLD_TAG=""
  log "Belum ada container $C (deploy pertama)"
fi

# ---- 3. Stop container lama, salin database selagi diam
if [ -n "$OLD_IMAGE" ]; then
  [ "$OLD_RUNNING" = true ] && { log "Stop $C"; docker stop -t 30 "$C" >/dev/null; }
fi
log "Salinan predeploy database ke $DATA_DIR/backup/predeploy-$TS/"
docker run --rm --user node --entrypoint sh -e TS="$TS" -v "$DATA_DIR:/data" "$IMAGE" -c '
  set -e
  d=/data/backup/predeploy-$TS
  mkdir -p "$d"
  for f in /data/netmap.db /data/netmap.db-wal /data/netmap.db-shm; do [ -f "$f" ] && cp -p "$f" "$d/"; done
  ls "$d"
  # simpan 5 salinan predeploy terakhir
  ls -1d /data/backup/predeploy-* 2>/dev/null | sort -r | tail -n +6 | while read -r old; do rm -rf "$old"; done
' || { [ "$OLD_RUNNING" = true ] && docker start "$C" >/dev/null; die "salinan predeploy gagal, container lama dinyalakan lagi"; }

# ---- 4. Ganti nama container lama (untuk rollback)
PREV=""
if [ -n "$OLD_IMAGE" ]; then
  PREV="$C-prev-$OLD_TAG"
  exists "$PREV" && PREV="$PREV-$TS"
  docker rename "$C" "$PREV"
  log "Container lama disimpan sebagai $PREV (stop)"
fi

# ---- 5. Jalankan container baru (konfigurasi sama dengan deploy manual sebelumnya)
RUN_ARGS=(-d --name "$C" --restart unless-stopped -p "$PORT:3073" -v "$DATA_DIR:/data" --network bridge
  --log-driver json-file --log-opt max-size=10m --log-opt max-file=3)
[ "$ENV_FILE" != - ] && RUN_ARGS+=(--env-file "$ENV_FILE")
log "Jalankan $C dari $IMAGE"
docker run "${RUN_ARGS[@]}" "$IMAGE" >/dev/null || true

# ---- 6. Cek health, rollback bila gagal
if wait_healthy "$C"; then
  log "Deploy $SHORT sehat. Rollback tersedia: ${PREV:-tidak ada (deploy pertama)}"
  exit 0
fi

echo "!! Health gagal untuk $IMAGE. Log terakhir:" >&2
docker logs --tail 80 "$C" >&2 || true
FAILED="$C-failed-$SHORT-$TS"
if exists "$C"; then docker stop -t 10 "$C" >/dev/null 2>&1 || true; docker rename "$C" "$FAILED"; fi
log "Container gagal disimpan sebagai $FAILED (stop)"
if [ -n "$PREV" ]; then
  log "Rollback: $PREV -> $C"
  docker rename "$PREV" "$C"
  docker start "$C" >/dev/null
  if wait_healthy "$C"; then
    die "deploy $SHORT gagal health, ROLLBACK BERHASIL ke $OLD_IMAGE"
  fi
  docker logs --tail 80 "$C" >&2 || true
  die "deploy $SHORT gagal DAN rollback tidak sehat. Lihat docs/deploy.md bagian pemulihan (salinan database: $DATA_DIR/backup/predeploy-$TS/)"
fi
die "deploy $SHORT gagal health dan tidak ada container lama untuk rollback"

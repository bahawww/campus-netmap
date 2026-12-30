# Deploy ke VPS

TL;DR: deploy hanya manual lewat GitHub Actions: tab Actions, pilih **Deploy (manual)**, klik **Run workflow**. Workflow masuk ke VPS lewat SSH, membuat backup, mengganti container, lalu mengecek `/healthz`. Bila health gagal, container lama otomatis dinyalakan lagi. Alamat VPS dan kunci SSH hanya disimpan di GitHub Secrets.

## Isi image

Image dibangun dari `Dockerfile` dan memakai `next build` (lewat `npx next build`, sama dengan skrip `build`):

- Stage build: `npm ci`, lalu `next build` menghasilkan `.next/`. `.next/cache` dibuang sebelum disalin ke stage run.
- Stage build mengompilasi helper ICMP `scripts/icmp-sweep.c`; stage run menyalin binernya ke `/usr/local/bin/icmp-sweep`. User `node` memakai soket ICMP datagram (`ping_group_range` Docker bawaan). Tidak ada paket host dan tidak ada `--cap-add`.
- Stage run: dependency runtime saja (paket UI, SWC, sharp, dan playwright dihapus dari `node_modules`), `.next/` tanpa cache, `server/`, `public/`, helper `icmp-sweep`, dan `scripts/probe.mjs` serta `scripts/stair-data-fix.mjs`.
- `next.config.ts` tidak ikut ke runtime. Config `.ts` memaksa SWC, dan binernya sengaja tidak dibawa ke image. Alasan dan batasannya ada di komentar `Dockerfile`.
- `/app/.next` dimiliki user `node`, karena Next menulis cache prerender di sana saat runtime.

## Sebelum deploy pertama

### 1. Isi GitHub Secrets

Buka repo, **Settings > Secrets and variables > Actions**. Isi di tab **Secrets** (secret repo), atau di environment `alpha` (**Settings > Environments > alpha**). Environment `alpha` dibuat otomatis saat workflow pertama jalan.

| Secret | Wajib | Isi |
|---|---|---|
| `VPS_HOST` | ya | Hostname atau IP VPS |
| `VPS_USER` | ya | User SSH di VPS. User ini harus bisa menjalankan `docker` (anggota grup `docker`) dan membaca folder repo. |
| `VPS_SSH_KEY` | ya | Kunci privat SSH khusus deploy (isi file, termasuk baris `-----BEGIN` dan `-----END`) |
| `VPS_KNOWN_HOSTS` | ya | Sidik jari host VPS, hasil `ssh-keyscan` (lihat langkah 2) |
| `VPS_PORT` | tidak | Port SSH. Kosong = 22. |

Workflow menolak jalan bila salah satu secret wajib kosong. Koneksi SSH memakai `StrictHostKeyChecking yes`, jadi host yang tidak cocok dengan `VPS_KNOWN_HOSTS` ditolak.

### 2. Buat kunci deploy

Di laptop kamu (bukan di VPS):

```bash
ssh-keygen -t ed25519 -N '' -C 'github-deploy campus-netmap' -f ./deploy_key
```

- Isi `deploy_key.pub` ditambahkan ke `~/.ssh/authorized_keys` milik `VPS_USER` di VPS.
- Isi `deploy_key` (privat) ditempel ke secret `VPS_SSH_KEY`. Setelah itu hapus file lokalnya.

Ambil sidik jari host, lalu cocokkan dengan VPS sebelum ditempel ke `VPS_KNOWN_HOSTS`:

```bash
ssh-keyscan -p <port-ssh> <host-vps> 2>/dev/null
# bandingkan dengan output perintah ini di VPS:
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

Saran: batasi kunci deploy di `authorized_keys` dengan `from="..."` bila IP runner kamu tetap, atau pakai user khusus deploy.

### 3. Pilih cara VPS mendapat image

Saat ini belum ada registry image. Workflow punya dua pilihan (input `image_source`):

| Pilihan | Cara kerja | Perlu apa |
|---|---|---|
| `build-on-vps` (bawaan) | VPS `git fetch` commit yang dipilih di `app_dir`, lalu `git archive <sha> \| docker build`. Working tree di VPS tidak diubah. Image diberi tag `campus-netmap:alpha-<7 huruf sha>`, sama dengan pola deploy manual sebelumnya. | Clone repo di `app_dir` dengan akses baca ke GitHub (sudah ada di `/opt/campus-netmap`). VPS perlu internet untuk `npm ci` saat build. |
| `ghcr` | GitHub Actions build image dan push ke `ghcr.io/<pemilik>/campus-netmap:sha-<sha>`. VPS `docker pull`. Login GHCR di VPS memakai token sementara milik job, lalu logout lagi. | Tidak ada secret tambahan. Image diberi label sumber repo ini, jadi token job biasanya cukup untuk pull. Bila pull ditolak, buka pengaturan package di GitHub dan beri repo ini akses baca. |

Mulai dengan `build-on-vps`. Pindah ke `ghcr` bila build di VPS terlalu lama atau VPS kekurangan RAM.

### 4. Deploy ke folder data kosong

Server berhenti saat start bila database belum punya pengguna. Untuk deploy pertama ke `data_dir` kosong, buat file env di VPS (izin 600) berisi `NETMAP_USER=...` dan `NETMAP_PASS=...`, lalu isi input `env_file` dengan path file itu. Deploy ke folder data yang sudah ada tidak butuh ini.

### 5. Opsional: persetujuan sebelum deploy

Di **Settings > Environments > alpha**, aktifkan **Required reviewers**. Setiap deploy lalu menunggu klik setuju.

## Menjalankan deploy

Actions > **Deploy (manual)** > **Run workflow**. Input:

| Input | Bawaan | Arti |
|---|---|---|
| `ref` | `alpha` | Branch, tag, atau commit. Workflow mengubahnya jadi SHA tetap. |
| `image_source` | `build-on-vps` | Lihat tabel di atas |
| `container` | `campus-netmap-alpha` | Nama container |
| `host_port` | `3075` | Port host ke port 3073 di container |
| `app_dir` | `/opt/campus-netmap` | Clone repo di VPS |
| `data_dir` | `/opt/campus-netmap-formwork-data` | Volume `/data` |
| `env_file` | kosong | File env di VPS untuk `docker run --env-file`, mis. bila perlu `NETMAP_SLA_TARGET` |

Semua input dicek formatnya dulu (huruf, angka, `/`, `.`, `-`, `_`). Nilai lain ditolak.

## Yang terjadi di VPS

Skrip: `scripts/deploy-remote.sh` (dikirim lewat SSH, tidak disimpan di VPS).

1. Siapkan image (build di VPS atau pull dari GHCR).
2. Backup: `docker exec <container> node server/cli.ts backup`. Hasil: `<data_dir>/backup/netmap-YYYYMMDD.db`. Bila backup hari ini sudah ada, perintah ini melewati dan mencetak "Backup hari ini sudah ada". Bila backup gagal, deploy berhenti dan container lama tetap jalan.
3. Stop container lama.
4. Salin `netmap.db` (dan `-wal`, `-shm` bila ada) ke `<data_dir>/backup/predeploy-<waktu UTC>/`. Disimpan 5 salinan terakhir.
5. Ganti nama container lama jadi `<container>-prev-<tag lama>`. Container ini tidak dihapus.
6. Jalankan container baru dengan pengaturan yang sama seperti deploy manual: `-p <port>:3073`, `-v <data_dir>:/data`, `--restart unless-stopped`, network `bridge`, log `json-file` 10 MB x 3, env bawaan image.
7. Cek `http://127.0.0.1:<port>/healthz` sampai 90 detik.
8. Health gagal: log 80 baris terakhir dicetak, container baru di-stop dan diberi nama `<container>-failed-<sha>-<waktu>`, container lama dikembalikan ke nama aslinya lalu dinyalakan dan dicek lagi. Workflow tetap ditandai gagal.

## Rollback manual

Bila deploy sehat tapi ada bug, kembalikan ke container sebelumnya di VPS:

```bash
docker ps -a --filter name=campus-netmap-alpha   # lihat nama -prev- yang ada
docker stop campus-netmap-alpha
docker rename campus-netmap-alpha campus-netmap-alpha-bad-$(date +%s)
docker rename campus-netmap-alpha-prev-<tag> campus-netmap-alpha
docker start campus-netmap-alpha
curl -fsS http://127.0.0.1:3075/healthz
```

Cara lain: jalankan workflow lagi dengan `ref` = commit lama.

## Pemulihan database

Pakai ini hanya bila versi baru merusak data atau versi lama tidak bisa membaca database lagi.

```bash
docker stop campus-netmap-alpha
ls /opt/campus-netmap-formwork-data/backup/          # pilih predeploy-<waktu> atau netmap-YYYYMMDD.db
cd /opt/campus-netmap-formwork-data
mkdir -p rusak-$(date +%s) && mv netmap.db* rusak-*/   # simpan yang lama, jangan dihapus
cp -p backup/predeploy-<waktu>/netmap.db* .          # atau: cp -p backup/netmap-YYYYMMDD.db netmap.db
docker start campus-netmap-alpha
```

Perubahan peta setelah waktu salinan itu hilang. Cek dulu daftar versi di editor (Data & riwayat) sebelum memulihkan.

## Membersihkan

Container `-prev-` dan `-failed-` serta image lama tidak dihapus otomatis. Hapus sendiri bila sudah yakin:

```bash
docker ps -a --filter name=campus-netmap-alpha- --format '{{.Names}}  {{.Image}}  {{.Status}}'
docker rm <nama>
docker image ls campus-netmap
docker image rm campus-netmap:alpha-<tag>
```

## Keamanan

- Host, user, port, dan kunci hanya dari GitHub Secrets. Tidak ada di repo.
- Kunci SSH ditulis ke folder sementara runner dengan izin 600 dan dihapus di akhir job, juga saat gagal.
- Input workflow tidak pernah disisipkan langsung ke skrip. Semua lewat variabel env dan dicek formatnya.
- Workflow ini hanya jalan bila diklik manual (`workflow_dispatch`). Push dan PR tidak pernah memicu deploy.

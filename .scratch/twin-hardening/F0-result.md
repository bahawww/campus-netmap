# Hasil Pengukuran Baseline 3D (F0)

Diukur pada `origin/beta` (`dee737e`), tanpa perubahan kode produk, menggunakan salinan DB `campus-netmap-beta` di container sekali pakai `campus-netmap-f0` (port `5176`) dan Playwright `mcr.microsoft.com/playwright:v1.56.1-noble`.

> [!WARNING]
> **Batas keabsahan SwiftShader (`ANGLE Vulkan SwiftShader 1.3.0`):** angka dari Chromium headless hanya sah untuk **jumlah draw call** dan **jumlah frame yang digambar**. Waktu render/FPS dan durasi CPU di bawah SwiftShader **bukan** ukuran kinerja GPU asli (lihat `PLAN.md` bagian 7, butir `G1` dan `G2`).

## 1. Jumlah Perangkat dan Link yang Tampil

| Cakupan | Gedung | Perangkat | Link | Keterangan |
|---|---|---|---|---|
| Seluruh kampus (`/api/twin/*`) | 8 | 28 | 26 | Semua 26 link aktif digambar `cables-3d` saat mode `terurai` (`cables3d.ts:97-101`) |
| Gedung terpadat: **SB** (`r-mv3gehr6ul38`, 2 lantai) | 1 | 11 | 12 | 11 perangkat di gedung; 12 link menyentuh gedung SB (termasuk backbone) |

## 2. Frame saat Kamera Diam

| Skenario | Durasi diam | Frame digambar | `rAF` total | Poll teramati | Catatan |
|---|---:|---:|---:|---|---|
| 2D, kabel disembunyikan (`3d=0&lnk=0`) | 2 dtk | **0** | 0 | 0 | Settle 3,5 dtk sebelum reset |
| 2D, kabel tampil (`3d=0&lnk=1`) | 2 dtk | **0** | 0 | 0 | Settle 3,5 dtk sebelum reset |
| 3D, kabel tampil (`3d=1&lnk=1`) | **12 dtk** | **0** | 0 | 0 | Lihat catatan poll di bawah |
| 3D, kabel disembunyikan lewat UI (`Kabel` off) | 5 dtk | **0** | 0 | 0 | Settle 3 dtk setelah klik checkbox `Kabel` |
| 3D, jejak kabel aktif (`tr=c:l-mv3z8u4sd4j`) | 5 dtk | **21** | 21 | 0 | Loop `triggerRepaint()` disengaja (`cables3d.ts:419`); ~4–7 fps di SwiftShader (21–36 frame/5 dtk) |

**Catatan poll 10 detik vs 30 detik:** pada build baku (`METRICS_SOURCE=dummy`), `mirrorToMap()` menyetel `liveOverride.on = true` (`src/metrics/client.ts:48`) sehingga poll 10 detik `/api/status` (`src/live.ts:50`) dimatikan dan diganti poll `/api/twin/*` tiap **30 detik** (`POLL_MS = 30_000`, `src/metrics/client.ts:8,59`). Baik `live.ts:63` maupun `metrics/client.ts:51` mempertahankan referensi `stable` bila status perangkat tidak berubah, sehingga poll yang statusnya tetap tidak memicu `setDevices` maupun `triggerRepaint()`.

## 3. Draw Call per Frame

Pengukuran satu frame tunggal saat diam dilakukan lewat perubahan ukuran viewport `1441×900 → 1440×900` yang memicu satu `map.resize()` (sehingga draw call sinkron tercetak persis untuk 1 frame), dan dicocokkan dengan angka `rAF` saat jejak aktif / mouse move.

| Mode & Tampilan | Total draw call / frame | `arrays` | `elements` | `instanced` | Selisih kabel |
|---|---:|---:|---:|---:|---|
| 2D (`z=19.2, p=0`), kabel sembunyi | **108** | 0 | 108 | 0 | — |
| 2D (`z=19.2, p=0`), kabel tampil | **118** | 0 | 118 | 0 | +10 (layer 2D link/casing/riser/label) |
| 3D gedung SB (`z=19.2, p=55, br=20`), kabel sembunyi | **599** | 5 | 586 | 8 | — |
| 3D gedung SB (`z=19.2, p=55, br=20`), kabel tampil | **625** | 5 | 612 | 8 | **+26** (**4,16%** dari 625) |
| 3D gedung SB (`z=19.2, p=55, br=20`), jejak kabel aktif | **625** | 5 | 612 | 8 | **+26** (konsisten di seluruh 21–36 frame) |
| 3D overview kampus (`z < LOD_ZOOM 17.5`), kabel sembunyi | **808** | 0 | 808 | 0 | `twin-3d` nonaktif (`twin3dScene.ts:324`) |
| 3D overview kampus (`z < LOD_ZOOM 17.5`), kabel tampil | **834** | 0 | 834 | 0 | **+26** (**3,12%** dari 834) |

Rincian kontributor di tampilan gedung 3D (`625` draw call):
- **Kabel 3D (`cables-3d`):** tepat **26** draw call (`drawElements`), yaitu 1 per link kampus (`4,16%`).
- **Gedung & perangkat 3D (`twin-3d`):** ~**16** draw call (`5 arrays` garis tepi/panduan + `8 instanced` untuk body/LED/bayangan/garis tebal + ~3 `elements` pelat/dinding/anak tangga, ~`2,6%`).
- **Peta dasar + layer MapLibre (`p=55`):** sisanya ~**583** draw call (**~93,3%**). Perbandingan 2D (`p=0`: `108`) ke 3D overview (`p=55`: `808`) menunjukkan sudut miring `pitch=55` memperbanyak tile dan geometri peta dasar yang tergambar.

## 4. Waktu `mousemove` / Pick Kabel di 3D

Diukur dengan 120 langkah `page.mouse.move` melingkari tengah kanvas 3D gedung SB (`z=19.2, p=55, br=20`) pada listener `mousemove` MapLibre (`DIV.maplibregl-canvas-container...` yang menjalankan `MapView.onMouseMove`, termasuk `twin3d.pick` dan `pickCable`).

| Kondisi | Jumlah event | Min (ms) | p50 / Median (ms) | Mean (ms) | p95 (ms) | Max (ms) | Frame tergambar |
|---|---:|---:|---:|---:|---:|---:|---:|
| 3D kabel tampil (`lnk=1`) | 120 | 0,7 | **1,1** | **1,838** | 6,0 | 14,4 | 120 (`625` draw/frame) |
| 3D kabel sembunyi (`lnk=0`) | 120 | 0,4 | **0,8** | **1,778** | 6,5 | 18,3 | 120 (`599` draw/frame) |
| Selisih (`lnk=1` − `lnk=0`) | — | +0,3 | **+0,3** | +0,06–1,30* | — | — | — |

\*Pada pengulangan sebelumnya tanpa resize di tengah sesi: `lnk=1` (`p50=1,1 ms`, `mean=1,503 ms`, `p95=2,4 ms`) vs `lnk=0` (`p50=0,8 ms`, `mean=1,021 ms`, `p95=2,0 ms`), selisih median **+0,3 ms** dan mean **+0,48 ms** untuk 26 link (mencakup panggilan ke-2 `twin3d.pick(e.point)` + `cables3d.pick(e.point, 4)` di `MapView.tsx:1033`). Profil CPU CDP (`155.108` sampel pada 50 µs) didominasi rendering MapLibre/SwiftShader karena setiap `mouse.move` di skenario ini juga memicu 1 frame render (`120` frame).

## 5. Jawaban Eksplisit Pertanyaan F0

1. **Apakah satu mesh per kabel (`cables3d.ts:355-388`) adalah sumber utama draw call 3D?**
   **Tidak pada dataset beta saat ini (26 link).** `cables-3d` hanya menyumbang **26 dari 625 draw call (4,16%)** di tampilan gedung 3D dan **26 dari 834 draw call (3,12%)** di overview 3D. Sumber utama draw call 3D adalah **peta dasar + layer MapLibre saat miring** (~583 draw call / **93,3%** di gedung SB, dan 808 draw call / **96,9%** di overview). Namun, karena jumlah draw call `cables-3d` naik linear `1:1` terhadap jumlah link, jika kelak jumlah link kampus mencapai ~300+, penggabungan kabel (K6) barulah menjadi kontributor utama; untuk skala saat ini, reduksi layer peta dasar (B1 / K8) jauh lebih berdampak pada jumlah draw call daripada K6.

2. **Apakah ada frame saat diam di luar poll/jejak/animasi?**
   **Tidak ada.** Selama kamera diam (`12 detik` dengan kabel tampil dan `5 detik` dengan kabel sembunyi), jumlah frame yang digambar adalah **0 frame** (`rafCount = 0`, `outsideRafDraws = 0`). Tidak ada render loop tersembunyi; frame berulang hanya terjadi saat jejak kabel aktif (`cables3d.ts:419`) atau saat animasi/interaksi.

## 6. Cara Menjalankan Ulang

1. Siapkan instance sekali pakai (mis. port `5176`) berisi salinan DB beta di direktori sementara `<DATA_DIR>`, buat user viewer dengan `node server/cli.ts user add`, dan simpan kredensial dua baris (baris 1 username, baris 2 password) di berkas lokal mode `600` di luar repo (mis. `/tmp/f0-cred`).
2. Jalankan `measure.mjs` lewat container Playwright sekali pakai:

```bash
GATE_USER=$(sed -n 1p /tmp/f0-cred)
GATE_PASS=$(sed -n 2p /tmp/f0-cred)
export GATE_USER GATE_PASS

docker run --rm --network host --ipc host --user "$(id -u):$(id -g)" \
  -e HOME=/tmp -e BASE_URL=http://127.0.0.1:5176 \
  -e GATE_USER -e GATE_PASS \
  -v /opt/campus-netmap-v4/.scratch/twin-hardening:/w:ro \
  mcr.microsoft.com/playwright:v1.56.1-noble \
  sh -c 'mkdir -p /tmp/w && cd /tmp/w && npm init -y >/dev/null && npm i --silent playwright@1.56.1 >/dev/null && cp /w/measure.mjs . && node measure.mjs'
```

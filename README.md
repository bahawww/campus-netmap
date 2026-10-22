# Peta Jaringan Kampus (campus-netmap)

Aplikasi web peta indoor untuk memetakan router, switch, dan access point di gedung kampus.
Pendekatannya meniru peta indoor Changi Airport (lihat [docs/ANALISIS-CHANGI.md](docs/ANALISIS-CHANGI.md)).

## Stack

- React + TypeScript + Vite
- MapLibre GL JS lewat `react-map-gl/maplibre` (render peta WebGL)
- Zustand (state: lantai aktif, perangkat terpilih, filter)
- Yjs (kolaborasi realtime), server Node mandiri dengan SQLite (`node:sqlite`)
- `public/data/` hanya seed untuk database kosong

Arsitektur lengkap: [docs/architecture.md](docs/architecture.md). Rencana upgrade: [docs/UPGRADE-PLAN.md](docs/UPGRADE-PLAN.md).

## Menjalankan

Pengembangan (butuh Node 22.18+ dan `.env.local` berisi `NETMAP_USER`/`NETMAP_PASS` untuk admin pertama):

```bash
npm install
npm run dev
npm test
```

Produksi (Docker):

```bash
docker build -t campus-netmap .
docker run -d -p 5173:5173 --env-file .env.local -v /path/data:/data campus-netmap
```

Data monitoring dari LibreNMS: isi `NETMAP_LIBRENMS_URL` dan `NETMAP_LIBRENMS_TOKEN` (token user read-only) di env server. Tanpa itu, status perangkat dari dalam LAN kampus: jalankan `scripts/probe.mjs` di mesin kampus (lihat komentar di file itu) dan isi `NETMAP_PROBE_TOKEN` di server.

## Struktur data

- `public/data/building.json` : info gedung, titik tengah, daftar lantai `{ level, name }`
- `public/data/rooms.geojson` : poligon ruangan/koridor, properti `level`, `kind`, `name`
- `public/data/devices.geojson` : titik perangkat, properti `id`, `name`, `type` (router/switch/ap), `level`, `ip`, `status`, `room`

Data sekarang input manual (koordinat placeholder). Untuk membuat ulang: `node scripts/gen-sample-data.mjs`.
Untuk denah asli, gambar poligon ruangan di [geojson.io](https://geojson.io) atau QGIS di atas denah kampus, lalu tambahkan properti `level`.

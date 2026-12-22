# Campus Netmap

Aplikasi web peta indoor untuk memetakan router, switch, dan access point di gedung kampus.
Pendekatannya meniru peta indoor Changi Airport (lihat [docs/ANALISIS-CHANGI.md](docs/ANALISIS-CHANGI.md)).

## Stack

- React 19 + TypeScript, dibangun dan disajikan oleh Next.js 16 (App Router, Turbopack) di belakang server Node sendiri (`server/index.ts`)
- Gaya: Tailwind CSS v4 saja. Token di `app/globals.css`, primitif UI sendiri di `src/ui/` (perilaku aksesibel dari Base UI). Aturan: [docs/design-rules.md](docs/design-rules.md), token: [docs/design-tokens.md](docs/design-tokens.md)
- MapLibre GL JS lewat `react-map-gl/maplibre` (render peta WebGL)
- Zustand (state: lantai aktif, perangkat terpilih, filter)
- Yjs (kolaborasi realtime), server Node mandiri dengan SQLite (`node:sqlite`)
- `public/data/` hanya seed untuk database kosong

Arsitektur lengkap: [docs/architecture.md](docs/architecture.md). Tes: [docs/testing.md](docs/testing.md). Deploy: [docs/deploy.md](docs/deploy.md). Rencana upgrade v1.0 (sejarah): [docs/UPGRADE-PLAN.md](docs/UPGRADE-PLAN.md).

## Menjalankan

Pengembangan (butuh Node 22.18+ dan `.env.local` berisi `NETMAP_USER`/`NETMAP_PASS` untuk admin pertama):

```bash
npm install
npm run dev
npm test            # jest
npm run test:e2e    # Playwright, 2 viewport (menjalankan next build dulu)
```

`npm run dev` menjalankan `node server/index.ts` dalam mode dev Next (HMR lewat `/_next/*`). Bila host tidak punya Node 22.18+, jalankan di container `node:22-alpine`, sama dengan stage build di `Dockerfile`. Origin lain yang dipakai untuk membuka dev server (mis. `map.louvre.my.id`) harus ada di `allowedDevOrigins` di `next.config.ts`.

Build produksi lokal:

```bash
npm run build
npm run start
```

`npm run build` menjalankan `next build` dan menghasilkan `.next/`. `npm run start` butuh `.next/` yang sudah ada.

Produksi (Docker):

```bash
docker build -t campus-netmap .
docker run -d -p 3073:3073 --env-file .env.local -v /path/data:/data campus-netmap
```

Data monitoring dari LibreNMS: isi `NETMAP_LIBRENMS_URL` dan `NETMAP_LIBRENMS_TOKEN` (token user read-only) di env server. Tanpa itu, status perangkat dari dalam LAN kampus: jalankan `scripts/probe.mjs` di mesin kampus (lihat komentar di file itu) dan isi `NETMAP_PROBE_TOKEN` di server.

## Struktur data

- `public/data/building.json` : info gedung, titik tengah, daftar lantai `{ level, name }`
- `public/data/rooms.geojson` : poligon ruangan/koridor, properti `level`, `kind`, `name`
- `public/data/devices.geojson` : titik perangkat, properti `id`, `name`, `type` (router/switch/ap), `level`, `ip`, `status`, `room`

Data sekarang input manual (koordinat placeholder). Untuk membuat ulang: `node scripts/gen-sample-data.mjs`.
Untuk denah asli, gambar poligon ruangan di [geojson.io](https://geojson.io) atau QGIS di atas denah kampus, lalu tambahkan properti `level`.

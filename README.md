# Peta Jaringan Kampus (campus-netmap)

Aplikasi web peta indoor untuk memetakan router, switch, dan access point di gedung kampus.
Pendekatannya meniru peta indoor Changi Airport (lihat [docs/ANALISIS-CHANGI.md](docs/ANALISIS-CHANGI.md)).

## Stack

- React + TypeScript + Vite
- MapLibre GL JS lewat `react-map-gl/maplibre` (render peta WebGL)
- Zustand (state: lantai aktif, perangkat terpilih, filter)
- Data GeoJSON statis di `public/data/` (bisa diganti API nanti)

## Menjalankan

```bash
npm install
npm run dev
```

## Struktur data

- `public/data/building.json` : info gedung, titik tengah, daftar lantai `{ level, name }`
- `public/data/rooms.geojson` : poligon ruangan/koridor, properti `level`, `kind`, `name`
- `public/data/devices.geojson` : titik perangkat, properti `id`, `name`, `type` (router/switch/ap), `level`, `ip`, `status`, `room`

Data sekarang input manual (koordinat placeholder). Untuk membuat ulang: `node scripts/gen-sample-data.mjs`.
Untuk denah asli, gambar poligon ruangan di [geojson.io](https://geojson.io) atau QGIS di atas denah kampus, lalu tambahkan properti `level`.

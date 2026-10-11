# Analisis front end peta Changi Airport

Tanggal: 2026-10-10. Ditulis untuk Tugas Akhir (peta perangkat jaringan kampus indoor).

## Batasan analisis (penting dibaca dulu)

- Server tempat analisis ini dibuat **tidak bisa membuka changiairport.com secara langsung** (koneksi ditolak proxy). Halaman hanya bisa dibaca lewat alat yang mengubahnya jadi teks, sehingga **tag `<script>`, request jaringan, dan file data peta tidak terlihat**.
- Karena itu, bagian "teknologi" di bawah adalah **dugaan berdasarkan sumber publik**, bukan hasil membongkar kode langsung. Langkah verifikasi ada di bagian terakhir.

## Yang pasti (terkonfirmasi)

| Fakta | Sumber |
|---|---|
| Halaman peta resmi: `https://www.changiairport.com/en/at-changi/map.html`, disebut "interactive Changi Airport map to explore terminals and Jewel". | Meta description halaman itu |
| Halaman peta punya kategori fasilitas (Amenities, Baggage, Lounges, Transportation, dll.) serta kategori dining/shopping. | Isi halaman |
| Steerpath membuat solusi peta indoor + positioning untuk Changi, untuk iOS, Android, Web, dan Kiosk, rilis pertama Oktober 2017, mencakup 4 terminal, dan datanya disinkron dari denah CAD + CMS Adobe Experience Manager. | https://www.tech.steerpath.com/case-study-changi-airport |
| Steerpath Web SDK dibangun di atas Mapbox GL JS (contoh resminya: `new mapboxgl.Map(...)` lalu `new steerpath.SteerpathMap(mapboxMap, options)`). | https://s3-eu-west-1.amazonaws.com/steerpath-web-sdk/documentation/core/latest/FloorSwitcherControl.html |
| Di Steerpath, lantai punya dua daftar paralel: `floorIndexList` (angka internal = "layer index") dan `floorNameList` (label untuk user). Tombol ganti lantai mengubah layer index aktif. | Dokumentasi yang sama |
| Peta mall Jewel Changi (di aplikasi mobile) dibuat Visioglobe, 3D dengan lantai bertumpuk. | https://visioglobe.com/post/jewel-changi-airport-mall-indoor-map-a-new-immersive-version |

## Dugaan (belum diverifikasi)

- **Saya tidak yakin** halaman web peta Changi *hari ini* masih memakai Steerpath. Studi kasusnya dari 2017 dan situs sudah beberapa kali didesain ulang. Bisa saja sekarang memakai vendor lain.
- Jika masih Steerpath, polanya kemungkinan besar:
  1. **Render**: Mapbox GL JS (WebGL, data vektor), denah indoor sebagai layer di atas peta dasar.
  2. **Data**: fitur (ruangan, POI) dengan properti nomor lantai dan ID gedung, ditampilkan dengan *filter* per lantai aktif.
  3. **Ganti lantai**: kontrol tombol lantai yang mengubah filter layer, bukan memuat ulang halaman.
  4. **POI & pencarian**: daftar kategori di panel samping; memilih POI akan memindah peta ke lantainya.

## Apa yang ditiru di aplikasi kampus

| Pola peta Changi (Steerpath) | Di aplikasi kampus |
|---|---|
| Mapbox GL JS | **MapLibre GL JS** (fork open source Mapbox GL, tanpa token/biaya) lewat `react-map-gl` |
| `floorIndexList` + `floorNameList` | `building.json` → `floors: [{ level, name }]` |
| Fitur denah per lantai | `rooms.geojson`, setiap fitur punya `properties.level` |
| POI (toko, toilet, gate) | Perangkat jaringan di `devices.geojson` (`type`: router / switch / ap) |
| Kategori POI | Filter jenis perangkat |
| Klik hasil pencarian → pindah lantai | `select(id, level)` di store |

## Cara memverifikasi sendiri (5 menit, di laptop)

1. Buka `https://www.changiairport.com/en/at-changi/map.html` di Chrome.
2. Tekan F12 → tab **Network** → reload.
3. Ketik di kolom filter satu per satu: `steerpath`, `mapbox`, `maplibre`, `visioglobe`, `mappedin`, `.pbf`, `geojson`. Catat yang muncul.
4. Di tab **Console**, coba ketik `window.mapboxgl` atau `window.maplibregl`. Kalau keluar objek (bukan `undefined`), itu library rendernya.
5. Klik request JSON yang besar di Network → tab **Preview** untuk melihat bentuk data lantai/POI.

Kirim hasilnya (screenshot atau nama URL) ke thread, nanti analisis ini diperbarui jadi "pasti".

## Update 2026-10-11: hasil cek DevTools oleh Bahar

- Filter Network `steerpath`, `mapbox`, `maplibre`, `visioglobe`, `mappedin`: **tidak ada** hasil.
- Filter `.pbf` dan `geojson`: **ada** request.
- Ditemukan JSON sprite: setiap nama ikon punya `{x, y, width, height, pixelRatio}`. Ini format **sprite style Mapbox GL / MapLibre**.
  Contoh nama ikon: `building_T1..T4`, `building_Jewel`, `what.service.toilet`, `what.infra.lift`, `what.transport.skytrain`,
  `what.fire_safety.*`, `live_user`, `live_asset`, `live_wheelchair_occupied`.
- Tes `window.mapboxgl` / `window.maplibregl` belum valid (salah ketik `windox`). Kalaupun `undefined`, belum membuktikan apa-apa karena library bisa dibundel tanpa global.

Kesimpulan sementara (dugaan kuat, belum 100%): render memakai Mapbox GL JS atau MapLibre dengan vector tile (.pbf) + style + sprite.
Ikon `live_*` dan `fire_safety` menunjukkan platform yang sama dipakai untuk operasional (pelacakan aset/orang), tidak hanya peta pengunjung.
Vendor belum diketahui (Steerpath tidak terlihat di nama request). Langkah berikut: lihat domain URL request `.pbf` dan `style`/`sprite`.

Pola penamaan ikon `kategori.subkategori.item` (mis. `what.service.toilet`) bagus ditiru untuk ikon perangkat, mis. `net.ap`, `net.switch`, `net.router`.

## Update 2026-10-11 (2): library render terkonfirmasi

Console di halaman peta Changi:
`document.querySelector('.maplibregl-map, .mapboxgl-map')?.className` → `'maplibregl-map mapboxgl-map mode-simple_select mouse-none'`

- `maplibregl-map` hanya dipasang oleh **MapLibre GL JS** → render peta Changi = **MapLibre** (pasti, sama dengan pilihan stack kita).
- `mode-simple_select` dan `mouse-none` adalah class dari plugin **Mapbox GL Draw** (`simple_select` = nama mode bawaannya). Dugaan kuat: plugin ini dipakai bersama MapLibre. Class `mapboxgl-map` kemungkinan ditambahkan supaya CSS plugin Draw tetap jalan (dugaan, belum dicek).
- Vendor data/platform tetap belum diketahui.

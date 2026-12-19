# Twin: zoom jauh, klik gedung jangan kena kabel/perangkat (2D+3D)

Status: plan (Opus), belum dikerjakan. 2026-12-03.

## Akar masalah (src/components/)
- 3D: `mapPick.ts:143-146` cek `cable(...)` duluan, return sebelum `mass` (L202) / `building` (L210). Kabel 3D (`cables3d.ts:500`, gambar di `MapView.tsx:470-502`) tanpa batas zoom -> menutupi blok gedung.
- Hover sama (`mapPick.ts:85-88`).
- 2D: `links-hit` (`MapView.tsx:1320`) tanpa minzoom, padahal kabel baru tampil di FLOOR_ZOOM/15. Kena di sim (`mapPick.ts:170-172`) & edit (`mapPick.ts:270`). Mode lihat 2D biasa sudah benar (devices-hit minzoom FLOOR_ZOOM, links-hit tak ada di daftar L1210) -> reproduksi dulu.

## Desain
- Ambang: `FLOOR_ZOOM = 17.5` (`MapView.tsx:111`, = LOD_ZOOM). Tanpa angka baru.
- `PickInput.far?: boolean` (default false). Caller: `far: e.target.getZoom() < FLOOR_ZOOM` di klik (~L764) & mousemove (~L1054). Grab (L885) tidak disentuh.
- `resolvePick`: jika `far && !editing && !sim` -> buang fitur device & `links-hit`, `cable = () => null`, `twin` device -> null. Jatuh ke cabang `mass`/`building`.
- Tidak sembunyikan kabel 3D (custom layer three.js, tak di e.features; tampilan backbone tetap berguna).

## Edge case
Tanah kosong -> none. Coarse pointer ikut beres. Edit & sim tidak berubah. Panel perangkat terbuka -> klik gedung jauh tutup/ganti (cek browser). Kamera miring: pakai zoom pusat, sama dgn LOD. Gedung tanpa lantai OK.

## Tes dulu (tests/mapPick.test.ts)
1. 3D far, cable 'c1', feat bld-3d-mass b2 -> mass b2 (merah).
2. overview far, devices-hit d1 + bld-fill b2 -> building b2 (merah).
3. hover 3D far -> none, spy cable tak dipanggil (merah).
4. far:false -> hasil lama.
5. editing/sim far -> tetap cable.
6. Harness MapView: getZoom()=16, klik gedung -> setBuilding/select(null), tanpa popup kabel.
7. e2e (`scripts/e2e-interact.mjs`) kasus 8 bila bisa klik koordinat.

## Langkah
1. Reproduksi browser zoom ~16: 3D lihat, 2D lihat, 2D sim, 2D edit.
2. Tes 1-5 merah. 3. Guard di mapPick.ts. 4. Oper `far` dari MapView.tsx.
5. Tes 6-7. 6. Gerbang: typecheck, lint, vitest, build, e2e-interact.sh.
7. Manual zoom ~16 dan >17.5, 2D+3D.

## Belum dicek
Twin `pick` null di bawah LOD_ZOOM? Harness e2e bisa klik koordinat peta?
Opsional (tanya dulu): `minzoom={FLOOR_ZOOM}` di links-hit memutus klik backbone z15-17.5 saat edit.

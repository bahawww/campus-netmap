# NetTwin v4: 3D three.js kopong + bentuk lantai per lantai + properti

Status: in-progress. Base `feat/v4-twin` (dari feat/v3 4415600). Worktree `/opt/campus-netmap-v4`. PR akhir ke `beta`.

## Keputusan owner (2026-12-02, grill bergambar)
- Void/bangunan: **kopong total**. Void = lubang tembus di pelat; gedung tanpa dinding luar, tepi hanya garis tipis.
- Material: **kaca + garis tepi** (pelat tembus pandang, tepi tegas ala gambar arsitek; lantai aktif kobalt).
- Perangkat: **mini realis**. AP piringan plafon + cincin LED, switch 1U + deret port, router + 2 antena, server menara. Status lewat LED, badan netral. Ukuran kecil (nyata + clamp piksel).
- Lantai baru/salin: bawaan **samakan ukuran & posisi dengan lantai di bawah**.

## Model data (selesai, 13238b7)
- `Building.outline` = selubung semua lantai. `Floor.outline?` = bentuk lantai sendiri (di dalam selubung); kosong = ikut gedung. Tanpa migrasi.
- `floorShape(b, level)` di `src/geo.ts`. `setFloorOutline`, `addFloor(..., shapeFrom)`, `mergeFloors` menyatukan bentuk.

## Gelombang B (paralel, pemilik file eksklusif)
- W-R render three.js (Opus): `src/components/twin3dScene*.ts` baru, bagian 3D `MapView.tsx`, `storeys3d.ts`, `twin3d*.ts`, `cables3d.ts`, `labels3d.ts`, blok `b3d` `mapPalette.ts`. Branch `swarm/v4-render`.
- W-D model perangkat (Agy Bahar Neon): `src/components/deviceModels3d.ts` + tes. Branch `swarm/v4-devices`.
- W-E editor (Sonnet): `editor/*`, `editorStore.ts`, `EditorLayer.tsx`, `dataStore.ts`, `dataStairs.ts`, `server/validate.ts`, satu layer 2D garis selubung di MapView. Audit logika edit peta. Branch `swarm/v4-editor`.
- W-P properti (Agy Nadhif Hydrogen): `tests/properties/**`, `docs/invariants.md`, devDep fast-check. Branch `swarm/v4-props`.

## Gelombang C
- Merge, review thermo-nuclear + deslop (Haiku/Sonnet), gerbang typecheck/lint/test/build, screenshot, PR ke beta, CI hijau, deploy alpha :5175 lalu beta :5174 dengan backup. Prod :5173 tidak disentuh.

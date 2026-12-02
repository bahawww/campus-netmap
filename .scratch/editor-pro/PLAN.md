# Editor peta "pro" — plan swarm (2026-12-02)

Base: `feat/ui-radius` @ f495ee6 → integrasi di `feat/editor-pro`.
Editor sudah punya: snap CAD, ortho, input angka, rata/sebar, gabung ruangan/lantai/gedung, tangga multi-lantai, pintu, void,
mode fokus, denah latar, kolab Yjs + undo per user, versi, periksa denah, coverage heatmap, analisis jalur.

## Celah vs app frontier (Figma, Ekahau, Mappedin Maker, Aruba auto AP placement)
1. Tidak ada menu klik-kanan & quick actions (Figma Quick actions, "select matching layers").
2. Tidak bisa memotong ruangan (hanya gabung).
3. Kabel harus dibelokkan manual; tidak ada rute otomatis lewat koridor.
4. Tidak ada perencana AP otomatis (Ekahau AI Auto-Planner, Aruba Automatic AP Placement).
5. Tidak ada panel layer: sembunyikan/kunci per kategori saat mengedit padat.
6. Penamaan massal manual; tidak ada penomoran otomatis ruang/perangkat urut posisi.

## Slice (1 worker = 1 slice = 1 worktree)
| W | Worker | Slice | Modul baru (milik worker) |
|---|---|---|---|
| W1 | Claude sonnet @medium | Action registry + menu klik-kanan + quick actions + pilih yang serupa | src/editorActions.ts, src/components/editor/ContextMenu.tsx, QuickActions.tsx |
| W2 | Claude sonnet @medium | Alat Potong ruangan (pisau) | src/split.ts (+tes) |
| W3 | Agy Nadhif gemini-4-hydrogen medium | Rute kabel otomatis lewat koridor (A*) | src/cableRoute.ts (+tes) |
| W4 | Agy Bahar gemini-4-neon medium | Perencana AP otomatis (greedy pakai computeCoverage) | src/apPlanner.ts (+tes) |
| W5 | Claude haiku @medium | Panel layer: tampil/kunci per kategori | src/editorLayers.ts, src/components/editor/LayersPanel.tsx |
| W6 | Claude haiku @medium | Penomoran/penamaan massal dengan pratinjau | src/autoNumber.ts (+tes), panel di SelectionInspector |

File bersama (editorStore.ts, MapView.tsx, Toolbar.tsx, HelpPanel.tsx, SelectionInspector.tsx): edit kecil & aditif saja; integrator menggabung.

## Gate tiap worker
`npm run typecheck && npm run lint && npm test` hijau; tes unit untuk logika murni; teks UI Bahasa Indonesia; ikut docs/ui-radius.md
(kontrol rounded-ctl, kartu/menu rounded-card p-1 item rounded-ctl); token warna --color-*; tanpa overlay halaman baru (UI menyatu).
Commit di branch sendiri, tanpa trailer AI.

## Integrasi
Gabung W1..W6 ke feat/editor-pro, selesaikan konflik, daftarkan aksi W2–W6 ke registry W1, update HelpPanel,
gate penuh + ui-gate browser di alpha :5175, deploy alpha (backup dulu).

# Pilihan UI "X" (12 Des 2026): keputusan selama pengerjaan

## Design system X
- Tema Astryx netmap jadi satu-satunya sumber token; `--fw-*` dihapus. Biru tunggal `#2B4FD6` (halaman login server ikut warna, layout tetap).
- Gelap: `--color-accent` tema `#8CA3F7` (teks gelap di atasnya), bukan biru terang di atas latar gelap.
- "Raw hex di satu file": `src/mapPalette.ts` (MapLibre/jsPDF tidak membaca CSS var). Halaman server `server/auth.ts` berdiri sendiri (tanpa bundel), tetap punya hexnya.

## Ikon H
- Firewall ditambahkan sebagai glif; belum ada tipe perangkat `firewall` di data.

## Profil R
- "Ubah nama tampil" dan "terakhir diganti" di mockup butuh backend baru: tidak dibuat (nama tampil baca saja).

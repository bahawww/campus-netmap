# Pilihan UI "X" (12 Des 2026): keputusan selama pengerjaan

## Design system X
- Tema Astryx netmap jadi satu-satunya sumber token; `--fw-*` dihapus. Biru tunggal `#2B4FD6` (halaman login server ikut warna, layout tetap).
- Gelap: `--color-accent` tema `#8CA3F7` (teks gelap di atasnya), bukan biru terang di atas latar gelap.
- "Raw hex di satu file": `src/mapPalette.ts` (MapLibre/jsPDF tidak membaca CSS var). Halaman server `server/auth.ts` berdiri sendiri (tanpa bundel), tetap punya hexnya.

## Ikon H
- Firewall ditambahkan sebagai glif; belum ada tipe perangkat `firewall` di data.

## Profil R
- "Ubah nama tampil" dan "terakhir diganti" di mockup butuh backend baru: tidak dibuat (nama tampil baca saja).

## Dropdown R
- Segmen status berlabel "Waspada" (bukan "Peringatan") supaya muat di 375 px; "Tanpa data" hanya muncul bila ada perangkat tanpa data.
- Menu akun memakai popover (bukan menu) agar baris Tema bisa berupa tiga tombol ikon.

## Popup menu R
- Baris tetap paling banyak 11; aksi menu lain ada di "Lainnya" (urungkan/ulangi juga di sana bila ada pilihan).
- "Gedung lain..." di submenu lantai tidak dibuat: data store tidak punya operasi pindah antar gedung.
- "Semua aksi untuk objek ini" membuka palette Ctrl K (palette hanya menawarkan aksi yang berlaku untuk pilihan).

## Topologi R
- Pohon per gedung jadi tampilan bawaan; grafik lama (ring, pola, simulasi kabel) tetap ada lewat "Lihat grafik".
- Mockup yang tidak dibuat: filter "Tipe", zoom/"Pas layar" pada pohon (pohon digulir), bar "Status 24 jam" di detail, label kecepatan 10G/1G (data kabel tidak punya kecepatan).
- Perbaikan sekalian: tautan langsung `?view=topologi` dulu selalu jatuh kembali ke Peta.

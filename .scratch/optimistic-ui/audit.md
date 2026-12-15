# V3 — audit unslop per halaman (int @ cec3e5b, 2026-12-04)

Sumber: screenshot ui-gate `shots4` (light/dark, 1440/375) dari build int di :5190, data contoh.
Gate: warna mentah 0, axe serious/critical 0, masalah halaman 0.

Template check: tukar "NetTwin Kampus" dengan nama produk lain. Layar masih cocok? Kalau tidak, lolos.

| Halaman | Lolos | Catatan |
|---|---|---|
| Ringkasan | ya | Denah kampus jadi momen utama. Status pakai titik + teks ("Mati", "Anomali"). Angka tabular. Satu aksen hanya di "Ekspor laporan". Tidak bisa jadi produk lain: denah gedung LTB/SB/LTT. |
| Digital twin | ya | Chrome sepi, peta yang bicara. Garis putus kuning di gedung = tanda khas (belum dikonfirmasi / perlu dicek). Bar kecil per gedung hanya untuk yang ada perangkat mati. |
| Alarm | ya | Daftar padat, satu baris per insiden, "Terbuka" titik + teks, root-cause menjorok. Empty state panel kanan berisi petunjuk keyboard J/K. |
| Anomali AI | ya | Satu grafik utama (batang bertumpuk kritis/peringatan), daftar kecil "Sedang aktif" di samping. Label sumbu Y terpotong → diperbaiki 458eb90. Warna kritis/peringatan jenuh tapi bermakna (satu-satunya hue di layar). |
| Perangkat | ya | Daftar + detail. IP mono, nama sans. Kartu stat angka saja, perubahan dengan pembanding ("rata-rata 7 hari 19 %"). |
| Perangkat detail | ya | Mini denah lantai sebagai momen. Tabel port rata kanan untuk angka. |
| Pemantauan | ya | Satu grafik ketersediaan, daftar "tidak merespons" kecil. "DOWN" → "mati" (343822a). |
| Laporan | ya (setelah fix) | Kolom uptime pecah per karakter → nowrap (33e930a). Peringatan pakai ikon + warna teks, bukan pill. |
| Akses | ya | Panel terbelah, filter peran sebagai segmented. Sisa: badge "Admin" biru solid terlalu keras untuk chrome; placeholder "Cari nama atau username…" pakai elipsis. |
| Akun saya | ya | Form satu kolom, tombol mata di luar field (Astryx TextInput tidak punya slot akhir). Sisa: badge peran biru solid sama seperti Akses. |
| Layar dinding | ya | Jam besar tabular, alarm kiri, status gedung kanan, status = titik. Figur Hub Hairline hanya saat semua sehat (data contoh punya alarm, jadi tidak tampil di shot). |
| Login | ya | Figur Hairline (H1) di samping form; tidak diubah sejak shot sebelumnya. |

## Sisa yang belum dikerjakan (bukan pemblokir)
- Badge peran (Admin) memakai warna aksen penuh; idealnya netral/quiet. Komponen `account/roles` `toneVariant`.
- Placeholder dengan "…" di beberapa kolom cari.
- Visual 3D (twin) tidak masuk gate selain smoke; kilatan merah penolakan di 3D belum ada (gap O9).

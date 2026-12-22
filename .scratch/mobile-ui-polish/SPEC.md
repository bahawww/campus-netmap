# Spesifikasi mobile UI polish (CSS px, layout ponsel < 1024 px; desktop TIDAK berubah)
Angka = spesifikasi, bukan saran.

## Target sentuh
- Semua target interaktif: hit area >= 44x44. Target utama (aksi primer, item navbar, baris list): 48 tinggi.
- Visual boleh lebih kecil; perluas dengan utilitas `.nm-hit` (sudah ada di src/formwork/tokens.css: position relative + ::after inset negatif). Jangan pakai bila perluasan menimpa target tetangga: tambah jarak saja.
- Jarak visual antar target bertetangga >= 8.
- Token coarse (sudah diganti): --size-element-sm 36, md 44, lg 48. Kontrol sm wajib .nm-hit. Segmented: visual 36 (track 40) + hit 44.

## Tingkat tombol
| Jenis | Visual | Hit | Pad-x | Radius | Teks |
| Primer (form, sheet, CTA) | 48 | 48 | 20 | 12 | 16/24 600 |
| Standar | 44 | 44 | 16 | 12 | 15/20 600 |
| Kompak/sekunder | 36 | 44 | 12 | 10 | 14/20 500 |
| Icon button | 44 (ikon 24) | 44 | 0 | 12 atau lingkaran | - |
| Chip / segmen | 32-36 | 44 | 12 | pill | 14/20 500 |
Pill hanya untuk chip, segmented, badge, capsule status. Tombol biasa radius 12.

## Navbar bawah (SUDAH dikerjakan di BottomNav.tsx, jangan ubah)
Tinggi 64 + safe-area; konten halaman butuh padding-bottom calc(64px + env(safe-area-inset-bottom) + 16px) bila tidak sudah dalam alur flex (Shell menaruh navbar di alur flex, jadi biasanya cukup 16px di bawah konten). Floating control (peta, FAB) 16 di atas navbar.

## Header atas (Shell.tsx)
- Tinggi 56 + padding-top env(safe-area-inset-top). Padding horizontal 16 (12 di < 360); icon button di ujung boleh menempel ke padding 4 agar ikon sejajar margin 16.
- Kiri: logo 28 + nama app 17/22 600 (sembunyikan nama kalau ruang < 9.5rem). Kanan: maks 3 icon button 44x44 (cari, lonceng, avatar). Sisanya (tema, dll) masuk menu avatar.
- Judul halaman TIDAK tampil di header ponsel. Satu judul saja: H1 di halaman.
- Capsule alarm kritis: tinggi visual 24, font 12/16 600, hit 44.

## Judul halaman (PageHeader.tsx)
Ponsel: judul 24/32 600, subjudul 14/20 text-secondary maks 2 baris (line-clamp). Margin atas 16, bawah 16. Aksi halaman: maks 1 tombol standar di samping judul; lainnya ke baris bawah judul atau menu overflow (icon button 44).

## Spasi (grid 4)
Margin halaman 16 (12 di < 360). Jarak antar section 24. Padding kartu 16. Gap antar kartu 12. Label ke kontrol 8. Grid kartu statistik: 2 kolom di >= 360, gap 12; 1 kolom di < 360 bila nilai terpotong.

## Tipografi ponsel (size/line-height weight)
Judul halaman 24/32 600 | Judul section/kartu 17/22 600 | Body 15/22 400 | Sekunder 14/20 400 | Caption 13/18 400 | Badge/micro (minimum mutlak) 11/14 600 | Angka statistik 28/32 600 tabular-nums | Input/select/textarea 16/24 (pertahankan). Tidak ada teks < 11 px. Kontras teks 4.5:1, ikon & border kontrol 3:1, light dan dark.

## List dan tabel
< 640: tabel jadi list row: tinggi min 56 (1 baris) / 72 (2 baris), padding 12x16, dot status 8 di kiri, chevron 20 di kanan, seluruh baris bisa dipencet. Kolom lain ke baris sekunder 14/20 atau halaman detail. Pemisah hairline 1 px inset kiri 16.

## Filter dan pencarian
Search field tinggi 44, full width, radius 12, ikon 20. Maks 3 segmen per segmented di ponsel; lebih dari 3 -> baris chip scroll horizontal (padding tepi 16, gap 8, scroll-snap, tanpa scrollbar terlihat) atau tombol "Filter" yang membuka bottom sheet. Hitungan di dalam chip sebagai teks ("Normal 12"), bukan badge terpisah. Bar filter boleh sticky di bawah header (latar sama halaman, border bawah hairline saat menempel).

## Bottom sheet dan menu
Handle 32x4 radius 2, margin atas 8. Radius atas 20. Tinggi maks 90dvh. Aksi bawah sticky dengan padding-bottom safe-area + 16. Item menu tinggi 48, ikon 24, teks 16/24.

## Peta dan digital twin
Kontrol peta: tumpuk vertikal di kanan, tiap tombol 44x44, gap 8, 16 dari tepi kanan dan 16 di atas navbar. Popup MapLibre: tombol tutup 44 hit. Toolbar editor ponsel tidak boleh overflow; kalau tak muat, opsi ke bottom sheet.

## Halaman NOC (Ringkasan, Alarm, Pemantauan)
Hanya perbaikan ukuran, jarak, tipografi, tata letak mobile. JANGAN ubah isi, data, struktur fitur.

## Larangan umum
No `<div>` baru bila komponen Astryx cukup (AGENTS.md); StyleX untuk gaya; tidak ada hex/px mentah bila ada token (angka spek di atas boleh sebagai rem/px). Jangan ubah perilaku/gaya desktop (>= 1024): bungkus perubahan di media query ponsel / bp.maxLg atau `(pointer: coarse)` yang sudah ada. Teks UI bahasa Indonesia. Tanpa ellipsis yang memotong kata (preferensi owner). Jangan atribusi AI di mana pun.

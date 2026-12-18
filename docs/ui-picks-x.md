# Pilihan UI "X" (12 Des 2026): keputusan selama pengerjaan

> Catatan sejarah: keputusan di bawah dibuat sebelum migrasi Next.js + Tailwind v4. Sumber token sekarang `app/globals.css` ([design-tokens.md](design-tokens.md)).

## Design system X
- Tema netmap pustaka komponen lama jadi satu-satunya sumber token; `--fw-*` dihapus. Biru tunggal `#2B4FD6` (halaman login server ikut warna, layout tetap).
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

## Topologi B (pola UniFi, menggantikan R)
- Pohon atas-bawah dari gateway (router yang menghubungkan paling banyak gedung lain) di kanvas geser/zoom; AP disusun dua kolom, lebih dari 4 diringkas "+N".
- Spotlight: awalnya gedung perangkat terpilih atau yang paling banyak bermasalah; gedung lain dilipat jadi kartu dengan lencana "N mati".
- Topologi hanya pohon; grafik otomatis lama (ring, pola, minimap) dibuang. Mode simulasi berjalan di pohon: klik perangkat atau kabel untuk menganggapnya mati, jalur cadangan ikut digambar.
- Toast alarm kritis ditahan selama di Topologi (menutupi panel detail dan tombol zoom); lonceng tetap menghitung.
- Tidak ada sumber datanya, jadi tidak digambar: jumlah klien per AP (lingkaran klien, grafik klien 24 jam, garis nirkabel ke klien, "Tampilkan klien" dinonaktifkan). Grafik 24 jam diganti latensi ping.
- Kecepatan kabel hanya ditulis bila label atau nama port membuktikannya (Te/xe = 10 GbE, Gi = 1 GbE); selain itu jenis kabelnya, jadi toggle bernama "Label kabel".
- "Mulai ulang" dan "Jaringan virtual" dinonaktifkan: belum ada API.
- Ponsel: lembar detail setinggi ~62% dan isinya digulir, bukan ditarik ke atas (BottomSheet selalu membuka di titik tertinggi).

## Digital twin R
- Panel pohon gedung (TwinNav) dihapus; satu panel kiri (280 px) = panel perangkat: pencarian, "Perlu perhatian", gedung, jenis, lapisan, Edit peta. Satu kartu detail di kanan; gelembung peta disembunyikan selama kartu tersedia.
- Pohon gedung → lantai tidak dipindahkan ke panel: lantai dipilih lewat rail lantai di peta seperti sebelumnya.
- Di Topologi seluruh area dipakai pohon (panel peta, pil judul, dan kartu disembunyikan).
- Ponsel tetap memakai bottom sheet yang sudah ada.

## Edit peta R
- Bilah atas: "Selesai edit" tidak pernah terpotong (kartu melebar ke kiri bila kolaborator hadir). Baris kedua: chip "N masalah", menu "Otomatis", tombol "Lantai".
- Panel Properti hanya muncul untuk pilihan, "Lantai", Bantuan, atau Data & riwayat.
- Tidak dibuat dari mockup: lencana "Draf" dan tombol kembali (edit tersimpan langsung, tidak ada konsep draf), tab Pilihan/Lantai (diganti tombol "Lantai"). Snap/Grid/Ortho tetap di HUD bawah.
- Chip masalah dan menu Otomatis hanya desktop; ponsel tetap memakai tab bawah dan "Selesai".

## Notifikasi F
- Tabel `notifications` + `notification_reads` (dibaca/tunda per pengguna), API `/api/notifications`. Sumber: alarm baru, perangkat pulih, maintenance dijadwalkan, sebutan `@username` di catatan alarm.
- Kritis (toast menetap) = perangkat bukan AP, atau ada perangkat lain ikut terputus. Ponsel: satu toast, di atas navbar bawah.
- Toast kritis ditahan (muncul lagi sesudahnya) saat mengedit peta, dan di ponsel saat di Digital twin, supaya tidak menutupi tombol. Lonceng tetap menghitung.
- Jam tenang nyata lewat `NETMAP_QUIET_HOURS` (menahan pesan pulih dan pengingat eskalasi Telegram). Email tidak ada pengirimnya di server, jadi tertulis "belum tersedia".
- Tidak dibuat dari mockup: baris "Laporan siap" (server tidak membuat laporan).

## Log E
- Menu "Log" di grup Insiden; ponsel: sub-menu Alarm | Log. Tab Perangkat (syslog + perangkat mati/hidup), Aktivitas pengguna dan Perubahan peta (dari log audit, admin saja).
- Penerima syslog UDP mati secara bawaan (`NETMAP_SYSLOG_PORT`). Isi pesan syslog hanya terlihat editor ke atas; viewer hanya melihat mati/hidup.
- Chip filter memakai Popover + FacetList yang sudah ada (bukan PowerSearch): tingkat, gedung, teks, rentang.

## Terminal web F (Konsol, tahap 1)
- Tab "Konsol" di detail perangkat, admin saja (klien dan server). Perintah tetap: ping, ping uplink, traceroute, cek port 22/23/80/443, nama DNS balik; argv tanpa shell, IP dari data peta dan harus alamat IP sah, tiap jalankan masuk audit.
- "Ping gateway/Traceroute ke core" di mockup diganti dengan yang benar-benar bisa dijalankan dari server Campus NetMap. Tidak ada shell, SSH, atau "Minta akses tulis".
- Traceroute memakai `tracepath` (tanpa raw socket; image memasang `iputils-tracepath`); bila tidak ada di server, keluaran mengatakannya.

## Laporan E
- KPI: uptime rata-rata, gedung di bawah target (dengan nama), total insiden (pembanding hanya untuk 7 hari), down terlama. Kotak 30 hari per gedung di tabel dan daftar ponsel.
- "Kirim terjadwal" benar-benar mengirim ringkasan SLA ke Telegram (mingguan Senin 07.00 / bulanan tanggal 1); tanpa Telegram, jadwal tersimpan dan layar mengatakannya. Tidak ada email.
- Tidak dibuat: periode "Bulan lalu" (sampel hanya disimpan 30 hari).

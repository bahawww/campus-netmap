# UI elegance gelombang 2 (2026-12-01)

Lanjutan dari swarm gelombang 1 (W1–W6: ketebalan huruf, angka tabular, radius, border, warna status, grafik, spacing, motion).
Rencana ini tidak mengulang delapan butir itu. Mulai setelah hasil gelombang 1 digabung, karena banyak file yang sama.

Dasar: hanya baca kode. Belum ada cek browser.

## Gelombang A: pola bersama (dampak terbesar, mulai di sini)

| NN | Pekerjaan | File utama | Selesai kalau |
|----|-----------|------------|---------------|
| A1 | Satu pola header halaman: judul, subjudul satu baris, aksi di kanan, `Crumb` di atas. Dipakai di 12 halaman. | `src/shell/Shell.tsx`, `src/pages/*` | Semua halaman memakai komponen header yang sama. Tidak ada judul buatan sendiri per halaman. |
| A2 | Keadaan loading, kosong, dan error seragam. `Skeleton` mengikuti bentuk konten akhir (bukan spinner). `EmptyState` selalu punya satu aksi. `ErrorState` punya tombol coba lagi. | `src/components/ui/{Skeleton,EmptyState,ErrorState}.tsx`, `src/pages/*` | Setiap halaman yang mengambil data punya ketiga keadaan itu. Tidak ada layar kosong polos. |
| A3 | Tabel rapi lewat `DataTable`: header lengket, hover baris halus, angka rata kanan, teks panjang terpotong dengan tooltip, indikator urutan kolom. | `src/components/ui/DataTable.tsx`, halaman Devices/Alarms/Access/Laporan | Semua tabel halaman memakai `DataTable`. Tidak ada `<table>` buatan sendiri. |
| A4 | Ukuran ikon Solar konsisten: 16px di teks dan kontrol, 20px di navigasi. Posisinya sejajar dengan baris teks. | `src/icons.ts`, pemakai ikon | Tidak ada ukuran ikon di luar 16/20 (kecuali ilustrasi kosong). |

## Gelombang B: permukaan khusus

| NN | Pekerjaan | File utama | Selesai kalau |
|----|-----------|------------|---------------|
| B1 | Mode gelap dipoles: elevasi lewat permukaan yang makin terang (bukan bayangan), bukan hitam pekat. Cek warna grafik dan `--map-ground` di mode gelap. | `src/formwork/tokens.css` (.dark), `src/mapPalette.ts` | Kontras lolos `tests/palette.test.ts`. Panel melayang terbaca terpisah dari peta. |
| B2 | Peta: panel melayang memakai token blur yang ada (`--blur-structural`) secara seragam. Popup MapLibre, halo seleksi, dan ikon perangkat satu gaya. | `src/components/{MapView,DevicePanel,Hud,FloorSwitcher,Toolbar}.tsx`, `src/index.css` | Semua panel di atas peta punya blur, border, dan bayangan yang sama. |
| B3 | Kiosk/wall display: pakai `--text-wall`, angka besar tabular, sedikit warna, ikut mode gelap otomatis. | `src/pages/Kiosk.tsx`, `src/kiosk.ts` | Terbaca dari jarak 3 m (cek manual di layar besar). |
| B4 | Halaman login dan akun: satu kolom, logo, fokus otomatis ke input, pesan error di bawah field. | `src/pages/Account.tsx`, `src/account/*`, halaman login | Alur login bisa dipakai pakai keyboard saja. |

## Gelombang C: rasa dan detail

| NN | Pekerjaan | File utama | Selesai kalau |
|----|-----------|------------|---------------|
| C1 | Format konsisten: satuan (Mbps, %, ms) dengan spasi tipis, waktu relatif lewat `Intl.RelativeTimeFormat('id')`, angka lewat `Intl.NumberFormat('id')`. Satu helper format. | helper baru di `src/`, pemakai di `src/pages/*` | Tidak ada `toFixed` dan format manual di halaman. |
| C2 | Bahasa label konsisten: pilih Indonesia untuk label UI dan Inggris hanya untuk istilah teknis (SNMP, uplink). | `src/pages/*`, `src/shell/*` | Tidak ada campuran bahasa dalam satu layar. |
| C3 | Ring fokus yang rapi (offset, warna aksen, radius ikut elemen). `CommandPalette` lebih mudah ditemukan (petunjuk ⌘K di header). | `src/index.css`, `src/components/CommandPalette.tsx`, `src/shell/Shell.tsx` | Tab melewati semua kontrol dengan ring yang terlihat. axe tanpa serious/critical. |
| C4 | Toast: satu posisi, maksimal 3 bertumpuk, aksi "Urungkan" untuk hapus. | `src/components/ui/Toast.tsx` | Semua aksi hapus punya urungkan atau konfirmasi. |
| C5 | `document.title` per halaman ("Alarm · Campus Netmap"). | `src/router.ts` atau `Shell.tsx` | Judul tab berubah tiap pindah halaman. |

## Gelombang D: responsif

| NN | Pekerjaan | File utama | Selesai kalau |
|----|-----------|------------|---------------|
| D1 | Layar HP: navigasi Shell jadi bar bawah atau menu, panel peta jadi bottom sheet, tabel jadi daftar kartu di bawah 640px. | `src/shell/Shell.tsx`, `src/components/DevicePanel.tsx`, `DataTable.tsx` | Lebar 375px tanpa scroll horizontal di semua halaman. |

## Pendukung (bukan visual, tapi memudahkan gelombang lain)

- Pecah halaman besar sebelum dirombak: `Alarms.tsx` 1166 baris, `Overview.tsx` 1013, `Access.tsx` 902, `Kiosk.tsx` 866.
- Gate visual: tambah screenshot Playwright per halaman (terang/gelap, 1440 dan 375) supaya setiap gelombang bisa dibandingkan sebelum/sesudah.

## Urutan dan paralel

1. Gabung gelombang 1, lalu deploy ke beta :5174 dan cek mata.
2. Gate visual (pendukung) lebih dulu, supaya ada pembanding.
3. Gelombang A: A1–A4 bisa paralel (file berbeda), kecuali A1 dan A2 sama-sama menyentuh `src/pages/*`. Jalankan A1 dulu atau bagi per halaman.
4. Gelombang B paralel penuh (area terpisah).
5. C dan D setelah A, karena memakai header dan tabel baru.

Aturan tetap: setiap worker lolos `npm run typecheck`, `npm run lint`, `npm test`. Tanpa trailer co-author AI. Semua layar tetap di dalam Shell (tanpa halaman atau overlay terpisah).

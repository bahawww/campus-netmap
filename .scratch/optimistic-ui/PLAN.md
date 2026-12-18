# Optimistic UI + migrasi Astryx (alpha)

Repo `/opt/campus-netmap`. Base: `alpha` @ `b2b5aa8`. Target deploy: container `campus-netmap-alpha` (:5175). Tanggal 2026-12-03.
Dasar audit: kode + screenshot `.scratch/ui-overhaul/baseline-2026-12-01` (sebelum merge editor-goat 12-03). Belum ada cek browser langsung di build terbaru.

## Keputusan (dari sesi tanya jawab)

1. **Semua aksi optimistic, tanpa pengecualian.** UI berubah seketika. Request berjalan di belakang. Gagal = kembali ke keadaan semula, item diberi tanda dengan alasannya, toast punya tombol "Coba lagi".
2. **Migrasi penuh ke Astryx** (`@astryxdesign/core`). `src/components/ui/*` dan `src/formwork/ui.tsx` dihapus di akhir.
3. **Hairline** di login, empty state, dan layar dinding (kiosk).
4. **Antrean tertunda hanya di memori.** Reload saat offline membuang aksi HTTP yang belum terkirim. Edit Yjs tetap aman, karena Yjs menyimpan dan mengirim ulang sendiri.

Batas yang tidak berubah: server tetap jadi penentu. Optimistic hanya soal tampilan. Validasi, izin (viewer dibuang di `server/collab.ts`), dan revert per entitas (`server/validate.ts`) tidak dilonggarkan.

## Arah desain (unslop)

- **Produk.** Peta digital twin jaringan kampus. Admin jaringan memakainya untuk memantau dan menyunting router, switch, dan AP per gedung dan lantai.
- **Karakter.** Tenang, presisi, siap shift malam.
- **Dunia.** Ruang NOC dan denah arsitek: garis denah, rack, patch panel, lampu status.
- **Momen.** (1) Peta/twin itu sendiri: hanya perangkat dan kabel yang berwarna status, chrome di sekitarnya netral. (2) Grafik availability di Pemantauan sebagai satu grafik utama. (3) Figur Hairline di login, empty state, dan kiosk, digambar dengan garis yang sama dengan denah.
- **Tanda khas.** *Garis putus = belum dikonfirmasi server.* Item yang masih tertunda memakai garis tepi hairline putus-putus, seperti garis rencana di denah. Begitu server mengonfirmasi, garisnya jadi utuh. Gagal = garis merah utuh plus alasan. Tanda ini hanya dipakai untuk status konfirmasi, tidak untuk hal lain.
  - Berlaku untuk: aksi HTTP (alarm yang di-ack, jadwal maintenance, versi, pengguna, denah), dan edit Yjs yang dibuat **saat offline**.
  - Edit Yjs saat online tidak memakainya. y-websocket tidak mengonfirmasi update satu per satu, jadi tidak ada pemicu yang jujur. Yang tampil hanyalah penolakan (O9).
  - Di peta dan 3D, tanda ini dipasang lewat paint property MapLibre (`line-dasharray`) dan uniform di shader twin, bukan lewat CSS.

Netral: ramp graphite dari tema Astryx `neutral`. Satu aksen, diambil dari biru brand yang sudah ada dan dipakai jarang. Warna status (mati, peringatan, sehat) diredam supaya masuk ke palet.

## Temuan audit (screenshot 12-01)

| # | Tanda slop | Lokasi | Perbaikan |
|---|------------|--------|-----------|
| S1 | Tombol "Ack" biru penuh di setiap baris (8 blok aksen dalam satu layar) | Alarm, tabel aktif | Aksi baris jadi tombol tenang. Aksen hanya untuk aksi utama di panel detail. |
| S2 | Label seksi huruf kapital ber-tracking: `OPERASI`, `DATA` | Sidebar Shell | Sentence case (`Operasi`, `Data`) lewat `SideNavHeading` |
| S3 | Font mono untuk tanggal, durasi, dan angka KPI (`01 Des, 13.40`, `50,0%`, `26/28`) | Alarm, Pemantauan | Sans + `tabular-nums`. Mono hanya untuk IP, MAC, dan ID. |
| S4 | Bahasa campur: Ack, Availability, DOWN, Live, Maintenance | Alarm, Pemantauan, Twin | Label berbahasa Indonesia. Bahasa Inggris hanya untuk istilah teknis (SNMP, uplink, RTT). |
| S5 | Pill merah berulang (`Terbuka` di tiap baris, `Mati` + `+4`) | Alarm, Pemantauan | `StatusDot` + teks. Hitungan ditulis sebagai teks mono muted. |
| S6 | Garis merah vertikal sepanjang tabel alarm | Alarm | Dihapus. Tingkat keparahan cukup ditunjukkan dot di baris. |
| S7 | Tiap gedung berupa kartu berbingkai + progress bar | Twin, panel Jelajah | `ListItem` dengan pemisah hairline. Bar status tipis hanya untuk gedung yang punya perangkat mati. |
| S8 | Kolom berisi `-` semua (Eskalasi, Oleh, Catatan) | Alarm | Kolom kosong disembunyikan. "Oleh" dan "Catatan" digabung ke sel status. |
| S9 | Aksi ganda: pill "Buka alarm →" di header, lalu "Triase di Alarm" lagi di bawah panel | Pemantauan | Satu aksi sekunder per area |
| S10 | Lima kontrol pill di top bar (Data contoh, Putar ulang, Simulasi, Peta/Topologi) | Twin top bar | Radius kontrol 8–10, bukan pill. "Data contoh" jadi teks status tenang. |
| S11 | Grafik availability datar 50% tanpa konteks | Pemantauan | Grafik tetap jadi momen utama. Kalau datar, beri anotasi garis ("stabil 50% sejak 13:00") daripada area kosong. |
| S12 | Tombol mutasi memakai spinner `loading` dan state `busy` | Alarm, AlarmSplit, DeviceDetail, HistoryPanel, Access, Account | Diganti tanda khas pending (lihat O10). `busy` untuk ekspor PDF/Excel/QR di Laporan, Insights, dan Monitoring **tetap**, karena itu kerja lokal, bukan mutasi server. |

## Fase F: fondasi (serial, satu commit per baris)

| NN | Pekerjaan | File utama | Selesai kalau |
|----|-----------|------------|---------------|
| F1 | Pasang `@astryxdesign/core`, `@astryxdesign/cli`, dan `@astryxdesign/theme-neutral` dengan versi dipin persis `0.7.17` (pre-1.0, tanpa `^`). Jalankan `astryx init`. Cek apakah dist core mengimpor `@stylexjs/stylex` saat runtime (peer `^0.19`). Kalau iya, pin juga versinya. | `package.json`, `AGENTS.md` (blok Astryx) | `npm ls @astryxdesign/core` = 0.7.17. `astryx` di folder proyek menjawab "inside a project". `vite build` tidak memberi peringatan peer yang hilang. |
| F2 | `src/layers.css` diimpor paling awal di `main.tsx`: `@layer reset, theme, base, astryx-base, astryx-theme, components, utilities;`. Preflight Tailwind v4 masuk `layer(base)`. `index.css` lama masuk layer eksplisit. | `src/layers.css`, `src/main.tsx`, `src/index.css` | Halaman smoke test (F4) menunjukkan padding Button dan TextInput tidak tertimpa reset. Cek dua mode, terang dan gelap. |
| F3 | Tema `netmap` dibuat lewat `astryx experimental theme editor new netmap --like neutral`. Aksen = biru brand yang sekarang. Font Plus Jakarta Sans + Geist Mono. Warna status diturunkan dari `mapPalette.ts`. Mode terang, gelap, dan sistem dihubungkan ke `src/theme.ts` lewat `<Theme mode>`. | `src/astryx-themes.*`, `src/theme.ts`, `src/App.tsx` | `editor show netmap --png` dilihat di kedua mode. `tests/palette.test.ts` lolos dengan nilai token baru. |
| F4 | Jembatan token. Nama token formwork lama (`--color-error`, `--color-surface-*`, `--blur-structural`, dan lainnya) dialiaskan ke variabel Astryx, supaya komponen lama dan peta/3D tetap benar selama migrasi. `mapPalette.ts` dan `twin3dScene.ts` membaca alias itu. Ramp warna memang berubah (F3), jadi target uji di sini adalah "tidak ada yang rusak", bukan "tidak ada yang berubah". | `src/formwork/tokens.css`, `src/mapPalette.ts` | Screenshot `ui-gate.sh` di peta, twin, dan Pemantauan pada kedua mode: tidak ada warna kosong atau fallback hitam/transparan. `tests/palette.test.ts` (kontras status) lolos. |
| F5 | Halaman smoke `/__astryx` (hanya di dev, tidak ada di build produksi): Button, TextInput, Toast, Table, StatusDot, dan Dialog di kedua mode. | `src/pages/AstryxSmoke.tsx`, `src/router.ts` | Rute itu 404 di `vite build`. Screenshot smoke tersimpan di `.scratch/optimistic-ui/smoke/`. |
| F6 | Pasang `@lucasmarkes/hairline@0.5.1` (dipin). Petakan `--hairline-plate/hi/edge/mid/lo` ke token Astryx dalam satu blok CSS. | `package.json`, `src/index.css` | Figur `Router` di `/__astryx` menyatu dengan latar di kedua mode, tanpa kotak plate yang terlihat beda warna. |

## Fase O: inti optimistic (mulai setelah F1; bisa berjalan paralel dengan M)

| NN | Pekerjaan | File utama | Selesai kalau |
|----|-----------|------------|---------------|
| O1 | Store `usePending` (zustand) berisi entri `{ id, kind, target, patch, status: 'pending' \| 'failed', error?, retry() }`. Helper `overlay(serverState, pending)` dipakai semua selector. Entri dihapus saat respons 2xx **dan** poll berikutnya sudah memuat perubahan itu, supaya tidak ada kedipan balik. Cek "sudah termuat" ditentukan per jenis aksi (buat = id ada, hapus = id hilang, ack = `state` = `ack`). Batas waktu 60 detik: kalau lewat, entri dihapus dan data server dianggap benar. Id op = `uid()`, dikirim sebagai header `Idempotency-Key`. Saat offline, aksi HTTP masuk antrean memori dan dikirim berurutan begitu `useSync` kembali `online`. Reload membuang antrean ini, dan sebelumnya `beforeunload` memperingatkan pengguna. | `src/pending.ts` (baru), `src/uid.ts` | Uji unit: poll yang datang di tengah op tidak membatalkan overlay. Respons gagal menghapus patch dan menyimpan `error`. Entri macet hilang setelah 60 detik. Antrean offline terkirim berurutan setelah tersambung lagi. |
| O2 | Server menerima `Idempotency-Key` di POST maintenance, users, dan versions (tabel kecil `idem(key, t, status, body)`, TTL 10 menit). Ack ulang yang dapat 409 "sudah di-ack" dianggap sukses oleh klien. | `server/index.ts`, `server/maintenance.ts`, `server/versions.ts`, `server/db.ts` | Uji server: POST yang sama dua kali menghasilkan satu baris. Retry setelah timeout tidak menggandakan jadwal. |
| O3 | Ack dan catatan alarm: baris langsung berstatus `ack` (`ack_by` = saya) atau catatannya langsung tampil. `alarmAction` memakai O1. | `src/alarms.ts`, `src/pages/AlarmSplit.tsx`, `src/pages/DeviceDetail.tsx` | Playwright: route `/api/alarms/*/ack` ditunda 2 detik, status berubah < 100 ms setelah klik. Route dibuat 500, baris kembali `Terbuka` dengan alasan + toast "Coba lagi", dan retry berhasil. |
| O4 | Maintenance buat dan hapus: jadwal baru langsung muncul (id sementara, garis putus). Hapus langsung menyembunyikan baris, dengan Urungkan di toast. Perangkat terdampak langsung tidak dimerahkan di peta. | `src/alarms.ts`, `src/pages/Alarms.tsx` | Sama seperti O3, plus peta langsung ikut aturan maintenance tanpa menunggu poll 20 detik. |
| O5 | Simpan versi: entri baru langsung ada di HistoryPanel (garis putus). Restore: isi versi di-prefetch (`api.versionData`) saat baris di-hover atau dipilih, supaya bisa langsung tampil. Pratinjaunya memakai infrastruktur diff/time-travel yang sudah ada (`diffStore.ts`, `DiffLayer2d`, `diff3d`), bukan pratinjau baru. Editor dikunci sampai sync Yjs membawa hasil restore. Server sudah menyimpan versi "Sebelum dikembalikan" sebelum restore (`server/versions.ts:123`), dan versi itulah target Urungkan. | `src/live.ts`, `src/components/HistoryPanel.tsx`, `src/diffStore.ts` | Restore yang ditunda 3 detik langsung menampilkan isi versi. Restore yang gagal mengembalikan peta ke dokumen sebelumnya tanpa reload. Urungkan memulihkan keadaan sebelum restore. |
| O6 | Upload denah: pratinjau `URL.createObjectURL` langsung dipasang di underlay, lalu ditukar ke file server setelah upload selesai. Gagal = underlay dilepas + alasan. Object URL di-revoke. | `src/plan.ts`, `src/planActions.ts`, `src/components/UnderlayLayer.tsx` | Upload 5 MB dengan jaringan "Slow 3G" langsung menampilkan denah. Tidak ada object URL yang bocor (diuji dengan spy `revokeObjectURL`). |
| O7 | Kelola pengguna dan role: baris baru atau role baru langsung tampil. Izin tetap ditegakkan server: kalau ditolak, baris kembali + alasan. | `src/pages/Access.tsx` | Playwright 403 mengembalikan role lama dengan alasan dari server. |
| O8 | Ganti password: form langsung tertutup + toast "Password diganti". Gagal (password lama salah) = form terbuka lagi dengan isian tetap, error di bawah field. **Risiko yang disetujui:** pengguna sempat melihat "sukses" sekitar 200 ms sebelum dibalik. | `src/pages/Account.tsx` | Password lama yang salah membuka form kembali dengan fokus di field lama. |
| O9 | Penolakan edit Yjs terlihat. Server sudah menulis `menolak N perubahan dari <nama>: ...` ke log Yjs. Entri itu diberi field `k: [kind, key][]` dan `by: <username>`, karena mencocokkan lewat nama tampilan rapuh. Klien mengamati `logArr`, dan untuk entri dengan `by` = username saya menampilkan toast dengan alasan + tombol "Lihat" (terbang ke entitas). Entitas yang direvert berkedip garis merah sekali di peta (paint property) dan 3D (uniform). Viewer tidak termasuk: UI menyembunyikan edit lewat `canEdit`, dan server membuang tulisan viewer sebelum validator (`server/collab.ts:13`). | `server/validate.ts`, `src/collab.ts`, `src/components/ui/Toast.tsx` | Uji: editor yang memindah perangkat ke lantai yang tidak ada menerima toast berisi alasannya dalam < 1 detik setelah revert. |
| O10 | Tanda khas pending. Spinner `loading` dan `busy` di tombol mutasi server dihapus (daftar file di S12; tombol ekspor tidak ikut). Item pending memakai `data-pending` → garis putus hairline + teks muted "menunggu server". `ConnectionStatus` saat offline menampilkan jumlah aksi tertunda (HTTP dari O1 + transaksi Yjs lokal sejak putus). | `src/components/ui/ConnectionStatus.tsx`, halaman di S12 | Di file S12 tidak tersisa `loading=` atau `setBusy` untuk mutasi server. Offline + 3 aksi menampilkan "3 perubahan menunggu koneksi". |

## Fase M: migrasi Astryx per permukaan (paralel per baris setelah F; satu worktree per baris)

Urutan dari panduan Astryx: frame dulu, lalu primitif, lalu halaman. Setiap halaman sekaligus menjalani 9 pass unslop dan memperbaiki temuan S1–S12 yang ada di halaman itu.

| NN | Pekerjaan | File utama | Selesai kalau |
|----|-----------|------------|---------------|
| M1 | Frame: `AppShell` + `SideNav` (seksi Operasi/Data, badge alarm) + `TopNav` (breadcrumb, cari ⌘K, tema) + `MobileNav` | `src/shell/Shell.tsx` | Sidebar: baris 32–36 px, jarak 2–4 px. Lebar 375 px tanpa scroll horizontal. Fokus kembali ke pemicu setelah menu ditutup. |
| M2 | `CommandPalette` Astryx menggantikan versi sendiri. Sumber data (perangkat, gedung, rute) tetap di kode aplikasi. | `src/components/CommandPalette.tsx` | Keyboard: buka, ketik, pilih, Esc, fokus kembali (uji Playwright) |
| M3 | Toast global lewat `useToast` + `ToastViewport` di root, dengan `endContent` untuk Urungkan dan Coba lagi. Antarmuka `toast()` lama tetap ada sebagai fungsi tipis sampai M10. Perilaku dari `13a280c` dipertahankan: Urungkan hanya membatalkan hapusannya sendiri. | `src/components/ui/Toast.tsx` | Semua pemanggil toast memakai viewport yang sama. Maksimal 3 bertumpuk. Uji Urungkan dari `13a280c` tetap hijau. |
| M4 | Ringkasan (Overview) + Pemantauan: `Card`, `Table`, `StatusDot`. Grafik recharts tetap dipakai, tapi warnanya dari token data-viz Astryx. Perbaikan S3, S9, S11. | `src/pages/Overview.tsx`, `src/pages/Monitoring.tsx`, `src/formwork/*Chart.tsx` | Satu grafik utama per layar. Angka sans dengan `tabular-nums`. |
| M5 | Alarm, AlarmSplit, Anomali: `Table`, `TabList`, `SegmentedControl`, `TextInput`. Perbaikan S1, S5, S6, S8. | `src/pages/Alarm*.tsx`, `src/pages/Anomalies.tsx` | Maksimal satu elemen aksen per layar di luar seleksi |
| M6 | Perangkat + detail perangkat + RackSection/PortGrid | `src/pages/Devices.tsx`, `src/pages/DeviceDetail.tsx`, `src/components/{RackSection,PortGrid,RackElevation}.tsx` | Semua tabel memakai `Table` Astryx. Tidak ada `<table>` buatan sendiri. |
| M7 | Laporan, Akses, Akun, Login: `FormLayout`, `Field`, `TextInput`, `Selector`, `AlertDialog` | `src/pages/{Laporan,Access,Account}.tsx`, `src/account/*` | Login bisa dipakai dengan keyboard saja. Error tampil di bawah field. |
| M8 | Permukaan di atas peta: DevicePanel, Hud, FloorSwitcher, Toolbar, TwinViewBar, ReplayBar, TelemetryControls. Panel Jelajah memakai `ListItem` (S7). Kontrol top bar non-pill (S10). | `src/components/*.tsx` (non-editor), `src/pages/DigitalTwin.tsx`, `src/pages/MapPanel.tsx` | Semua panel melayang memakai satu gaya permukaan. Klik di peta tidak tertahan panel (uji `mapPick`). |
| M9 | Editor: EditorPanel, inspectors, BulkDevice, PinEditForm, SelectionInspector. Ini area paling padat, jadi kerjakan paling akhir. | `src/components/editor/*`, `src/components/{EditorPanel,inspectors,PinEditForm}.tsx` | `scripts/e2e-interact.sh` hijau. Pintasan editor tidak bentrok dengan pintasan bawaan Astryx. |
| M10 | Bersih-bersih: hapus `src/components/ui/*`, `src/formwork/ui.tsx`, `buttonStyles`, `fieldStyles`, dan alias token yang tidak dipakai lagi. Perbarui ratchet `scripts/ui-gate.colors`. | `src/components/ui/`, `src/formwork/` | `grep -rn "components/ui\|formwork/ui" src` = 0. Ratchet warna mentah turun, tidak naik. |

## Fase H: Hairline (setelah F6; satu figur per layar, total 7 figur di seluruh aplikasi, tidak ditambah lagi)

| NN | Pekerjaan | File utama | Selesai kalau |
|----|-----------|------------|---------------|
| H1 | Login: `Padlock`, shackle-nya terangkat saat pointer mendekat. Diletakkan di samping form, bukan di belakangnya. | halaman login di `src/account/*` | Teks label figur dalam bahasa Indonesia (`label`). Form tetap terbaca di 375 px (figur pindah ke atas, lebih kecil). |
| H2 | Empty state (lewat `EmptyState` Astryx, slot ilustrasi): alarm kosong = `Router`, lantai tanpa perangkat = `Elevator`, pencarian tanpa hasil = `Query`, rack kosong = `Cabinet`, riwayat versi kosong = `Branches` | `src/pages/Alarms.tsx`, `src/components/{DevicePanel,RackSection,HistoryPanel,CommandPalette}.tsx` | Setiap empty state punya satu kalimat + satu aksi. Figur dimuat lazy (tidak masuk bundle awal). |
| H3 | Kiosk: `Hub` dengan `play` saat semua sehat. Figur hilang begitu ada perangkat mati, karena layar harus menunjukkan masalahnya. | `src/pages/Kiosk.tsx` | `prefers-reduced-motion` membuat figur diam. Terbaca dari 3 m. |

## Fase V: verifikasi dan deploy

| NN | Pekerjaan | Selesai kalau |
|----|-----------|---------------|
| V1 | Uji Playwright khusus optimistic: setiap aksi O3–O8 dijalankan dengan route tertunda 2 detik, route 500, dan offline. Masing-masing memeriksa: UI < 100 ms, rollback + alasan, retry tanpa duplikat. | `tests/e2e/optimistic.spec.ts` hijau |
| V2 | `scripts/ui-gate.sh` penuh (typecheck, lint, test, build Docker, screenshot + axe) terhadap :5175 | Exit 0. Tidak ada pelanggaran axe tingkat serious/critical baru. |
| V3 | Checklist unslop per halaman, lalu template check: kalau nama produk ditukar, layar tidak lagi cocok | Tiap halaman punya satu catatan lolos di `.scratch/optimistic-ui/audit.md` |
| V4 | Deploy alpha: backup volume `campus-netmap-alpha` dulu, build image `campus-netmap:alpha-optimistic-<sha>`, ganti container | Login + ack alarm + geser perangkat dicoba manual di :5175 |

## Urutan dan paralelisme

1. F1–F6 serial di branch `optimistic/int` dari `alpha`.
2. O1–O2 serial setelah F1, karena semua baris O bergantung padanya.
3. Setelah itu boleh paralel (swarm, satu worktree per baris): O3–O9, M1–M3, H1.
4. M4–M8 setelah M1–M3, lalu H2–H3. M9 sendirian.
5. M10 → O10 → V1–V4.

Aturan swarm: worker tidak menyentuh container alpha atau DB SQLite, tidak `npm install` (symlink `node_modules` dari induk), tidak push, dan menjalankan `graphify query` sebelum membaca kode.

## Risiko

- **Ukuran.** Sekitar 19 ribu baris UI ikut dimigrasi. Kalau M terlalu berat, F + O + H tetap bisa dikirim lebih dulu karena berdiri sendiri.
- **Astryx 0.7.x belum 1.0.** API bisa berubah, jadi versi dipin persis dan upgrade dilakukan sebagai tugas terpisah.
- **Peta dan 3D** membaca warna dari token. F4 harus selesai sebelum token lama dihapus di M10.
- **O8 password optimistic** sempat menampilkan sukses palsu sebelum dibalik. Ini dipilih secara sadar.
- **O5 restore optimistic** memakai pratinjau baca-saja. Dokumen Yjs tidak ditulis klien, supaya tidak bentrok dengan restore di server.
- **Riset.** Belum ada riset web di luar `npm`/`gh` dan dokumentasi CLI Astryx. Pola optimistic diambil dari kode proyek dan React 19 (`useOptimistic` tidak dipakai, karena overlay harus bertahan melewati poll 20 detik).

# Aturan desain Campus NetMap

Satu halaman aturan untuk tiap kontrol, menu, dan tampilan. Kalau ragu, ikuti aturan ini, bukan kebiasaan file di sebelahnya.
Token (warna, radius, tipe, jarak) hanya ada di `@theme` `app/globals.css` ([design-tokens.md](design-tokens.md), [tailwind-tokens.md](tailwind-tokens.md), [ui-radius.md](ui-radius.md)). Gaya ditulis dengan kelas Tailwind v4; kontrol memakai primitif `src/ui/`. Galeri semua primitif di terang dan gelap: `/dev/ui` (hanya dev, atau build produksi dengan `NETMAP_DEV_PAGES=1`).
Aturan yang bisa dicek mesin dijaga oleh `tests/tailwind/rules.ts` (dijalankan `tests/tailwind/designSystem.test.ts`; `tests/tailwind/meta.test.ts` memastikan tiap aturan menangkap contoh pelanggarannya).

## 1. Ukuran kontrol: dua tingkat, ditentukan oleh tempatnya

| Tingkat | `size` | Tinggi | Dipakai di |
|---|---|---|---|
| Halaman | `md` | 32 px (44 px di layar sentuh) | Aksi kepala halaman, pita/tab halaman, bilah alat di atas isi, isian formulir halaman dan dialog, kaki dialog, tombol di keadaan kosong/galat halaman |
| Panel | `sm` | 28 px (44 px di layar sentuh) | Di dalam kartu, panel samping, kepala daftar, baris daftar/tabel, kepala panel detail (pane kanan halaman terbelah), properti editor, popover, menu |

- Satu baris = satu tingkat. Tombol, segmen, selector, dan isian yang berdampingan memakai `size` yang sama.
- `size` selalu ditulis eksplisit pada `Button`, `IconButton`, `ToggleButton`, `SegmentedControl`, `Selector`, `TextInput` (dijaga aturan 6). Bawaan komponen tidak dipakai, supaya ukuran tidak berubah diam-diam.
- `lg` tidak dipakai. Tombol utama ponsel (48 px) lewat gaya halaman yang ada, bukan `lg`.
- Kontrol peta (kapsul mengambang di atas peta, bilah alat twin termasuk segmen Peta/Topologi) adalah keluarga sendiri: 36 px, kapsul, material peta.
- Layar sentuh (`pointer: coarse`): semua kontrol, tab, dan segmen 44 px, tanpa penyesuaian per halaman. Primitif memakai `h-ctl` / `h-ctl-sm`; kontrol lain bertinggi tetap di bawah 44 px wajib punya `coarse:h-11` (aturan 10).

## 2. Varian tombol: satu arti per varian

| Varian | Arti | Batas |
|---|---|---|
| `primary` | Aksi utama tampilan (Simpan, Tambah pengguna) | Paling banyak satu per tampilan atau dialog |
| `secondary` | Semua aksi lain yang berteks | Bawaan untuk tombol berteks |
| `ghost` | Tombol ikon di bilah alat, aksi teks tersier (Lihat semua, Batal di samping primer, tutup) | Jangan untuk aksi penting |
| `destructive` | Konfirmasi akhir yang menghapus atau mencabut | Hanya di langkah konfirmasi, bukan tombol pemicu pertama |

- `variant` selalu ditulis eksplisit pada `Button` (aturan 6).
- Semua tombol kapsul (tema). Lebar mengikuti isi. Penuh lebar hanya untuk: aksi utama di ponsel, dan satu-satunya aksi di kaki panel.
- Ponsel: paling banyak dua tombol sama lebar per baris; aksi ketiga pindah ke kepala sebagai `ghost`, tidak menggantung sendiri.
- Ikon di tombol berteks: di kiri label, ukuran bawaan komponen. Tombol ikon saja (`IconButton`) wajib `label` (aksesibilitas) dan tooltip.

## 3. Pemberitahuan

- Semua pesan inline (peringatan, galat, info, sukses) memakai `Notice` dari `src/ui/` dengan `status` eksplisit.
- Bentuk: isi netral (`bg-fill-tertiary`) + garis rambut, radius ubin 12. Hanya ikon yang berwarna status. Judul tebal, deskripsi abu.
- Aksi: tombol `secondary size="sm"` di kanan. Saat sempit turun di bawah teks, sejajar tepi teks.
- Toast (`useToast` dari `src/ui/`) untuk hasil aksi sesaat, Notice untuk keadaan yang bertahan.

## 4. Warna

- Aksen biru hanya untuk: tombol primer, keadaan terpilih (tab, item nav, baris), tautan, cincin fokus.
- Warna status (merah/kuning/hijau) hanya untuk titik status, ikon status, angka hitungan, dan garis data. Tidak untuk latar pita atau kartu.
- Permukaan: chrome (bilah atas, sidebar) = `bg-bar`; halaman = `bg-bg`; kartu = `bg-surface`; halaman terbelah = `bg-split` (terang: putih seperti Mail; gelap: hitam halaman, sama dengan dasbor). Pemisah = garis rambut, bukan beda warna.
- Garis: satu warna (`border-hairline`, sama dengan `--rule-color` pada utilitas `rule-t/b/l/r`) dan satu tebal (1 px) untuk bilah, sidebar, daftar, dan kartu.
- Utilitas warna hanya memakai warna tema; skala bawaan Tailwind (`bg-red-500`, `text-white`) dilarang (aturan 3).
- Tanpa hex/rgb/hsl/oklch di komponen (aturan 2). Hex hanya di `app/globals.css`, `src/mapPalette.ts` (warna peta untuk MapLibre dan PDF), `themeColor` di `app/layout.tsx`, dan halaman login server `server/auth.ts` (berdiri sendiri, tanpa bundel).

## 5. Tipe

- Ukuran hanya dari skala tema (`text-micro`, `text-caption`, `text-body`, `text-secondary`, `text-body-lg`, `text-title`, `text-detail`, `text-page`, `text-value`) atau `var(--text-*)`, tanpa angka lepas (aturan 4 dan 13; kecuali dokumen PDF di `report.ts`). `text-xs/sm/lg` tidak ada.
- Ketebalan hanya `font-body`, `font-title`, `font-figure` (atau `var(--font-weight-*)`). Angka yang berbaris memakai `tabular-nums`.
- Judul halaman = `PageHeader`. Satu h1 per halaman (aturan 9). Subjudul tidak pernah dipotong elipsis.
- Status di bilah atas (alarm kritis) dan chip hitungan: isi netral, hanya titik dan angka berwarna status.

## 6. Jarak dan tata letak

- Kelipatan 4 px (`--spacing: 4px`, aturan 5). Jarak umum: `1`, `2`, `3`, `4`, `6`, `8` (4, 8, 12, 16, 24, 32 px). Nilai arbitrer (`p-[13px]`) dilarang (aturan 1). 1-2 px hanya koreksi optik, dan hanya kelas yang terdaftar di `OPTICAL_ALLOW` (`tests/tailwind/rules.ts`).
- Talang isi = `--split-x` (`px-split`; 16 ponsel, 32 desktop). Judul bilah atas, h1, kepala daftar, dan isi baris mulai di talang yang sama.
- Kepala halaman: judul dan deskripsi kiri, aksi kanan, sejajar baris judul. Di ponsel aksi utama turun di bawah, penuh lebar.
- Ritme vertikal: judul ke subjudul 0; kepala halaman ke isi 24 px desktop, 16 px ponsel; di pita halaman terbelah 16 px.
- Isi pane detail rata kiri di talang (`--split-x`), lebar maksimal 960, tidak di tengah.
- Ubin KPI di semua halaman lewat `KpiTiles` (kartu putih/abu gelap + garis rambut), tidak ada gaya ubin kedua.
- Pemisah baris daftar mulai di tepi teks judul baris (`SplitOption lead` = lebar ikon/titik/avatar + jarak); baris terakhir tanpa garis.

## 7. Bentuk

- Kontrol interaktif = kapsul (`rounded-pill`). Kartu 18 (`rounded-card`), ubin/popover/menu 12 (`rounded-tile`), baris/isian 10 (`rounded-ctl`) ([ui-radius.md](ui-radius.md)). Radius bawaan Tailwind (`rounded-md/lg/xl`) dilarang (aturan 8).
- Fokus: cincin aksen 2 px hanya untuk papan ketik (`:focus-visible`); klik pointer tidak meninggalkan cincin.

## 8. Efek dan mode gelap

- Tanpa kelas "slop": `backdrop-*`, `blur`, `transition-all`, bayangan bawaan, gradien (aturan 12). Mode gelap hanya lewat `light-dark()` dan varian `dark:` dari `app/globals.css` (aturan 11).

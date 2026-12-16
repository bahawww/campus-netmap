# Aturan desain Campus NetMap

Satu halaman aturan untuk tiap kontrol, menu, dan tampilan. Kalau ragu, ikuti aturan ini, bukan kebiasaan file di sebelahnya.
Token (warna, radius, tipe) ada di `src/formwork/tokens.css` dan tema netmap ([design-tokens.md](design-tokens.md), [ui-radius.md](ui-radius.md)).
Aturan yang bisa dicek mesin dijaga oleh `tests/properties/designRules.prop.test.ts`.

## 1. Ukuran kontrol: dua tingkat, ditentukan oleh tempatnya

| Tingkat | `size` | Tinggi | Dipakai di |
|---|---|---|---|
| Halaman | `md` | 32 px (44 px di layar sentuh) | Aksi kepala halaman, pita/tab halaman, bilah alat di atas isi, isian formulir halaman dan dialog, kaki dialog, tombol di keadaan kosong/galat halaman |
| Panel | `sm` | 28 px (44 px di layar sentuh) | Di dalam kartu, panel samping, kepala daftar, baris daftar/tabel, kepala panel detail (pane kanan halaman terbelah), properti editor, popover, menu |

- Satu baris = satu tingkat. Tombol, segmen, selector, dan isian yang berdampingan memakai `size` yang sama.
- `size` selalu ditulis eksplisit pada `Button`, `IconButton`, `ToggleButton`, `SegmentedControl`, `Selector`, `TextInput`. Bawaan komponen tidak dipakai, supaya ukuran tidak berubah diam-diam.
- `lg` tidak dipakai. Tombol utama ponsel (48 px) lewat gaya halaman yang ada, bukan `lg`.
- Kontrol peta (kapsul mengambang di atas peta, bilah alat twin termasuk segmen Peta/Topologi) adalah keluarga sendiri: 36 px, kapsul, material peta.
- Layar sentuh (`pointer: coarse`): semua kontrol, tab, dan segmen 44 px (`tokens.css`), tanpa penyesuaian per halaman.

## 2. Varian tombol: satu arti per varian

| Varian | Arti | Batas |
|---|---|---|
| `primary` | Aksi utama tampilan (Simpan, Tambah pengguna) | Paling banyak satu per tampilan atau dialog |
| `secondary` | Semua aksi lain yang berteks | Bawaan untuk tombol berteks |
| `ghost` | Tombol ikon di bilah alat, aksi teks tersier (Lihat semua, Batal di samping primer, tutup) | Jangan untuk aksi penting |
| `destructive` | Konfirmasi akhir yang menghapus atau mencabut | Hanya di langkah konfirmasi, bukan tombol pemicu pertama |

- `variant` selalu ditulis eksplisit pada `Button`.
- Semua tombol kapsul (tema). Lebar mengikuti isi. Penuh lebar hanya untuk: aksi utama di ponsel, dan satu-satunya aksi di kaki panel.
- Ponsel: paling banyak dua tombol sama lebar per baris; aksi ketiga pindah ke kepala sebagai `ghost`, tidak menggantung sendiri.
- Ikon di tombol berteks: di kiri label, ukuran bawaan komponen. Tombol ikon saja wajib `label` (aksesibilitas) dan tooltip.

## 3. Pemberitahuan

- Semua pesan inline (peringatan, galat, info, sukses) memakai `Notice` (`src/components/Notice.tsx`). `Banner` Astryx tidak dipakai.
- Bentuk: isi netral (`--fill-tertiary`) + garis rambut, radius ubin 12. Hanya ikon yang berwarna status. Judul tebal, deskripsi abu.
- Aksi: tombol `secondary size="sm"` di kanan. Saat sempit turun di bawah teks, sejajar tepi teks.
- Toast untuk hasil aksi sesaat, Notice untuk keadaan yang bertahan.

## 4. Warna

- Aksen biru hanya untuk: tombol primer, keadaan terpilih (tab, item nav, baris), tautan, cincin fokus.
- Warna status (merah/kuning/hijau) hanya untuk titik status, ikon status, angka hitungan, dan garis data. Tidak untuk latar pita atau kartu.
- Permukaan: chrome (bilah atas, sidebar) = `--bar-bg`; halaman = `--color-bg`; kartu = `--color-surface`; halaman terbelah = `--split-bg` (terang: putih seperti Mail; gelap: hitam halaman, sama dengan dasbor). Pemisah = garis rambut, bukan beda warna.
- Garis: satu warna (`--hairline` = `--rule-color` = border tema) dan satu tebal (1 px) untuk bilah, sidebar, daftar, dan kartu.
- Tanpa hex/rgb di komponen (dijaga `tests/shim.test.ts`).

## 5. Tipe

- Ukuran hanya dari skala `t.*` (`src/styles/ui.ts`) atau `var(--text-*)`, tanpa angka lepas (dijaga tes; kecuali dokumen PDF di `report.ts`): `micro`, `caption`, `body`, `secondary`, `bodyLg`, `title`, `detail`, `page`, `value`.
- Ketebalan hanya `fw.body`, `fw.title`, `fw.figure` (atau `var(--font-weight-*)`). Angka yang berbaris memakai `tabular-nums`.
- Judul halaman = `PageHeader`. Satu h1 per halaman. Subjudul tidak pernah dipotong elipsis.
- Status di bilah atas (alarm kritis) dan chip hitungan: isi netral, hanya titik dan angka berwarna status.

## 6. Jarak dan tata letak

- Kelipatan 4 px (dijaga tes). Jarak umum: 4, 8, 12, 16, 24, 32. 1-2 px hanya koreksi optik.
- Talang isi = `--split-x` (16 ponsel, 32 desktop). Judul bilah atas, h1, kepala daftar, dan isi baris mulai di talang yang sama.
- Kepala halaman: judul dan deskripsi kiri, aksi kanan, sejajar baris judul. Di ponsel aksi utama turun di bawah, penuh lebar.
- Ritme vertikal: judul ke subjudul 0; kepala halaman ke isi 24 px desktop, 16 px ponsel; di pita halaman terbelah 16 px.
- Isi pane detail rata kiri di talang (`--split-x`), lebar maksimal 960, tidak di tengah.
- Ubin KPI di semua halaman lewat `KpiTiles` (kartu putih/abu gelap + garis rambut), tidak ada gaya ubin kedua.
- Pemisah baris daftar mulai di tepi teks judul baris (`SplitOption lead` = lebar ikon/titik/avatar + jarak); baris terakhir tanpa garis.

## 7. Bentuk

- Kontrol interaktif = kapsul. Kartu 18, ubin/popover/menu 12, baris/isian 10 ([ui-radius.md](ui-radius.md)).
- Fokus: cincin aksen 2 px hanya untuk papan ketik (`:focus-visible`); klik pointer tidak meninggalkan cincin.

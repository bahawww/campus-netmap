# Peta tes penjaga: era StyleX/Astryx ke era Tailwind

Penjaga baru: `tests/tailwind/` (aturan di `rules.ts`, pemindai `scan.ts`, bukti di `meta.test.ts` + `fixtures/`).
Jalankan: `npx vitest run tests/tailwind`. Tiap aturan punya fixture pelanggaran yang wajib tertangkap dan contoh bersih yang wajib lolos.

## Cakupan dan prinsip Fase 3 (setengah-porting)

- Berkas dijaga bila ada di `app/`, `src/ui/`, atau berkas `src/` lain yang punya `className` bergaya Tailwind. Berkas StyleX/Astryx murni di `src/` tidak dipindai sama sekali.
- Berkas campuran (impor `@stylexjs`/`@astryxdesign` + kelas Tailwind) tidak diblokir: hanya string kelas, atribut `style={{}}`, dan tag primitif `src/ui` yang diperiksa. Isi `stylex.create/defineVars/...(...)` dikosongkan sebelum aturan hex/rgb. Primitif Astryx lama tidak dikenai syarat `size`/`variant` (hanya impor dari `src/ui`). Bukti: `half-ported.tsx` di meta test.
- Aturan 7 (larang impor StyleX/Astryx) hanya untuk `app/` dan `src/ui/`.
- Tes lama tetap sampai Fase 4 dan diberi komentar `dihapus di Fase 4, pengganti: ...` di baris awal berkas.

## Aturan baru

| # | Aturan | Sumber |
|---|---|---|
| 1 | tanpa nilai arbitrer (`[13px]`, `bg-(--x)`) | design-rules §4-6 |
| 2 | tanpa hex/rgb/hsl/oklch di `.ts/.tsx`; CSS di `app/` hanya `globals.css` | §4 |
| 3 | utilitas warna hanya warna tema (tanpa `text-gray-500`, `bg-white`) | §4 |
| 4 | tanpa `text-xs/sm/..` dan `font-bold/medium/..` | §5 |
| 5 | jarak kelipatan 4 px (`p-0.5`/`gap-0.5` izin optik 2 px) | §6 |
| 6 | primitif `src/ui` wajib prop: Button `size,variant`; IconButton `size,label`; ToggleButton/Selector/TextInput `size`; SegmentedControl `size,label`; Notice `status`; StatusDot `variant,label` | §1, §2 |
| 7 | tanpa impor StyleX/Astryx di `app/` dan `src/ui/` | arsitektur |
| 8 | radius hanya none/chip/inset/ctl/tile/card/frame/pill/full | ui-radius.md |
| 9 | satu `<h1>` per berkas layar (beberapa hanya dengan penanda `h1-bersyarat`); primitif `src/ui` tanpa `<h1>` | §5 |
| 10 | kontrol interaktif `h-6..h-10` wajib `coarse:h-11` (atau `h-ctl`/`h-ctl-sm`) di string kelas yang sama | §1 |
| 11 | gelap hanya lewat `dark:`: tanpa `@media prefers-color-scheme`, `@variant dark`, selektor `.dark` di CSS lain; `globals.css` wajib memuat varian standar | `src/theme.ts` |
| 12 | tanpa slop: `backdrop-*`, `blur`, `transition-all`, bayangan bawaan, gradien | shim.test |
| 13 | `style={{}}` tanpa `fontSize/fontWeight` angka dan jarak bukan kelipatan 4 | §5, §6 |
| 14 | `@theme` tertutup: reset skala bawaan, `--spacing: 4px`, skala tipe/ketebalan/radius dari daftar | §5, §6, §7 |
| 15 | setiap `var(--x)` punya definisi | styleVars.test |

Primitif baru dengan prop wajib: tambahkan satu baris di `REQUIRED` (`rules.ts`) dan satu pelanggaran di `fixtures/r6-primitives.tsx`.

## Peta tes lama ke baru

| Tes lama | Melindungi | Pengganti | Catatan |
|---|---|---|---|
| `shim.test.ts` | satu sumber warna, tanpa hex/rgb, tanpa kelas slop/palet bawaan | aturan 2, 3, 12 | |
| `properties/designRules.prop.test.ts` | `size`/`variant` eksplisit, Notice bukan Banner, tipe tertutup, jarak 4 px | aturan 4, 5, 6, 7, 13 | sisa (kapsul, ellipsis, rata kiri) = pemeriksaan teks kode lama, hilang saat berkas dipindah; perilakunya dijaga tes layar |
| `radius.test.ts` | skala radius tertutup | aturan 8, 14 | |
| `properties/roundedFull.prop.test.ts` | tanpa radius bundar buatan sendiri | aturan 8, 14 | |
| `headings.test.ts` | satu h1 per halaman | aturan 9 | pemeriksaan teks `stylex.props` ikut dihapus; keberadaan h1 per rute dicek e2e/vitest layar |
| `primitives.test.ts` | primitif bersih dari kelas terlarang | aturan 3, 12 | bagian Toast Astryx: `tests/ui/` (belum ada, milik worker Toast) |
| `coarseSegments.test.ts` | 44 px di layar sentuh | aturan 10 | |
| `cascadeParity.test.ts` | kisi 4 px, tinggi 28/30 px | aturan 5, 10 | |
| `styleVars.test.ts` | token CSS yang dirujuk ada | aturan 15 | aturan 15 mengabaikan `src/themes/` dan `src/styles/astryx-*` |
| `properties/breakpoints.prop.test.ts` | titik putus sama Tailwind | aturan 14 (reset breakpoint) | nilai `--breakpoint-*` dijaga `tests/ui/tokens.test.ts` bila ada |
| `properties/s5Parity.prop.test.ts` | paritas StyleX vs Tailwind | tidak ada | hilang bersama StyleX |
| `houseStylex.test.tsx`, `stylexHouse.test.tsx`, `twinStylex.test.tsx`, `stylex.test.tsx` | perilaku kompilator StyleX | tidak ada (aturan 7 menjaga `src/ui`) | |
| `properties/stylex{Container,MediaOrder,Prefix,Shorthand}.prop.test.ts` | jebakan kompilator StyleX | tidak ada | |
| `properties/mapFloatDeadStyles.test.ts` | kunci StyleX kalah oleh `.nm-map-float` | tidak ada | |
| `properties/iconShrink.prop.test.ts` | ikon berukuran punya `shrink-0` | tidak ada di sini; `shrink-0` ada di komponen `src/ui` | cakupan berkas yang dipindah: tinjau saat PR Fase 3 |
| `properties/s9Lapisan.prop.test.tsx` | ToggleButton Astryx | `tests/ui/` | |
| `astryxPins.test.ts` | pin kelas hash Astryx | tidak ada | |
| `astryxId.test.tsx` | teks Indonesia bawaan Astryx | `tests/ui/` | |
| `editorKeysAstryx.test.tsx` | pintasan editor mengabaikan kontrol | `tests/ui/` | |
| `toastAstryx.test.tsx` | Toaster di atas Astryx | `tests/ui/` (Toast) | |

Tes yang tidak diberi komentar (`coarsePointer`, `pages6a/b/c`, `render`, `palette`, dst.) menguji perilaku atau logika, bukan gaya; tetap hidup, dan akan diubah bersama berkas yang dipindah.

## Menulis aturan baru

1. Tambah objek di `RULES` (`tests/tailwind/rules.ts`) dengan `id` berikut.
2. Tambah fixture pelanggaran `fixtures/rNN-*.tsx` dan daftarkan di `VIOLATIONS` (`meta.test.ts`). Tes memastikan setiap berkas fixture terpakai.
3. Pastikan `clean.tsx` dan `half-ported.tsx` tetap lolos.

# Aturan sudut (border radius)

Satu sumber kebenaran untuk sudut semua elemen di campus-netmap.

> **Semua kontrol interaktif kapsul (15 Des 2026):** tombol (semua varian), tombol ikon, input toolbar, Segmented (trek + jempol), Selector, ToggleButton, chip, dan pil tab memakai `--radius-pill` / tema 9999px; kartu, panel, dialog, baris daftar dan peta tetap persegi panjang membulat. Aturan 5 di bawah tidak berlaku lagi.
>
> **Arah Apple (14 Des 2026) menggantikan nilai di bawah:** `--radius-card` 18px (kartu, panel, popover), `--radius-tile` 12px (KPI tile, blok isi), `--radius-ctl` 10px (tombol toolbar, input), `--radius-inset` = ctl − 2 (8px), `--radius-pill` 980px. CTA utama dan tombol sekunder sekarang kapsul (aturan 5 dicabut untuk tombol teks utama/sekunder). Semua nilai ada di blok `@theme` `app/globals.css` (juga `--radius-chip` 4px, `--radius-frame` = card, `--radius-check` 8px); skala radius bawaan Tailwind direset, jadi hanya kelas `rounded-<token>` ini yang ada (dijaga aturan 8 di `tests/tailwind/rules.ts`).

## Skala

| Token | Nilai | Dipakai untuk |
|---|---|---|
| `rounded-none` | 0 | Elemen yang menempel ke tepi wadahnya (sel tabel, isi yang di-clip wadah) |
| `rounded-chip` | 4px | Elemen kecil di dalam teks atau kontrol: `kbd`, checkbox, tag/kode inline, tombol ikon kecil di dalam input, link fokus |
| `rounded-inset` | 6px | Item di dalam wadah `ctl` yang berjarak `p-0.5` (2px): isi Segmented, Tabs, `seg` |
| `rounded-ctl` | 8px | Semua kontrol interaktif: tombol teks, tombol ikon, tombol peta, input, select, menu item, item navigasi, chip filter; juga blok isi di dalam kartu (peta pratinjau, grafik, daftar kelompok, skeleton) |
| `rounded-card` | 12px | Permukaan setara kartu: kartu, KPI tile, panel, popover, menu dropdown, banner/peringatan, empty/error state, panel kaca di atas peta, popup MapLibre |
| `rounded-frame` | 16px | Permukaan paling luar yang membungkus kartu: dialog/modal |
| `rounded-full` | kapsul/lingkaran | Hanya elemen non-interaktif yang bentuknya mengikuti tinggi: badge status, penghitung, titik status, avatar, progress/meter bar, toast, indikator koneksi, handle editor bulat |

Nilai arbitrer (`rounded-[…]`) dan skala bawaan Tailwind (`rounded`, `rounded-sm/md/lg/xl/2xl/3xl`) dilarang.

## Aturan

1. **Setara = sama.** Elemen sejajar dalam satu baris/grid memakai token yang sama (contoh: semua kartu ringkasan `card`, bukan campuran `card` dan `frame`).
2. **Konsentris.** Elemen di dalam wadah berjarak kecil (jarak < radius wadah): radius isi = radius wadah − jarak, minimal 4px. Wadah `ctl` + `p-0.5` → isi `inset`; wadah `card` + `p-1` → isi `ctl`; wadah `frame` + `p-1` → isi `card`.
3. **Jarak besar = bebas.** Kalau jarak ≥ radius wadah (misal kartu `p-5`), isi memakai token sesuai jenisnya sendiri (kontrol tetap `ctl`), bukan hasil pengurangan.
4. **Isi tidak lebih bulat dari wadahnya.** Radius isi tidak boleh melebihi radius wadah.
5. **Kontrol interaktif tidak memakai kapsul.** Tombol, input, dan pill yang bisa diklik memakai `ctl` (atau `chip`/`inset` sesuai aturan 2), supaya semua kontrol punya sudut yang sama. Kapsul dipakai untuk status, bukan aksi. Pengecualian: tombol × kecil di dalam badge kapsul ikut kapsul (konsentris).
6. **Ukuran ikut skala.** Elemen ≤ 20px tinggi memakai `chip` atau `full`; kontrol 28–44px memakai `ctl`; permukaan memakai `card`/`frame`.
7. **Fokus mengikuti bentuk.** Outline fokus mengikuti radius elemen (bawaan browser); jangan beri radius khusus pada outline.
8. **Menu dan dropdown.** Wadah `card` dengan jarak `p-1`, item `ctl` (card 12 − p-1 4 = 8 = ctl). Jangan pakai `p-2` + item `chip`, supaya semua menu sama.
9. **Swatch legenda persegi** memakai `rounded-none`; `chip` pada kotak 8px membuatnya jadi lingkaran.
10. **Satu radius per elemen.** Jangan campur radius per sudut kecuali elemen menempel ke sisi wadah (misal header kartu yang di-clip: pakai `overflow-hidden` pada wadah, bukan radius per sudut). Pengecualian: lembar bawah (bottom sheet) yang menempel ke tepi bawah layar memakai `rounded-t-card`, sama dengan `src/ui/BottomSheet.tsx`.

## Referensi

- Rumus konsentris (radius luar = radius dalam + jarak): https://cloudfour.com/thinks/the-math-behind-nesting-rounded-corners/ dan https://jakub.kr/work/concentric-border-radius
- Apple, bentuk fixed/capsule/concentric (WWDC25 sesi 356): https://developer.apple.com/videos/play/wwdc2025/356/ dan https://developer.apple.com/documentation/swiftui/concentricrectangle
- Radix Themes, skala radius bertingkat untuk komponen: https://www.radix-ui.com/themes/docs/theme/radius
- Material Design 3, skala bentuk (none/extra-small/small/medium/large/full): https://m3.material.io/styles/shape/corner-radius-scale

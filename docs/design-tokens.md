# Token desain

Satu sumber: `app/globals.css`, satu blok `@theme static` (Tailwind v4). Semua token dinamai berdasarkan fungsi/perannya, bukan nama warna atau nomor skala.

| Perlu | Pakai |
|---|---|
| Permukaan | `canvas`, `surface`, `surface-subtle`, `surface-hover`, `surface-active`, `surface-split`, `surface-elevated`, `surface-selected`, `scrim` |
| Konten & teks | `fg`, `fg-muted`, `fg-subtle`, `fg-disabled` |
| Garis | `line`, `line-strong`, `line-input`, `line-warning` |
| Aksi & fokus | `action`, `action-hover`, `on-action`, `interactive`, `brand`, `focus-ring` (palet netral murni, tanpa ungu) |
| Status | `status-ok`, `status-warn`, `status-danger`, `status-unknown` (serta varian `-surface`, `-dot`, `on-danger`) |
| Seri grafik | `series-primary`, `series-secondary`, `series-tertiary`, `series-ok`, `series-warn`, `series-danger`, `series-muted` |
| Tipografi | Satu typeface (`Inter Variable`), tiga ukuran (`text-caption` 12/16, `text-body` 14/20, `text-heading` 24/32), dua bobot non-bold (`font-body` 400, `font-emphasis` 500) |
| Radius | `rounded-badge` (4), `rounded-inset` (8), `rounded-control` (12), `rounded-panel` (12), `rounded-card` (16), `rounded-pill` (980) |
| Elevasi | `shadow-none`, `shadow-popover`, `shadow-modal`, `shadow-focus` |
| Peta & keparahan | `src/mapPalette.ts` (`--map-ground`, `--sig-*`, `--sev-*`), dibaca `@theme` sebagai `map-ground`, `sig-*`, `sev-*` |
| Titik putus ponsel | varian `phone:` / `wide:` (700 px), JS: `usePhone()` (`src/shell/phone.ts`) |
| Layar sentuh | varian `coarse:` (`pointer: coarse`), atau `h-ctl` / `h-ctl-sm` (44 px di layar sentuh) |
| Gelap | `light-dark()` di token; kelas `.dark` di `<html>` memicu `color-scheme` |

Aturan `@theme`:

- Skala bawaan Tailwind (warna, teks, ketebalan, radius, bayangan, titik putus, animasi, easing) direset dengan `--*-*: initial`.
- `--spacing: 4px`: semua jarak kelipatan 4 px (`p-1` = 4, `p-2` = 8, `p-4` = 16).
- Warna dan elevasi memakai `light-dark()`, dicerminkan di `@layer base { :root, .dark { ... } }` agar skop `.dark` bersarang ikut membalik warna (`tests/tailwind/globalsCss.test.ts`).
- Penjaga otomatis di `tests/tailwind/rules.ts` memeriksa seluruh aturan ini di setiap `npm test`.

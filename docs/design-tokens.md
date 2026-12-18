# Token desain

Satu sumber: `app/globals.css`, satu blok `@theme static` (Tailwind v4). Tidak ada berkas token kedua dan tidak ada folder tema. Satu aksen: `--color-accent` (`light-dark(#0066CC, #0A84FF)`).

| Perlu | Pakai |
|---|---|
| Warna UI | kelas Tailwind dari token `--color-*` di `@theme` (`bg-surface`, `text-muted`, `border-hairline`, ...). Daftar lengkap: [tailwind-tokens.md](tailwind-tokens.md) |
| Warna peta, sinyal, keparahan | `src/mapPalette.ts` (satu-satunya hex di luar `app/globals.css`; `paletteCssVars()` menjadikannya `--map-ground`, `--sig-*`, `--sev-*`), dibaca `@theme` sebagai `map-ground`, `sig-*`, `sev-*` |
| Status jaringan | `status-normal`, `status-warning`, `status-down`, `status-unknown` |
| Gaya komponen | kelas Tailwind langsung di `className`; kontrol dari primitif `src/ui/` |
| Helper yang tidak bisa ditulis sebagai satu kelas | `@utility` di `app/globals.css` (mis. `h-ctl`, `z-modal`, `enter`, `rule-t`, `nm-material`) |
| Titik putus ponsel | varian `phone:` / `wide:` (700 px), JS: `usePhone()` (`src/shell/phone.ts`) |
| Layar sentuh | varian `coarse:` (`pointer: coarse`), atau `h-ctl` / `h-ctl-sm` yang sudah 44 px di layar sentuh |
| Gelap | `light-dark()` di token; kelas `.dark` di `<html>` hanya memicu `color-scheme`. Varian `dark:` hanya untuk beda struktur |

Aturan `@theme`:

- Skala bawaan Tailwind (warna, teks, ketebalan, radius, bayangan, titik putus, animasi, easing) direset dengan `--*-*: initial`. Hanya token app yang punya kelas, jadi `bg-red-500`, `text-sm`, `rounded-lg` tidak menghasilkan CSS.
- `--spacing: 4px`: semua jarak kelipatan 4 px (`p-1` = 4, `p-2` = 8, `p-4` = 16).
- `static`: semua variabel selalu dikeluarkan, karena CSS biasa (MapLibre, `nm-*`) dan gaya inline membacanya lewat `var()`.
- Warna dan bayangan memakai `light-dark()`. Nilainya dicerminkan di `@layer base { :root, .dark { ... } }` supaya skop `.dark` yang bersarang ikut membalik warna. `tests/tailwind/globalsCss.test.ts` menjaga kedua blok tetap sama dan hanya ada satu blok `@theme`.
- Token baru masuk ke bagian yang sesuai di blok `@theme` yang ada, bukan blok baru.

Kepadatan: jarak kelipatan 4, teks dasar 14 px (`text-body`), kontrol 32/28 px (44 px di layar sentuh), radius dari skala di [ui-radius.md](ui-radius.md).
Urutan cascade layer dideklarasikan sekali di `src/layers.css` (impor pertama `app/globals.ts`). Tema Tailwind masuk layer `theme`, utilitas masuk layer `utilities` yang paling akhir.

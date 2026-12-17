# Token desain

Satu sumber: tema Astryx **netmap** (`themes/netmap/`, hasil build di `src/themes/netmap/`, jangan diedit tangan). Satu biru: `#2B4FD6`.

| Perlu | Pakai |
|---|---|
| Warna UI | variabel `--color-*` (nama app di `src/formwork/tokens.css` menunjuk ke variabel tema) |
| Warna peta, sinyal, keparahan | `src/mapPalette.ts` (satu-satunya hex; `paletteCssVars()` menjadikannya `--map-ground`, `--sig-*`, `--sev-*`) |
| Gaya baru | StyleX (`stylex.create` + token `@astryxdesign/core/theme/tokens.stylex` + `src/styles/app.stylex.ts`), dipasang lewat `xstyle` atau `stylex.props` |
| Status jaringan | `net.up/warn/down/none` |
| Titik putus ponsel | `mq.phone` (700 px), JS: `usePhone()` |
| Gelap | `light-dark()` saja; kelas `.dark` hanya memicu `color-scheme` |

Kepadatan: spacing compact, teks 13 px, kontrol 32/28 px (44 px pada layar sentuh), radius 6/8/12.
Urutan cascade layer: `src/layers.css` (`stylex` di atas Astryx, di bawah utility Tailwind). Tema Tailwind v4 ada di `app/globals.css`, tetapi belum diimpor (Fase 2).

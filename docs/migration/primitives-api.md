# Peta API primitif: Astryx ke `src/ui`

Bagian per primitif. Fase 3 mengganti `import { X } from '@astryxdesign/core/X'` dengan `import { X } from '../ui'` (jalur relatif sesuai berkas).
Hitungan pemakaian dari `git grep` di 85 berkas (tag JSX `<X`, tanpa `src/ui`), basis `fd82903d`. "N" = jumlah tag yang memberi prop itu.

## Worker F2-W2: Button, IconButton, ToggleButton, SegmentedControl, Badge, StatusDot, Skeleton, Kbd, ProgressBar

### Penggantian mekanis yang berlaku di semua primitif

| Astryx | `src/ui` | Catatan |
|---|---|---|
| `xstyle={s.x}` (StyleX) | `className="..."` | Button 61, IconButton 5, ToggleButton 4, SegmentedControl 7, Skeleton 5. Gaya StyleX di pemanggil ditulis ulang ke kelas Tailwind di Fase 3 |
| `{...withClass('nm-x', {})}` | `className="..."` | ToggleButton 1 |
| `size` dinamis (`{size}`, `{tier}`) | tipe `'md' \| 'sm'` | Pemanggil harus menyempit ke dua tingkat |

### Button (163 tag)

| Prop Astryx | Dipakai | `src/ui` | Catatan |
|---|---|---|---|
| `label` | 163 | `label` | sama |
| `variant` | 163 | `variant` | `primary` 16, `secondary` 103, `ghost` 37, `destructive` 4 + ekspresi; sama |
| `size` | 163 | `size` | `sm` 135, `md` 18, dinamis 8. **`'lg'` 1x** (`src/toast.tsx:74`, `phone ? 'lg' : 'sm'`): ganti `'md'` (44 px di layar sentuh, 32 px di mouse; Astryx lg = 36/48) |
| `onClick` | 139 | `onClick` | sama (bukan `onPress`) |
| `icon` | 31 | `icon` | sama; dibungkus kotak 16 px, jangan beri `size` pada svg yang bergantung ukuran bawaan |
| `isDisabled` | 25 | `isDisabled` | sama; `disabled` asli untuk `<button>`, `aria-disabled` + `tabIndex=-1` untuk tautan |
| `type` | 20 | `type` | `submit` 12, `button` 8; bawaan `button` |
| `href` | 13 | `href` | sama |
| `width` | 13 | `width` | semua `"100%"` |
| `aria-expanded` / `aria-controls` | 10 / 5 | diteruskan | lewat `...rest` |
| `endContent` | 8 | `endContent` | sama |
| `as` | 8 | `as` | `SpaLink` 4, `RouterLink` 4; sama |
| `isLoading` | 7 | `isLoading` | sama. Seperti Astryx: `aria-busy` + `aria-disabled` (tetap di urutan Tab), pemuat di tengah, label tak terlihat tapi menjaga lebar, klik diblok, opasitas 1 |
| `tooltip` | 5 | `tooltip` | sama |
| `ref`, `onPointerEnter`, `onFocus`, `key` | 3, 2, 2, 1 | diteruskan | |
| `isIconOnly` | 1 | `isIconOnly` | sama |
| `target`, `rel` | 1, 1 | `target`, `rel` | sama |

### IconButton (31 tag)

| Prop Astryx | Dipakai | `src/ui` | Catatan |
|---|---|---|---|
| `label`, `icon`, `variant`, `size`, `onClick` | 31 | sama | `variant`: `ghost` 28, `secondary` 2 + 1 ekspresi |
| `tooltip` | 9 | `tooltip` | bawaan = `label` |
| `isDisabled` | 5 | `isDisabled` | |
| `ref`, `onPointerDown`, `onPointerEnter`, `aria-haspopup`, `aria-expanded`, `key` | 2, 2, 1, 1, 1, 1 | diteruskan | |

### ToggleButton (11 tag)

| Prop Astryx | Dipakai | `src/ui` | Catatan |
|---|---|---|---|
| `label`, `isPressed`, `size`, `onPressedChange` | 11 | sama | tertekan = isian `pressed` + teks 600; salinan tebal tak terlihat menjaga lebar |
| `icon` | 7 | `icon` | |
| `tooltip` | 6 | `tooltip` | |
| `isDisabled` | 5 | `isDisabled` | |
| `className` | 5 | `className` | `nm-pill` 3, `nm-toggle-pill` 2. **Gaya `.astryx-toggle-button.nm-pill` / `.nm-toggle-pill` di `src/formwork/tokens.css` tidak lagi cocok**: pindahkan ke kelas Tailwind di pemanggil (pil tertekan = cincin aksen `inset 0 0 0 1px`, `nm-pill` 36 px dan 16 px padding) |
| `isIconOnly` / `isLoading` | 2 / 1 | sama | |

### SegmentedControl + SegmentedControlItem (28 + 55 tag)

| Prop Astryx | Dipakai | `src/ui` | Catatan |
|---|---|---|---|
| `label`, `size`, `value`, `onChange` | 28 | sama | `onChange` menerima string |
| `layout` | 15 | `layout` | `fill` 11, `hug` 3 + 1 ekspresi. `fill`: item `grow` (bukan `flex-1`) seperti Astryx |
| `isDisabled` | 2 | `isDisabled` | |
| `disabledMessage` | 1 | **tidak ada** | `NOT_READY_TIP`: pakai `Tooltip` di pembungkus (belum diputuskan) |
| Item `value`, `label` | 55 | sama | |
| Item `icon` | 9 | `icon` | kotak 14 px (sm) / 16 px (md) |
| Item `aria-label` | 2 | `aria-label` | ditambahkan; menimpa `isLabelHidden` |
| Item `isLabelHidden` | 1 | sama | |

### Badge (16 tag)

| Prop Astryx | Dipakai | `src/ui` | Catatan |
|---|---|---|---|
| `label` | 16 | `label` | |
| `variant` | 14 | `variant` | `neutral` 9, `warning` 2, `info` 1, `error` via ekspresi. Isian penuh (bukan tint) seperti Astryx. `success` tak terukur di Astryx, tak dipakai pemanggil |
| `icon` | 1 | `icon` | |

### StatusDot (25 tag)

`variant` dan `label` di semua (25). Varian terpakai: `success`, `error`, `warning`, `neutral`. `info` ada di `src/ui` saja (tak ada di Astryx). Warna `success` terang = `#248A3D` (bukan `status-normal`), `neutral` = `border-strong`.

### Skeleton (45 tag)

| Prop Astryx | Dipakai | `src/ui` | Catatan |
|---|---|---|---|
| `height` | 45 | `height` | |
| `width` | 41 | `width` | `"100%"` 31 |
| `radius` | 13 | `radius` (angka) | **Bukan piksel di Astryx 0.7.17.** Tangga: 0 = 0, 1 = 8, 2 = 10, 3 dan 4 = 18 (bawaan 18). Dipakai 0, 2, 3, 4. Pemanggil tidak perlu ubah |
| `index` | 2 | `index` | menunda denyut (1 s + 100 ms x index) |
| `xstyle` | 5 | `className` | |

### Kbd (12 tag) dan ProgressBar (3 tag)

- `Kbd`: `keys` saja. `mod+k` jadi `Ctrl K` (non-Apple) atau `⌘ K`; `Enter` jadi `↵`; huruf tunggal huruf besar; `role="img"` + `aria-label` ("Control + K").
- `ProgressBar`: `value`, `variant` (`accent`/`neutral`/`warning`/`error`), `label`, `isLabelHidden` (semua pemakai true; `label` selalu jadi `aria-label`, tidak pernah tampil).

### Token baru di `app/globals.css` (blok "F2-W2" di `@theme`)

`--font-weight-ctl` (500, kontrol Astryx), `--text-hint` (12/20), `--text-touch` (16/24), `--color-on-error-muted`, `--color-btn-hover`, `--color-wash`, `--color-pressed`, `--color-seg-fg`, `--color-fill-ctl`, `--color-bar-track`, `--color-bar-neutral`, `--color-bar-error`, `--color-dot-success`, `--color-skeleton`, `--color-pill-{neutral,info,success,warning,error}`, `--color-on-pill`, `--color-on-pill-neutral`, `--animate-spin`, `--animate-skeleton` (+ keyframes), utilitas `ctl-motion` dan `ctl-wash` (hover 5%, tekan skala 0,98, 125 ms). Penjaga `tests/tailwind/rules.ts` diperluas untuk nama-nama itu.

### Paritas visual (diukur)

Halaman uji: `app/dev/parity-w2` (Astryx kiri, `src/ui` kanan). Hidup hanya bila `NETMAP_DEV_PAGES=1` di lingkungan server (dibaca saat runtime; tanpa itu 404). Dipilih daripada `NODE_ENV` supaya build produksi yang sama bisa dipotret (`next dev` di container gagal hidrasi: WebSocket HMR ditolak).

Ukur (di image Playwright, server `NETMAP_DEV_PAGES=1 npx next start -p 5201` hidup):

```
node app/dev/parity-w2/measure.mjs http://127.0.0.1:5201 [awalan-id...]   # VERBOSE=1 untuk semua baris
```

Per pasangan dan keadaan (rest; hover dan fokus papan ketik bila ada): potret elemen pembungkus Astryx vs `src/ui`, terang dan gelap, penunjuk halus (1400 px), kasar (`hasTouch` + `isMobile`) di 1000 px dan 1400 px. Astryx menaikkan tipe satu tangga hanya saat `lebar < 1024 dan pointer coarse`, jadi coarse diukur di dua lebar. Piksel beda = jumlah selisih RGBA > 24; ambang lolos 1 persen; kotak pembatas harus persis sama. Chromium dijalankan dengan `--disable-lcd-text` (antialias LCD vs abu bergantung lapisan komposit, bukan gaya).

| Primitif | Pasang | Kotak sama | Maks piksel beda | Gagal |
|---|---|---|---|---|
| Button | 378 | 378 | 0,70 % | 0 |
| IconButton | 80 | 80 | 0,58 % | 0 |
| ToggleButton | 104 | 104 | 0,53 % | 0 |
| SegmentedControl | 94 | 94 | 0,10 % | 0 |
| Badge | 54 | 54 | 0,00 % | 0 |
| StatusDot | 24 | 24 | 0,00 % | 0 |
| Skeleton | 48 | 48 | 0,00 % | 0 |
| Kbd | 42 | 42 | 0,00 % | 0 |
| ProgressBar | 30 | 30 | 0,25 % | 0 |
| **Total** | **854** | **854** | | **0** |

Tidak diukur: hover di layar sentuh, keadaan tekan (skala 0,98; nilainya dibaca dari Astryx, tidak diuji piksel), Tooltip, animasi (pemuat dan denyut Skeleton diukur dengan `prefers-reduced-motion`), badge `success`, `SegmentedControl.disabledMessage`.

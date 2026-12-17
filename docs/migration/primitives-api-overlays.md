# API primitif overlay: Astryx ke `src/ui` (F2-W4)

Fase 3 mengganti impor secara hampir mekanis. Semua primitif di `src/ui/index.ts`. Perilaku aksesibel dari Radix (`@radix-ui/react-popover`, `-dropdown-menu`, `-dialog`; `-tooltip` sudah ada). Gaya Tailwind, tanpa blur (hanya vibrancy chrome yang sudah ada).

## Inventaris pemanggil dan penggantian

| Astryx | Pemanggil | Pengganti | Catatan penggantian |
|---|---|---|---|
| `@astryxdesign/core/Popover` | 5 (TopBar, Devices, CriticalAlarm, NotificationBell, Shell) | `Popover` | Impor saja. Prop sama. |
| `@astryxdesign/core/DropdownMenu` | 2 (TopBar, Devices) | `DropdownMenu` | Impor saja. |
| `@astryxdesign/core/Tooltip` | 3 (Shell x2, ToolButton) | `Tooltip` | Prop `content` (ReactNode) kini diterima; `text` tetap. |
| `@astryxdesign/core/BottomSheet` | 2 (ContextMenu, NotificationBell) | `BottomSheet` | `isOpen`/`onOpenChange` kini wajib (semua pemanggil memberinya). |
| `@astryxdesign/core/Toast` `useToast` | 1 (`src/toast.tsx`) | `useToast` | Impor saja. |
| `@astryxdesign/core/Layer` `LayerProvider` | 1 (`App.tsx`) | `LayerProvider` | Impor saja. |
| `@astryxdesign/core/CommandPalette` | 1 (`components/CommandPalette.tsx`) | `CommandPalette`, `CommandPaletteInput`, `CommandPaletteFooter`, `useCommandPaletteContext` | Lihat "Palet". |
| `@astryxdesign/core/i18n` + `astryx-id.ts` | 1 (`App.tsx`) | `overlayStrings` (`src/ui/i18n.ts`) | Hapus `InternationalizationProvider` setelah semua komponen Astryx pergi. |
| Dialog Astryx | 0 | `Dialog` (baru, dasar palet) | Tidak dipakai kode sekarang; kunci `@astryx.dialog.close` tidak perlu. |

## Prop yang dipakai (jumlah pemanggil)

**Popover** (5): `label` 5, `placement="below"` 5 (juga `above|start|end` didukung), `alignment` 5 (`end` 4, `start` 1), `width` 5 (angka atau string CSS), `content` 5, `children` (pemicu) 5. Terkendali `isOpen`+`onOpenChange` 3. `isModal={false}` 1 (aria-modal, tanpa jebakan fokus; Astryx juga tanpa). `hasAutoFocus={false}` 2. `hasCloseButton={false}` 3: diterima, diabaikan (Radix tanpa tombol tutup tersembunyi; Esc dan klik luar menutup).
**DropdownMenu** (2): `button` {size, variant, label, icon, children} 2, `items` 2 (`{id,label,endContent,isDisabled,onClick}` dan `{type:'divider'}`), `alignment` 2, `hasChevron` 1. `label` = nama aksesibel; `children` = teks tampak.
**BottomSheet** (2): `isOpen`, `onOpenChange`, `label`, `height` ("62dvh"/"90dvh"), `children`.
**Tooltip** (3): `content` 3 (string atau ReactNode).
**Toast** (`useToast()` mengembalikan `show(options) => close`): `body`, `type` (`info|error`), `isAutoHide`, `autoHideDuration`, `endContent`, `onHide`. Bawaan: auto-hide aktif, 5000 ms. `onHide` dipanggil sekali saat hilang oleh sebab apa pun (timer, tombol, penutup, tergusur batas).
**LayerProvider** (1): `toast={{ maxVisible, inset: { bottom } }}`. Melebihi `maxVisible`: yang tertua dibuang (`onHide` dipanggil).
**CommandPalette** (1): `isOpen`, `onOpenChange`, `searchSource`, `label`, `width`, `maxHeight`, `input`, `footer`, `renderItem(item,isSelected)`, `emptySearchText`, `emptyBootstrapText`, `onValueChange(id)`. Hook `useCommandPaletteContext()` (`setSearch, searchResults, isBusy, selectableItems, highlightedIndex, setHighlightedIndex`; `null` di luar palet). `CommandPaletteInput` {label, placeholder, value, onValueChange, onKeyDown}.

## Perubahan yang perlu disentuh di Fase 3 (bukan sekadar impor)

1. `components/CommandPalette.tsx`: tipe `SearchSource`/`SearchableItem` kini dari `src/ui` (bukan `Typeahead`); sumber **sinkron saja** (`bootstrap?()`, `search(q)` mengembalikan array). Pemilih `.astryx-dialog[aria-label="Pencarian cepat"] input` jadi `[data-command-palette] input`. Footer: `undefined` = petunjuk bawaan Indonesia, fragmen kosong = tanpa footer (sama).
2. `src/index.css`: aturan toast ponsel memakai `dialog[open]`; Radix memakai `div[role=dialog][data-state=open]`. Atribut `data-toast-id` tetap ada (nilainya `toast-N`).
3. `formwork/tokens.css`: aturan `.astryx-popover/.astryx-dropdown-menu/.astryx-dialog[...]` (latar padat, bayangan) sudah ada di kelas primitif; hapus saat Astryx dicabut. Padding lembar bawah (`px-4 pt-6 pb-4`, sama dengan Astryx) sudah di dalam `BottomSheet`; pemanggil tidak menambah.
4. Tooltip Astryx membungkus pemicu dengan `span`; Radix tidak (`asChild`). Pemanggil sudah memberi satu elemen.
5. Popover tanpa pembungkus jangkar `inline-flex` (Astryx punya). Pada baris flex (semua pemanggil) tampilannya sama.

## Paritas (Chromium, `reducedMotion: reduce`, diff piksel: persen piksel dengan selisih RGB > 24)

Metode: `tests/ui/parity/run.sh` (build + server uji + tangkapan), `diff.py`. Rute `/dev/parity-w4?s=<skenario>&lib=astryx|ui`, desktop 1440x900 dan ponsel 390x844 (sentuh), terang dan gelap.

| Skenario | Desktop terang/gelap | Ponsel terang/gelap |
|---|---|---|
| popover-end | 0,08 / 0,08 | 0,36 / 0,37 |
| popover-start, popover-nonmodal | 0,08 / 0,08 | n/a |
| menu-end | 0,83 / 0,47 | 5,27 / 3,34 (*) |
| menu-start | 0,71 / 0,38 | n/a |
| tooltip | 0,30 / 0,55 | n/a |
| toast (4 pesan, batas 3) | 0,06 / 0,06 | 0,29 / 0,30 (inset bawah 64) |
| palet | 0,00 / 0,02 | 0,00 / 0,09 |
| lembar bawah 62 dan 90 dvh | n/a | 0,27 / 1,5 (**) |

(*) Selisih ponsel menu = tombol pemicu: lebar menu mengikuti lebar pemicu (min-width), dan tombol sentuh `Button` Astryx memakai teks 16 px sedangkan `Button` src/ui (W-Button, bukan W4) belum. Popup menu sendiri sama (tinggi baris 32, teks 16/24).
(**) Selisih gelap = tombol pemicu di bawah scrim (kotak selisih hanya di sekitar tombol).

Target <= 1% tercapai di semua kecuali dua yang berasal dari `Button` (bukan W4).

## Perilaku

- Esc, klik luar, fokus kembali ke pemicu, jebakan fokus dialog/palet/lembar: Radix; diuji `tests/ui/overlays.test.tsx` (happy-dom) dan `tests/ui/parity/keyboard.mjs` (Chromium: 14 pernyataan).
- Palet: panah atas/bawah melingkar, Enter memilih sorotan, sorotan dikosongkan tiap query (pemanggil menyorot hasil teratas sendiri, seperti sekarang), `aria-activedescendant`, `role=combobox/listbox/option`.
- Gerak: masuk pop 140 ms, keluar pudar 120 ms, lembar geser 200 ms; semua mati bila `prefers-reduced-motion`. Toast tanpa animasi keluar (Astryx ada); masuk memakai `enter`.
- Toast: kanan bawah, lebar 400, jarak 8, bawah 24 (sentuh 58, nilai Astryx), ponsel kiri-kanan 16, `inset.bottom` menambah. Teks 16/24 di layar sentuh (token `--text-touch`).
- Lembar bawah: pegangan 32x4, tarik > 96 px menutup (Astryx punya gestur snap yang lebih kaya; tidak dipakai aplikasi).

## Temuan

- **Bug Astryx (alpha sekarang):** toast `error` di mode terang berteks putih di atas latar putih (`.astryx-toast[data-type=error]` memberi `color:#fff` tetapi latar tema putih): tak terbaca. `src/ui` memakai teks `text-fg` untuk kedua jenis. Bila owner mau toast error berwarna, itu keputusan desain terpisah.
- Token baru (blok "F2-W4" di `app/globals.css`): `--color-raised` (latar toast #FFF/#2C2C2E), `--color-scrim` (hitam 50%), `--text-touch` (16/24 sentuh). Diekspos sebagai utilitas `ui-raised`, `ui-scrim`, `touch-type`, bukan kelas `bg-*`/`text-*`, karena `tests/tailwind` (aturan 3) belum mengenal warna/ukuran itu. Bila penjaga diperluas, bisa dipindah ke kelas biasa. Utilitas gerak/state: `ui-motion`, `ui-sheet-motion`, `ui-item`, `ui-item-hl`, `ui-trigger-open`, `ui-toast-bottom` (varian `data-[...]` ditolak penjaga aturan 1).
- Sentuhan 58 px (toast) dan 3,625rem berada di luar kisi 4 px; ikut Astryx.
- Tidak ditiru: animasi "tumbuh dari jangkar" Popover di layar sentuh, presentasi `adaptive`/`bottom-sheet` Popover, `HoverCard`, sumber pencarian asinkron di palet, tombol tutup tersembunyi Popover.

## Halaman paritas dev

`app/dev/parity-w4/` (`/dev/parity-w4?s=...&lib=astryx|ui`, indeks di `?s=index`). Hanya hidup bila `NETMAP_DEV_PAGES=1` di env server (dibaca saat permintaan, `force-dynamic`); selain itu 404. Sisi Astryx ada di `src/devParity/astryxKit.tsx` (penjaga melarang impor Astryx di `app/`); keduanya dibuang di Fase 4.

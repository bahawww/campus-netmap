# Primitif formulir: Astryx -> `src/ui`

Dibuat oleh F2-W3. Hitungan = jumlah pemakaian JSX di `src/**/*.tsx` pada base `fd82903d` (`git grep "@astryxdesign/core/<Nama>"`).
Fase 3 menukar `import { X } from '@astryxdesign/core/X'` menjadi `import { X } from '../ui'` (jalur relatif). Prop yang dipakai app **bernama sama**; perubahan nama ada di kolom "Ganti".

## TextInput (20 pemakaian, 14 berkas)

| Prop Astryx | Jumlah | `src/ui` |
|---|---|---|
| size (`sm` 16, `md` 4) / label / value / onChange | 20 | sama (size wajib) |
| placeholder, type (`search` 7), autoComplete, inputMode, enterKeyHint, onKeyDown | 17/8/2/1/1/2 | sama (diteruskan ke `<input>`) |
| isLabelHidden, hasClear, startIcon, status, description, htmlName, width, isRequired, hasAutoFocus, hasSpellCheck, onEnter | 10/6/6/6/3/4/1/1/2/2/1 | sama |
| controlStyle (1, `PasswordInput`) | 1 | sama (gaya inline untuk `<input>`) |
| controlXstyle (1, `Access.tsx`, `st.mono`) | 1 | **Ganti** `controlClassName="font-mono"` |
| isDisabled | 0 (tersedia) | sama; `disabled` HTML tidak lagi diteruskan |

Catatan perilaku: `type="search"` = isian tersier tanpa garis (aturan `tokens.css`), tombol hapus berlabel `Hapus {label}` (sama dengan katalog id-ID), blok status "menempel" + ikon status, tinggi 28/32 dan 44 di `coarse`.

## Selector (27 pemakaian, 13 berkas)

| Prop Astryx | Jumlah | `src/ui` |
|---|---|---|
| size (`sm` 26, `md` 1) / label / value / onChange / options | 27 | sama |
| variant (`input` 3, `ghost` 5 -> 2 eksplisit) | 5 | sama |
| width 7, placeholder 8, isLabelHidden 7, renderValue 1, isRequired 2, status 1 | | sama |
| hasSearch | 7 | **BARU**: kotak cari di dalam daftar (substring, tanpa beda huruf besar/kecil) |
| searchPlaceholder 4 (bawaan `Cari…`), emptySearchText 2 (bawaan `Hasil tidak ditemukan`) | | sama |

Tanpa `hasSearch` memakai `@radix-ui/react-select`; daftar menimpa pemicu seperti Astryx (baris terpilih sejajar tepi atas pemicu). Dengan `hasSearch`: combobox sendiri (`popup.tsx`), `role=combobox` + `aria-activedescendant`, panah/Home/End/Enter/Escape/Tab, tombol hapus kotak cari.

## CheckboxInput (3 pemakaian)
`label`, `value`, `onChange(boolean)`, `size` (`sm` 2), `isDisabled` (1): sama. Tersedia juga `isLabelHidden`, `description`, `htmlName`.

## Switch (1 pemakaian, `SwitchRow`)
`label`, `isLabelHidden`, `value`, `onChange`, `isDisabled`, `size="sm"`: sama. **Ganti** `xstyle={s.sw}` (target 44 px di sentuh) -> dihapus; 44 px sudah bawaan di `coarse`. `className` tersedia.

## RadioList + RadioListItem (1 pemakaian, `RolePicker`)
`label`, `value`, `onChange(string)`, `htmlName` (-> `name` tiap radio, untuk formulir native): sama. Item: `value`, `label`, `description`. Di sentuh input memenuhi tinggi baris (min 44).

## DateTimeInput (2 pemakaian, `Alarms.tsx`)
`size`, `label`, `isRequired`, `value` (`ISODateTimeString`, tipe diekspor dari `src/ui`), `status`, `onChange(ISODateTimeString | undefined)`: sama. Nilai = `"YYYY-MM-DDTHH:mm"` lokal.
**Beda yang diketahui**: tidak ada popover kalender buatan sendiri. Tombol kalender membuka pemilih tanggal native (`showPicker`); tanggal/jam juga bisa diketik (`17 Desember 2026`, `17/12/2026`, `2026-12-17`; jam `10.00`, `10:00`). Roda jam/menit Astryx tidak ada.

## FormLayout (3 pemakaian, tanpa prop)
Kolom flex jarak 16. Sama.

## Typeahead (0 pemakaian komponen; 1 berkas memakai tipe)
`CommandPalette.tsx` hanya mengimpor tipe `SearchSource`, `SearchableItem` dari `@astryxdesign/core/Typeahead`. Tipe itu diekspor apa adanya dari `src/ui` (`SearchContext` juga). Komponen `Typeahead` (props inti Astryx: `label`, `searchSource`, `value`, `onChange`, `renderItem`, `placeholder`, `hasEntriesOnFocus`, `maxMenuItems`, `minQueryLength`, `emptySearchText`, `debounceMs`, `hasClear`, `status`, `size`, ...) dibuat dan diuji tetapi belum punya pemanggil.

## Token baru (blok "F2-W3" di `app/globals.css`)
`--color-field-border`, `--color-field-border-error`, `--color-error-muted`, `--color-on-error-muted`, `--shadow-field-focus`, `--text-hint` (12/20), `--text-coarse` (16/24), `--font-weight-ctl` (500), `--radius-check` (8), `--spacing-list` (5), `--spacing-half-*` dan `--spacing-attach-*` (geometri blok status menempel). Plus aturan CSS: sembunyikan tombol hapus bawaan `type=search`, dan `.nm-sel-item[data-state=checked]` (Radix tidak punya varian Tailwind untuk keadaan itu tanpa nilai arbitrer).

## Halaman paritas dan cara mengukur
`app/dev/parity-w3/{astryx,ui}` (`?only=<id>` merender satu kasus). Hidup hanya bila `NODE_ENV !== 'production'` atau `NETMAP_DEV_PAGES=1`; selain itu 404. Sisi `ui` mengimpor `app/globals.css` (Tailwind belum dipasang global di branch ini); sisi `astryx` tidak.
`node app/dev/parity-w3/shoot.mjs` (di image Playwright, `next dev -p 3000` berjalan): screenshot elemen per kasus x {terang, gelap} x {fine, coarse}, selisih kanal > 12 dihitung beda, ambang 1% dari area klip dan ukuran elemen harus sama. Hasil: `.parity-out/` (tidak di-commit).

## Hasil paritas (viewport 432 px, 44 kasus x terang/gelap x fine/coarse = 176)
164/176 lolos (<=1% piksel beda dan ukuran elemen identik). Sisa 12, semuanya <=5,4%:
- `sel-ghost-search-open` (1,9% fine, 5,1-5,4% coarse): lebar panel cari coarse Astryx 284 px (mengikuti isi), `src/ui` min 260 px.
- `sel-search-empty` coarse (1,7-2,0%), `sw-sm-on/dis/label` coarse (1,1-1,3%): selisih sub-piksel kecil (bidang thumb Switch di sentuh).
Kasus yang diuji meliputi daftar terbuka (Selector biasa dan `hasSearch`, diketik, kosong) dan Typeahead terbuka/diketik/kosong.

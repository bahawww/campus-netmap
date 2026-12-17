# Primitif data dan tampilan (F2-W6): peta API Astryx ke `src/ui`

Dasar: Astryx `@astryxdesign/core` 0.7.17, call site di `fd82903d`. Impor baru: `import { Table, pixel, ... } from '../ui'` (barrel `src/ui/index.ts`).
Angka di kolom "n" = jumlah call site yang memakai prop itu (hitungan otomatis, dibulatkan ke yang terbaca).
Fase 3 menukar impor dan mengganti `xstyle` jadi `className`. Prop lain dipertahankan apa adanya kecuali tercatat di "Ganti nama / beda".

## Table (5 call site: Access, Alarms, Monitoring, DeviceDetail, Laporan)

| Astryx | n | `src/ui` | Catatan |
|---|---|---|---|
| `data`, `idKey` (string atau fungsi), `columns` | 5 | sama | `idKey` string = kunci tipe baris |
| `density="compact"` | 4 | sama | bawaan = `default` (sel 8/12, compact 4/8; tepi kiri/kanan 16) |
| `emptyState` | 1 | sama | diganti satu baris `<td colSpan>`; header tetap tampil |
| `plugins={{ sort }}` | 1 | sama | `sort` dari `useTableSortable` |
| kolom: `key`, `header`, `renderCell` | 5 | sama | `renderCell(row, index)` |
| kolom: `width` = `pixel(n)`, `proportional(n, {minWidth})`, atau objek `{type:'pixel',value}` | 4 | sama | `proportional(n)` tanpa `minWidth` = minimum 120 px per bobot (perilaku Astryx yang terukur); kolom tanpa `width` = bobot 1 tanpa minimum |
| kolom: `align="end"` | 3 | sama | |
| kolom: `sortable` | 1 | sama | + `sortKey` opsional (bawaan = `key`) |
| `pixel`, `proportional`, `useTableSortable`, `TableColumn` | 3 | sama | juga diekspor: `columnWidths`, `SortState`, `TableSortPlugin` |
| `useTableSortable({ sort, onSortChange, allowUnsortedState })` | 1 | sama | klik: kolom baru naik, naik lalu turun; `allowUnsortedState` mengosongkan setelah turun, tanpa itu kembali naik |

Perilaku: `table-layout: fixed`, `border-collapse`, tanpa sticky header, zebra, atau sorot baris (Astryx pun tidak). Tubuh teks 14/20 (16/24 di layar sentuh < 1024 px), `overflow-wrap: anywhere`. Header terurut: `aria-sort`, ikon `ArrowUpDown` abu (belum), `ArrowUp`/`ArrowDown` aksen (aktif) 12 px. Lebar kolom proporsional diukur `ResizeObserver` (px), lalu `minWidth` total jadi `min-width` tabel dan pembungkus bergulir horizontal dengan pudar 32 px di tepi yang masih bisa digulir (+ `tabindex=0`). Beda kecil: `role="group"` pembungkus Astryx tidak dipasang.

## TabList + Tab (3 + 9 call site: Access, Alarms, DeviceDetail)

| Astryx | n | `src/ui` | Catatan |
|---|---|---|---|
| `TabList value onChange` | 3 | sama | |
| `role="tablist"` | 3 | sama (diterima, hanya literal `tablist`) | dipasang pada elemen daftar |
| `aria-label` | 2 | sama | |
| `xstyle` | 2 | `className` | pada pembungkus luar (`w-max min-w-full`, `fade-in`, `invisible`). `'--spacing-3': 4px` di Access/Alarm **tidak berpengaruh** pada Tab Astryx (diukur: padding tetap 14), jadi dibuang |
| `Tab value label` | 8 | sama | |
| `Tab endContent` | 4 | sama | |
| `Tab panelId` | 3 | sama | menjadi `aria-controls` |
| `Tab xstyle` (`minHeight: 2.75rem` ponsel) | 1 | dibuang | sudah bawaan: `min-h-10`, `coarse:min-h-11` |

Perilaku sama dengan Astryx (diukur dengan Playwright, urutan papan ketik identik): panah kiri/kanan (melingkar), Home, End hanya menggeser fokus; Enter/Spasi memilih; `tabindex` bergulir mengikuti fokus. Label kembar tak terlihat bercetak tebal menjaga lebar tab. Indikator = kapsul `bg-tab-fill` (aksen 14% terang, 22% gelap) yang memudar per tab, bukan meluncur (Astryx pun memudar).

## EmptyState (40 call site; 4 dengan alias `AstryxEmptyState`: DevicePanel x3, RackSection)

Prop yang dipakai: `icon` (35), `title`, `description`, `isCompact` (32), `actions` (15). Semua didukung. Alias `AstryxEmptyState` di DevicePanel dan RackSection tidak melindungi bentrok nama (tidak ada `EmptyState` lain di kedua file); Fase 3 cukup memakai nama `EmptyState` dari `../ui`. Props yang dipakai alias sama (`icon`, `title`, `description`, `isCompact`, `actions`).
Ukuran lama `src/ui/EmptyState` salah (py-12, gap-3, judul 17/22) dan sudah diperbaiki ke ukuran Astryx: normal padding 32/24, jarak 16, judul 17/24 (19/28 sentuh), aksi mt-1; ringkas padding 16, jarak 8, judul 14/20, deskripsi 12/20. Judul tetap `<p>` (Astryx: `h3`), sengaja: satu h1 per halaman, hierarki heading milik halaman.

## Notice

Bukan Astryx: pengganti `src/components/Notice.tsx` (StyleX). Ditambah `mt-px` pada ikon (selisih 1 px per notice sebaris judul); sisanya sudah sama (0,007 % beda piksel).

## Text (12 call site: Monitoring, NetworkPressure)

| Astryx | n | `src/ui` |
|---|---|---|
| `type="supporting"` / `"body"` / `"large"` | 8 / 3 / 1 | sama (12/20, 14/20, 17/24; sentuh < 1024 px: 14/20, 16/24, 19/28) |
| `color="secondary"` | 10 | sama (`text-muted`); bawaan primary |
| `weight="semibold"` | 2 | sama |
| `hasTabularNumbers` | 5 | sama |
Tambahan: `as`, `className`. Skala `type-*` ada di `app/globals.css` (blok F2-W6), bukan `text-body` (15/22 berdasarkan lebar saja).

## Heading (1: PageHeader)

`level={1|2} weight="semibold" xstyle={[s.heading, t.page|t.detail, fw.title]}` menjadi `<Heading level={1|2} size="page"|"detail">`. `weight` dihapus (selalu `font-title`). `size` wajib. `detail` = 20/25, tracking -0.02em (Astryx menang atas `t.detail` di aplikasi), `page` = `text-page`.

## Card (1: Panel)

`padding={4} xstyle` menjadi `padding={4} className`. `padding` wajib: 0, 2, 3, 4. Garis rambut digambar `inset-ring` sehingga padding 16 pas (Astryx: padding 15 + garis 1).

## Avatar (1: `src/account/Avatar.tsx`)

`<AstryxAvatar name size tooltip={false}>` menjadi `<Avatar name size>`; `tooltip` dihapus (Astryx tanpa tooltip pun sama). `size` wajib: `sm` 24, `md` 36, `lg` 48. Inisial: huruf pertama kata pertama dan terakhir, kapital (satu kata = satu huruf); nama kosong = ikon `UserRound`. `initials()` diekspor.

## MetadataList + MetadataListItem (1 + 7: DeviceDetail)

`label={{ position: 'start', width: '9rem' }}` didukung apa adanya (hanya `width` dipakai, jadi kolom label). `MetadataListItem label` dan anak sama. `PortSummary` yang membungkus `MetadataListItem` tetap valid (item = `<dt>` + `<dd>` langsung di `<dl>`).

## List + ListItem (DevicePanel; `ContextMenu` memakai List lokal, bukan Astryx)

`<List hasDividers edge="padded">`, `<ListItem label description endContent onClick>` sama. `edge` wajib. Beda: baris tanpa `onClick` dirender `div`, bukan tombol; tombol baris mendapat cincin fokus papan ketik (Astryx tidak ada cincin).

## Breadcrumbs + BreadcrumbItem (Shell)

`<Breadcrumbs label separator>`, `<BreadcrumbItem href isCurrent onClick>` sama. `className` ditambahkan. Pemisah dipasang sebelum tiap item selain yang pertama.

## Timestamp (NotificationBell, 2)

`value` (detik Unix atau ISO), `format="relative"`, `isLive`, `hasTooltip={false}` didukung. Format tambahan: `date_time` ("17 Des 2026, 4.26"). Relatif id-ID persis Astryx (diukur 26 selisih waktu): `<10 dtk` "sekarang"; detik, menit, jam dibulatkan ke bawah; hari < 30 ("kemarin" untuk 1 hari); bulan = hari/30 (< 365); tahun = hari/365; masa depan "dalam N ...". Kata khusus ("sekarang", "kemarin") hanya detik 0 dan hari. Selisih detik dibulatkan (`Math.round`). Tooltip: tanggal lengkap + zona waktu lewat `Tooltip` (Astryx: kartu hover + tombol Salin, tidak dipakai). `isLive` memperbarui tiap 1 dtk (< 1 menit) atau 30 dtk.

## Icon

Astryx `Icon` hanya terpakai sebagai tipe (`IconRegistry` di `src/themes/netmap/netmap.d.ts`, ikut dihapus Fase 4). `src/ui/Icon`: `<Icon icon={Lucide} size="xsm|sm|md|lg" color="primary|secondary|cta">` (12/16/20/24). Table memakainya untuk ikon urut.

## Untuk Fase 3: AppShell, SideNav, TopNav (belum diporting)

Hanya `src/shell/Shell.tsx`.

| Komponen | Prop yang dipakai |
|---|---|
| `AppShell` | `height="fill"`, `style`, `contentPadding={0}`, `mobileNav={{ breakpoint: 'lg', hasToggle: false }}`, `topNav`, `sideNav`, children |
| `TopNav` | `label`, `xstyle`, `className`, `style`, `heading`, `centerContent`, `startContent`, `endContent` |
| `SideNav` | `style`, `xstyle`, `collapsible={{ isCollapsed, onCollapsedChange, hasButton: false }}`, children |
| `SideNavSection` | `title` |
| `SideNavItem` | `href`, `label`, `icon`, `selectedIcon`, `isSelected`, `endContent`, `aria-label`, `onClick` |
| `useSideNavCollapse()` | `{ isCollapsed }` |

## Token tema baru (blok "F2-W6" di `app/globals.css`)

`--font-weight-tab` (500: label tab, `dt` MetadataList, inisial Avatar; di luar skala body/title/figure tetapi Astryx memakainya), `--spacing-tab` (14 px), `--color-avatar-fill` (isian avatar: 12% terang, 24% gelap), `--color-tab-fill` (= `--nav-ind`), utilitas `type-body`, `type-supporting`, `type-large`, `type-heading-detail`, `no-scrollbar`. Nama `type-*` dipilih supaya lolos aturan warna `tests/tailwind` (`text-supporting` akan ditolak).

## Halaman paritas dan pengukuran

`app/dev/parity-w6` (kode di `src/dev/parity-w6/Parity.tsx`, memuat sisi Astryx sehingga di luar `app/` dan `src/ui/`; hapus di Fase 4). Dev: `next dev` lalu `/dev/parity-w6`. Build produksi: 404 kecuali `NETMAP_DEV_PAGES=1`. Perlu login seperti halaman lain.

Pengukur: `tests/ui/parity-w6/shoot.mjs` (image Playwright, dari akar worktree setelah `next build`):
`docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -v $PWD:/w -w /w mcr.microsoft.com/playwright:v1.66.0-noble node tests/ui/parity-w6/shoot.mjs /w/out`
Memotret tiap kasus (terang/gelap x desktop 1280 / ponsel 390 sentuh), mencetak ukuran kotak dan beda piksel (ambang jumlah selisih RGB > 24), membandingkan urutan papan ketik. `PROBE=1 PROBE_VP=phone PROBE_THEME=dark` menulis `probe.json` (gaya terhitung sisi Astryx).

## Belum dicakup

Tooltip Timestamp tanpa tombol Salin; `role="group"` pembungkus Table; pudar tepi pada daftar Tab yang meluap (`mask-image` Astryx) tidak diport; Table tanpa sticky header karena Astryx pun tidak.

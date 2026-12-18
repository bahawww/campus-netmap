# Migrasi penuh: Next.js + React + Tailwind CSS

Status (2026-12-18): Fase 0, 1, 2 selesai. Fase 2 **live di alpha** (`origin/alpha` 0abc98aa, image `campus-netmap:alpha-next-0abc98aa`, rollback `campus-netmap-alpha-prev-d46f495f`). Fase 3 putaran 1 (port 7 slice) **berhenti di tengah**: S4, S6, perf sudah di-merge ke `feat/next-tailwind`; S1, S2, S3, S5, S7 belum. Fase 3 putaran 2 (rute Next, router), Fase 4, Fase 5 belum mulai. Lihat `HANDOFF.md`.

### Hasil Fase 1
- Vite dicabut (config, index.html, main.tsx, server/assets.ts, paket vite/@vitejs/plugin-react/@stylexjs/unplugin/unplugin). Sisa: `vite` sebagai peer internal vitest.
- Deploy alpha: hash ekspor peta sebelum = sesudah (5aff9114...). Backup `/opt/campus-netmap-formwork-data.bak-20261217-next.tgz`. Rollback: `docker stop campus-netmap-alpha && docker rename campus-netmap-alpha campus-netmap-alpha-next && docker rename campus-netmap-alpha-prev-208130e campus-netmap-alpha && docker start campus-netmap-alpha`.
- Paritas: piksel desktop ≤0,95 %, ponsel ≤0,88 % (data live); editor, kolaborasi, ekspor, tautan lama sama.
- Utang untuk Fase 2/3: halaman pertama tampil +0,3 s (tanpa throttle) sampai +2,4 s (`/perangkat`, CPU 4x); `/api/*` belum gzip (lama); maplibre ikut diunduh di halaman non-peta (lama); `/api/notifications` dua kali (lama); Selector `hasSearch` belum ada di `src/ui`. Semua keputusan terbuka memakai bawaan (disetujui owner).
Integrasi: branch `feat/next-tailwind` (worktree `.worktrees/next-tailwind`, commit b1a99d3b, belum di-push). Bukti catch-all StyleX di Next: branch `spike/next-catchall-w2` (b415be01).

### Hasil Fase 0
- Next 16.5.2 (Turbopack). Next mendaftarkan listener `upgrade` sendiri pada `httpServer`; HMR di `/_next/hmr`. `getUpgradeHandler` tidak ada.
- `/collab`, auth, dan HMR hidup berdampingan. RAM 74–141 MiB (di bawah 256). Image naik ±716 MB, perlu dirampingkan di Fase 1.
- `src/pages` diganti nama jadi `src/screens` (Next membaca `src/pages` sebagai Pages Router).
- StyleX + Astryx jalan tanpa perubahan di catch-all Next (babel + postcss plugin StyleX, `useCSSLayers: { prefix: 'stylex' }`), 0 piksel beda dari Vite. Fase 1 tetap terpisah, tapi satu arah: `babel.config.js` mematahkan build Vite.
- Masuk ke integrasi: tema Tailwind `app/globals.css`, penjaga `tests/tailwind`, primitif `src/ui/`, API khusus Vite dicabut, manifes `docs/migration/CLEANUP-MANIFEST.md` (gerbang zero-hit untuk Fase 4).
- Catatan Fase 1: `next build --webpack` gagal (maplibre), hanya Turbopack; `next dev` menulis ke `AGENTS.md`; Selector `hasSearch` belum ada (7 pemanggil); vitest tetap menarik `vite` sebagai peer (diterima).
Base: `origin/alpha` 208130e. Branch kerja: `feat/next-tailwind` di worktree `.worktrees/next-tailwind`.
PR per fase ke `alpha`. Beta dan prod hanya setelah owner setuju, dengan uji kering dan container rollback seperti biasa.

## Tujuan

- Front-end berjalan di **Next.js (App Router)** dengan **React 19** dan **Tailwind CSS v4**.
- **StyleX**, **Astryx** (`@astryxdesign/*`), **Vite**, dan router buatan sendiri (`src/router.ts`) dicabut seluruhnya.
- Tampilan dan perilaku sama dengan alpha sekarang (paritas dulu). Redesain hanya kalau owner minta terpisah.
- Data, skema SQLite, API, WebSocket `/collab`, MCP, monitor, dan Telegram **tidak berubah**. Tidak ada migrasi data.

## Kondisi sekarang (diukur 2026-12-17)

| Bagian | Ukuran | Nasib |
|---|---|---|
| `src/**/*.tsx` (UI) | ±24.6k baris | Ditulis ulang ke Tailwind, halaman demi halaman |
| `src/**/*.ts` (logika: geo, store, checks, collab, aksi editor, twin3d) | ±17.7k baris | **Dipindah, tidak ditulis ulang.** Bebas framework |
| `server/` (node:http + plugin, SQLite, WS, MCP) | ±6.3k baris | Tetap. Hanya `index.ts` dan `assets.ts` disesuaikan |
| CSS lepas | ±3.5k baris (`tokens.css`, `mapPhone.css`, dll.) | Token pindah ke `@theme`, sisanya dilebur |
| `stylex.create` | 126 blok | Hilang |
| Impor Astryx | 85 file (Button 47, SegmentedControl 23, EmptyState 17, StatusDot 16, IconButton 16, TextInput 15, Selector 13, ...) | Diganti primitif sendiri |
| Tes vitest | 205 file | Tes logika tetap hijau tiap fase. ±20 tes penjaga StyleX/Astryx ditulis ulang |
| Tes e2e Playwright | 14 file | Gerbang paritas tiap fase |

Catatan sejarah: Tailwind pernah dicabut dengan sengaja (`tests/noTailwind.test.ts`). Migrasi ini membalik keputusan itu. Tes tersebut dihapus di Fase 2 dan diganti penjaga baru.

## Arsitektur target

```
node server/index.ts                   satu proses, sama seperti sekarang
 ├─ plugin server (auth, collab, monitor, versions, plans, backup, mcp, ...)   tidak berubah
 ├─ upgrade WS /collab                 tidak berubah
 └─ handler terakhir: next({ dev }).getRequestHandler()   menggantikan assets() + dist/
app/
  layout.tsx                           <html>, font, kelas .dark, provider, Shell tetap terpasang
  (shell)/page.tsx                     Ringkasan
  (shell)/digital-twin/page.tsx        peta + 3D, dynamic(ssr:false)
  (shell)/perangkat/[[...id]]/page.tsx panel terbelah, daftar tidak remount saat id berganti
  (shell)/alarm/[[...id]]/page.tsx
  (shell)/laporan/[[...gedung]]/page.tsx
  (shell)/akses/[[...pengguna]]/page.tsx
  (shell)/pemantauan/page.tsx, akun/page.tsx
src/ (logika lama tetap di tempat, diimpor dari app/)
```

Alasan tetap memakai server sendiri (custom server), bukan Route Handlers Next:
- `/collab` butuh upgrade WebSocket yang hidup lama. Route Handlers tidak mendukungnya.
- Monitor, eskalasi Telegram, syslog UDP, dan backup harian adalah timer di proses yang sama.
- Auth sudah memeriksa sesi di middleware dan di upgrade WS. Memindahkannya menambah risiko tanpa manfaat.

Konsekuensi custom server yang harus diterima:
- `output: 'standalone'` tidak bisa dipakai. Image runtime memuat `.next/` + `node_modules` produksi.
- `next`, `react`, `react-dom` pindah dari devDependencies ke dependencies.
- RAM naik dari ±30–40 MB ke perkiraan 100 MB+. Diukur di Fase 0, batas container 512m.
- Saat dev, upgrade HMR Next (`/_next/webpack-hmr`) harus diteruskan dari `httpServer` (`app.getUpgradeHandler()` atau setara di versi terpasang; diverifikasi di Fase 0). Listener `/collab` dan auth tetap di depan.

## Fase

Setiap fase berakhir dengan: typecheck, lint, vitest hijau, e2e hijau, screenshot terang/gelap desktop dan 390 px, lalu deploy alpha. Fase berikut tidak mulai sebelum fase ini live di alpha.

### Fase 0: spike go/no-go (1 hari)

1. Pasang Next.js versi stabil terbaru di worktree. Cek versi dan API custom server lewat dokumen resmi saat itu.
2. Ganti `assets()` di `server/index.ts` dengan handler Next sebagai lapisan terakhir. Halaman login server (`server/auth.ts`) tetap disajikan server.
3. Satu halaman uji `app/spike/page.tsx` dengan satu kelas Tailwind.
4. Verifikasi: login, `/collab` sinkron di dua tab, HMR dev jalan, build produksi jalan di image Docker, RAM diam dan saat beban.
5. Hapus adaptor `toVite` dan `vite.config.ts` hanya setelah Fase 1 lulus; selama spike Vite tetap ada.

Gagal bila: WS `/collab` atau HMR tidak bisa hidup berdampingan, atau RAM melewati 256 MB. Bila gagal, berhenti dan lapor ke owner.

### Fase 1: SPA di atas Next, tanpa tulis ulang UI (1–2 hari)

1. `app/[[...slug]]/page.tsx` + `client.tsx` memuat `src/App.tsx` lewat `dynamic(..., { ssr: false })`, sesuai panduan resmi "Migrating from Vite".
2. Ganti API khusus Vite:
   - `import.meta.env.BASE_URL` di `src/dataStore.ts:100` dan `src/plan.ts:11,70` menjadi jalur absolut `/`.
   - `import.meta.env.DEV` di `src/App.tsx:41` menjadi `process.env.NODE_ENV`. Halaman `AstryxSmoke` dihapus.
   - Pecahan chunk manual (maplibre, three, collab) dibiarkan ke Next; ukur ulang payload awal (baseline terakhir 527 KB).
3. `allowedHosts` Vite menjadi `allowedDevOrigins` di `next.config`.
4. StyleX tetap jalan lewat plugin Babel/SWC yang didukung Next, **atau** Fase 1 dan 2 digabung bila plugin StyleX tidak cocok dengan versi Next terpasang. Diputuskan di Fase 0.
5. Dockerfile: stage build `next build`, stage runtime menyalin `.next/`, `public/`, `server/`, `scripts/`.
6. Deploy alpha. Aplikasi sama persis, hanya mesinnya Next.

### Fase 2: Tailwind v4 + primitif sendiri (3–5 hari)

1. `app/globals.css`: `@import "tailwindcss"`, `@custom-variant dark (&:where(.dark, .dark *))` mengikuti kelas `.dark` di `src/theme.ts`.
2. `@theme` memuat isi `docs/design-rules.md` sehingga nilai di luar sistem tidak ada:
   - Reset skala warna bawaan (`--color-*: initial`), lalu hanya token netmap: `bg`, `surface`, `bar-bg`, `split-bg`, `fill-tertiary`, `hairline`, aksen, merah/kuning/hijau status.
   - `--spacing: 4px` sehingga semua jarak kelipatan 4.
   - Skala tipe hanya `micro`, `caption`, `body`, `secondary`, `bodyLg`, `title`, `detail`, `page`, `value`. Ketebalan hanya `body`, `title`, `figure`.
   - Radius: kapsul, ubin 12, kontrol peta.
   - Varian `coarse` (`@media (pointer: coarse)`) untuk tinggi 44 px.
3. Primitif di `src/ui/` (milik sendiri, Tailwind + Radix atau Base UI untuk perilaku aksesibel):
   `Button` (primary/secondary/ghost/destructive, size md 32 / sm 28 wajib eksplisit), `IconButton` (label + tooltip wajib), `ToggleButton`, `SegmentedControl`, `Selector`, `TextInput`, `Skeleton`, `Badge`, `StatusDot`, `EmptyState`, `Notice`, `Dialog`, `Popover`, `Menu`, `Tooltip`, `Toast`. Pengganti `Layer` dan i18n Astryx (`astryx-id.ts`) dibuat seminimal yang dipakai.
4. Tes penjaga baru menggantikan `noTailwind.test.ts`, `shim.test.ts`, `designRules.prop.test.ts`, dan tes `stylex*`:
   - Tolak nilai arbitrer (`[13px]`, `[#abc]`, `text-[...]`) di `src/` dan `app/`.
   - Tolak hex/rgb di komponen.
   - `size` dan `variant` wajib pada primitif.
   - Satu h1 per halaman, kelipatan 4, aturan 44 px sentuh.
5. Halaman Storybook-lite `app/dev/ui/page.tsx` (hanya dev) untuk semua primitif di terang/gelap. Menggantikan `AstryxSmoke`.

### Fase 3: pindahkan halaman dan rute (5–8 hari)

Urutan dari risiko rendah ke tinggi. Satu halaman = satu PR kecil ke alpha.

1. Akun, Akses, Laporan, Alarm (panel terbelah sederhana).
2. Pemantauan, Perangkat + detail perangkat, Ringkasan.
3. Shell: bilah atas, sidebar, `BottomNav` ponsel (4 item: Ringkasan, Pemantauan, Digital Twin, Perangkat), lonceng notifikasi, palet perintah. Shell dipasang di `app/(shell)/layout.tsx` sehingga tidak remount antar halaman; tidak ada halaman terpisah atau overlay bertumpuk.
4. Digital Twin terakhir: `MapView.tsx` (1.860 baris), editor (`src/components/editor/**`), 3D. Kanvas MapLibre/three.js tetap `dynamic(ssr:false)`. Logika `twin3d*.ts`, `geo.ts`, `editor*.ts` tidak disentuh; hanya kulit React dan gaya.
5. Router: `src/router.ts` diganti `next/navigation` (`useRouter`, `usePathname`, `useSearchParams`). Transisi halaman (WAAPI + View Transitions untuk morf peta) dipertahankan sebagai hook kecil di atas `usePathname`.
6. Tautan lama jadi `redirects()` di `next.config`: `/d/:id` ke `/digital-twin?node=:id`, `/anomali` ke `/digital-twin`, `/log` ke `/`.
7. Setelah halaman terakhir pindah, catch-all `[[...slug]]` dihapus.

Gerbang paritas tiap halaman: `npm run test:visual` (diperbarui ke Next), e2e, dan audit manual terang/gelap desktop/ponsel dengan data demo dan data live salinan.

### Fase 4: bersih-bersih (1 hari)

1. Hapus `@stylexjs/*`, `@astryxdesign/*`, `vite`, `@vitejs/plugin-react`, `unplugin`, `stylex.options.ts`, `vite.config.ts`, `themes/`, `src/styles/*.stylex.ts`, `src/astryx-*.ts`.
2. Vitest tetap untuk tes logika (konfigurasi berdiri sendiri, tanpa Vite config aplikasi).
3. Perbarui dokumen: `docs/architecture.md`, `docs/design-rules.md`, `docs/design-tokens.md`, `docs/deploy.md`, `docs/testing.md`, `README.md`, `AGENTS.md`.
4. `graphify update .`.
5. Ukur dan catat: payload awal, waktu muat pertama Digital Twin, RAM container.

### Fase 5: rilis

1. Alpha: sudah bertahap tiap fase.
2. Beta: setelah owner setuju. Image baru, container `beta-prev-*` disimpan untuk rollback.
3. Prod: setelah owner setuju. Prosedur uji kering yang sudah ada: salinan DB segar, buka semua gedung lewat Playwright, diff ekspor penuh, hentikan container lama sebelum backup akhir.

## Perkiraan

±12–18 hari kerja agen, terbesar di Fase 3 (Digital Twin dan editor). Fase 0 menentukan apakah perkiraan ini berlaku.

## Risiko

| Risiko | Mitigasi |
|---|---|
| HMR Next bentrok dengan upgrade WS `/collab` atau auth | Diuji pertama di Fase 0; go/no-go |
| StyleX tidak jalan di Next | Gabung Fase 1 dan 2, halaman diporting langsung ke Tailwind dalam catch-all |
| Regresi visual halus (jarak, radius, 44 px) | `@theme` tertutup + tes penjaga + gerbang visual per halaman |
| MapLibre/three.js terkena SSR | Selalu `dynamic(ssr:false)`, tes e2e muat Digital Twin |
| RAM dan ukuran image naik | Diukur Fase 0; batas 512m dipertahankan |
| Peralihan panjang membuat alpha tidak stabil | Tiap fase mandiri dan deployable; rollback container alpha per deploy |

## Keputusan terbuka (bawaan dipakai bila owner tidak menjawab)

1. **Pengganti Astryx.** Bawaan: primitif milik sendiri di `src/ui/` dengan Tailwind + Radix (atau Base UI). Alternatif: shadcn/ui (tetap kode milik sendiri, tapi gaya awalnya generik dan harus dibentuk ulang ke aturan desain).
2. **Paritas dulu atau redesain sekalian.** Bawaan: paritas dulu. Redesain jadi proyek terpisah setelah Fase 4.
3. **API tetap di server sendiri atau pindah ke Route Handlers.** Bawaan: tetap di server sendiri (alasan di bagian arsitektur).
4. **Font.** Bawaan: `next/font/local` dari file fontsource yang sekarang (Inter, Geist Mono, Plus Jakarta Sans), tanpa unduhan saat runtime.
5. **SSR.** Bawaan: halaman non-peta dirender klien dulu (paritas, data dari Y.Doc dan WS). SSR untuk halaman daftar hanya bila nanti terbukti bermanfaat.

## Aturan semua worker

- Kerja di worktree `.worktrees/next-tailwind`, branch dari `origin/alpha`. Jangan build atau checkout di `/opt/campus-netmap`.
- Jangan sentuh container beta atau prod. Jangan jalankan mcp-live-check di beta/prod.
- Commit sebagai `bahawww`, tanpa Co-Authored-By atau atribusi AI apa pun.
- Build memakai Node 22 lewat Docker; Node host 18 tidak cocok.
- Bukti tiap PR: typecheck, lint, vitest, e2e, screenshot. Laporkan yang tidak diverifikasi.

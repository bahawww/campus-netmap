# Testing

TL;DR: `npm test` menjalankan tes unit (Jest lewat `next/jest`). `npm run test:e2e` menjalankan tes E2E (Playwright) di dua viewport: desktop 1440 dan mobile 375. Setiap viewport punya server dan database seed sendiri di folder tmp. CI menjalankan semuanya di setiap PR.

## Jenis tes

| Perintah | Isi | Waktu kira-kira |
|---|---|---|
| `npm run typecheck` | TypeScript app, server, dan tes E2E | 1 menit |
| `npm run lint` | oxlint | < 10 detik |
| `npm test` | jest (`tests/**`) | 1-2 menit |
| `npm run test:e2e` | Playwright (`e2e/*.spec.ts`), 2 viewport | 3-6 menit |

## Unit test (Jest)

`jest.config.mjs` memakai `next/jest` (transformer SWC Next, dibungkus `jest.transform.cjs` yang mengganti `import.meta.url/dirname/filename` ke padanan CommonJS). Memuat `tests/**/*.test.{ts,tsx}`, `jest.setup.ts` (shim happy-dom untuk `Element.animate`) dan `jest.teardown.ts` (memutus provider Yjs supaya teardown happy-dom selesai). Tes logika berjalan di Node, tes komponen di happy-dom lewat docblock `/** @jest-environment @happy-dom/jest-environment */` di baris 1 (`@testing-library/react`). `expect(nilai, pesan)` lewat `jest-expect-message`. Helper `tests/helpers/jestCompat.ts` menyediakan `stubGlobal`, `unstubAllGlobals` dan `waitFor`.

Penjaga desain ada di `tests/tailwind/`:

| Berkas | Isi |
|---|---|
| `rules.ts` | Aturan yang bisa dicek mesin dari [design-rules.md](design-rules.md): tanpa nilai arbitrer `[...]`, tanpa hex/rgb di komponen, warna/tipe/radius hanya dari tema, kisi 4 px, `size`/`variant`/`label` wajib pada primitif `src/ui`, satu h1, 44 px di layar sentuh, `var(--x)` harus terdefinisi |
| `designSystem.test.ts` | Menjalankan setiap aturan pada kode nyata di `app/` dan `src/` |
| `meta.test.ts` | Memastikan setiap aturan menangkap fixture pelanggarannya (`tests/tailwind/fixtures/`) dan contoh bersih lolos |
| `globalsCss.test.ts` | `app/globals.css`: satu blok `@theme static`, cermin `:root, .dark` sama dengan `@theme`, urutan layer, keluaran build Tailwind |

Pelanggaran dilaporkan sebagai `berkas:baris: pesan`. Pengecualian hanya lewat daftar di kepala `rules.ts`, masing-masing dengan alasan.

## Tes E2E

### Alur yang dites

| File | Alur |
|---|---|
| `e2e/login.spec.ts` | Halaman tanpa sesi pindah ke `/login`. Sandi salah ditolak. Sandi benar masuk, `/api/me` = admin. |
| `e2e/twin.spec.ts` | Buka digital twin dari navigasi. Ganti lantai LTT (Lantai 1 ke Lantai 2). Cari perangkat `AP 6`, hasilnya tampil di popup peta. |
| `e2e/editor.spec.ts` | Masuk editor. Tambah AP, pindah AP, urungkan pindah, tambah kabel AP ke Switch 2, urungkan kabel, hapus AP. Simpan versi bernama, ubah data, lalu kembalikan versi. Tes `menu Opsi sesi edit bisa diklik di desktop` menjaga agar menu ⋮ tidak tertutup panel Properti lagi. |
| `e2e/logout.spec.ts` | Login lewat form, keluar dari halaman Akun, sesi lama tidak berlaku lagi. |
| `e2e/mobileNav4.spec.ts`, `e2e/mobileSpec.spec.ts`, `e2e/mobileFit.spec.ts`, `e2e/phoneBrand.spec.ts` | Ponsel: navbar bawah 4 item, angka spesifikasi UI (tinggi navbar, header, satu H1), label tidak terpotong, merek di bilah atas menuju Ringkasan. |
| `e2e/navOverlap.spec.ts` | Navbar bawah ponsel tetap di atas View Transitions dari dan ke Digital twin. |
| `e2e/corner.spec.ts`, `e2e/noDemoLabel.spec.ts` | Area konten menempel rata ke chrome; tidak ada tulisan "Data contoh". |
| `e2e/mobileAudit.spec.ts` | Audit ponsel semua rute x lebar 320..414 x terang/gelap (`AUDIT_PHASE=baseline\|after`). |
| `e2e/devui.spec.ts` | Galeri primitif `/dev/ui` terender di terang dan gelap tanpa galat konsol; 404 tanpa `NETMAP_DEV_PAGES=1`. |

Setiap tes jalan di project `desktop` (1440 x 900) dan `mobile` (375 x 812, `isMobile` + `hasTouch`), kecuali tes yang membatasi dirinya ke satu project.

### Cara kerja

1. `playwright.config.ts` menyalakan 2 server lewat `e2e/serve.ts`: port 5191 (desktop) dan 5192 (mobile), bisa diganti dengan `E2E_PORT_DESKTOP` dan `E2E_PORT_MOBILE`.
2. `e2e/serve.ts` membuat folder data baru di tmp (`NETMAP_DATA`), lalu menjalankan `node server/index.ts` dengan `.next/` hasil `next build` (memeriksa `.next/BUILD_ID`). Database kosong otomatis diisi seed dari `public/data` (8 gedung, 191 ruangan, 28 perangkat, 29 kabel). Folder dihapus saat server berhenti.
3. Admin pertama dibuat dari `E2E_USER` dan `E2E_PASS`. Bila kosong, user `e2e-admin` dengan sandi acak per run.
4. Setiap worker login sekali lewat `POST /login`. Cookie disimpan di folder tmp, bukan di `test-results/`.
5. Tes editor mengecek dua hal: tampilan editor dan data di server. Data server dibaca lewat API versi (`POST /api/versions` lalu `GET /api/versions/:id/data`). Karena itu daftar versi di database tes berisi banyak versi `e2e-probe`. Ini normal.
6. Klik di peta memakai koordinat `[lng, lat]`. Helper mengambil instance MapLibre dari pohon React, lalu `map.project()` memberi titik layar yang tepat. Kode produk tidak diubah untuk ini.

Port 5173-5177 dan 3073-3075 dipakai server sungguhan (prod, beta, alpha, dll). `e2e/serve.ts` menolak port itu.

### Menjalankan di laptop

```bash
npm ci
npx playwright install --with-deps chromium   # sekali saja
npm run test:e2e                              # 2 viewport; menjalankan next build dulu
E2E_SKIP_BUILD=1 npm run test:e2e            # lewati next build bila .next/ sudah baru
npx playwright test --project=desktop         # satu viewport
npx playwright test e2e/editor.spec.ts --headed
npx playwright show-report                    # buka laporan HTML terakhir
```

Variabel opsional:

| Variabel | Fungsi |
|---|---|
| `E2E_PORT_DESKTOP`, `E2E_PORT_MOBILE` | Ganti port server tes (bawaan 5191 dan 5192) |
| `E2E_USER`, `E2E_PASS` | Akun admin pertama di database tes |
| `E2E_KEEP_DATA=1` | Folder data tmp tidak dihapus, untuk diperiksa |
| `E2E_SKIP_BUILD=1` | Lewati `next build` di awal run (`.next/` harus sudah ada dan baru) |

Tes E2E memakai `.next/`. `playwright.config.ts` menjalankan `next build` sekali per run; `E2E_SKIP_BUILD=1` melewatinya. Jangan pakai `E2E_SKIP_BUILD=1` setelah mengubah kode `src/`, `app/`, atau `server/`, karena tes akan memakai build lama.

### Kalau tes gagal

- Di CI: buka run yang gagal, unduh artifact `playwright-<run>`. Isinya `playwright-report/` dan `test-results/` (trace, screenshot, video).
- Buka trace: `npx playwright show-trace test-results/<folder>/trace.zip`.
- Pesan "titik ... tertutup elemen ..." artinya titik peta yang mau diklik tertutup panel. Cek tata letak panel di viewport itu.
- Pesan "peta MapLibre belum siap" artinya peta tidak selesai dimuat (WebGL atau style). Cek log server di output tes.

### Menambah tes

- Pakai `import { test, expect } from './fixtures'`, bukan dari `@playwright/test`, supaya sesi login ikut.
- Tes yang memanggil `/logout` harus memakai sesi sendiri (`test.use({ storageState: { cookies: [], origins: [] } })`). Logout menghapus sesi di server.
- Tes yang mengubah data harus mengembalikan data ke kondisi seed di akhir, atau berjalan terakhir di file serial.
- Pilih elemen lewat role dan label (`getByRole`, `aria-label`). Tambah `data-testid` hanya bila tidak ada label yang stabil.
- Desktop dan mobile sering punya dua salinan tombol. Pakai `visibleButton(page, 'Nama')` dari `fixtures.ts`.

## Bug yang diketahui

Belum ada. Dua bug yang ditemukan saat E2E pertama sudah diperbaiki:

- Desktop, editor: menu **Opsi sesi edit** dulu tergambar di belakang panel Properti (kartu `map-float` memakai backdrop-filter sehingga membuat stacking context, dan `z-30` menu terkurung). Perbaikan: `z-10` di pembungkus bilah kanan atas (`src/components/editor/TopBar.tsx`).
- Data seed: beberapa perangkat (misalnya `AP 3`, `AP 6`, `AP 26`) dulu memakai IP yang sama. Sekarang semua IP seed unik, dijaga `tests/seedData.test.ts`. Database yang sudah terisi dari seed lama tidak ikut berubah.

## CI

File `.github/workflows/ci.yml`. Jalan di setiap PR, push ke `main`, `beta`, `alpha`, dan manual.

| Job | Langkah |
|---|---|
| `check` | `npm ci`, typecheck, lint, jest, `npx next build` |
| `e2e` | `npm ci`, pasang Chromium (cache per versi Playwright), `npx next build`, `npx playwright test` dengan `E2E_SKIP_BUILD=1`. Bila gagal: unggah laporan, trace, dan screenshot (simpan 14 hari). |
| `docker` | `docker build`, jalankan container, cek `/healthz` |

Push baru ke branch yang sama membatalkan run lama.

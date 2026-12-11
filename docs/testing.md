# Testing

TL;DR: `npm test` menjalankan tes unit (vitest). `npm run test:e2e` menjalankan tes E2E (Playwright) di dua viewport: desktop 1440 dan mobile 375. Setiap viewport punya server dan database seed sendiri di folder tmp. CI menjalankan semuanya di setiap PR.

## Jenis tes

| Perintah | Isi | Waktu kira-kira |
|---|---|---|
| `npm run typecheck` | TypeScript app, server, dan tes E2E | 1 menit |
| `npm run lint` | oxlint | < 10 detik |
| `npm test` | vitest (`tests/**`) + cek topologi | 1-2 menit |
| `npm run test:e2e` | Playwright (`e2e/*.spec.ts`), 2 viewport | 3-6 menit |

## Tes E2E

### Alur yang dites

| File | Alur |
|---|---|
| `e2e/login.spec.ts` | Halaman tanpa sesi pindah ke `/login`. Sandi salah ditolak. Sandi benar masuk, `/api/me` = admin. |
| `e2e/twin.spec.ts` | Buka digital twin dari navigasi. Ganti lantai LTT (Lantai 1 ke Lantai 2). Cari perangkat `AP 6`, hasilnya tampil di popup peta. |
| `e2e/editor.spec.ts` | Masuk editor. Tambah AP, pindah AP, urungkan pindah, tambah kabel AP ke Switch 2, urungkan kabel, hapus AP. Simpan versi bernama, ubah data, lalu kembalikan versi. Satu tes ditandai `test.fail` untuk bug yang diketahui (lihat di bawah). |
| `e2e/logout.spec.ts` | Login lewat form, keluar dari halaman Akun, sesi lama tidak berlaku lagi. |

Setiap tes jalan di project `desktop` (1440 x 900) dan `mobile` (375 x 812).

### Cara kerja

1. `playwright.config.ts` menyalakan 2 server lewat `e2e/serve.ts`: port 5191 (desktop) dan 5192 (mobile).
2. `e2e/serve.ts` membuat folder data baru di tmp (`NETMAP_DATA`), lalu menjalankan `node server/index.ts` dengan `dist/`. Database kosong otomatis diisi seed dari `public/data` (8 gedung, 191 ruangan, 28 perangkat, 29 kabel). Folder dihapus saat server berhenti.
3. Admin pertama dibuat dari `E2E_USER` dan `E2E_PASS`. Bila kosong, user `e2e-admin` dengan sandi acak per run.
4. Setiap worker login sekali lewat `POST /login`. Cookie disimpan di folder tmp, bukan di `test-results/`.
5. Tes editor mengecek dua hal: tampilan editor dan data di server. Data server dibaca lewat API versi (`POST /api/versions` lalu `GET /api/versions/:id/data`). Karena itu daftar versi di database tes berisi banyak versi `e2e-probe`. Ini normal.
6. Klik di peta memakai koordinat `[lng, lat]`. Helper mengambil instance MapLibre dari pohon React, lalu `map.project()` memberi titik layar yang tepat. Kode produk tidak diubah untuk ini.

Port 5173-5177 dipakai server sungguhan (prod, beta, alpha, dll). `e2e/serve.ts` menolak port itu.

### Menjalankan di laptop

```bash
npm ci
npx playwright install --with-deps chromium   # sekali saja
npm run build                                 # tes memakai dist/
npm run test:e2e                              # 2 viewport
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

Setelah mengubah kode `src/` atau `server/`, jalankan `npm run build` lagi sebelum tes E2E.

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

- Desktop, editor: menu **Opsi sesi edit** tergambar di belakang panel Properti, jadi item **Data & riwayat** tidak bisa diklik dengan mouse. Keyboard (Tab lalu Enter) masih bisa. Penyebab: kartu bilah atas memakai `map-float` (backdrop-filter membuat stacking context), sehingga `z-30` menu terkurung. Perbaikan di `src/components/editor/TopBar.tsx`. Tes `menu Opsi sesi edit bisa diklik di desktop` ditandai `test.fail`. Di laporan `list` tes ini tampil dengan tanda ✘ tapi dihitung lulus, karena gagalnya memang diharapkan. Setelah bug diperbaiki, tes itu akan dilaporkan gagal; hapus `test.fail` di tes itu.
- Data seed: `AP 3`, `AP 6`, dan `AP 26` memakai IP yang sama (`10.0.1.13`).

## CI

File `.github/workflows/ci.yml`. Jalan di setiap PR, push ke `main`, `beta`, `alpha`, dan manual.

| Job | Langkah |
|---|---|
| `check` | `npm ci`, typecheck, lint, vitest, build |
| `e2e` | `npm ci`, pasang Chromium (cache per versi Playwright), build, `npx playwright test`. Bila gagal: unggah laporan, trace, dan screenshot (simpan 14 hari). |
| `docker` | `docker build`, jalankan container, cek `/healthz` |

Push baru ke branch yang sama membatalkan run lama.

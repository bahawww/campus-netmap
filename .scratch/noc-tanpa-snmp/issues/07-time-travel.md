# 07 Time travel status peta

Status: resolved
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu.

Server:
- `GET /api/status/at?t=<ms>` (viewer): status setiap perangkat pada waktu t, direkonstruksi dari `status_events` (event terakhir <= t per id). Perangkat tanpa event sebelum t = `unknown`. Tolak t di masa depan atau t yang lebih tua dari event tertua (balas 400 dengan batas yang tersedia).
- `GET /api/status/range`: `{ oldest, newest }`.
- Cek `MAX_EVENTS` di `server/monitor.ts`. Bila retensi terlalu pendek untuk 7 hari, ganti pemangkasan berbasis jumlah menjadi berbasis umur (simpan 30 hari, sama dengan `KEEP_HOURS`) dengan batas jumlah sebagai pengaman. Tambahkan indeks `status_events(t)` lewat migrasi baru bila perlu (koordinasikan nomor migrasi, lihat urutan di spec).

Klien:
- Slider waktu di Digital twin (mode "Putar ulang"): geser untuk memuat status historis, warna peta mengikuti status saat itu. Tombol play 1x/10x/60x, penanda event di slider, tombol "Kembali ke live".
- Selama mode putar ulang, status live tidak menimpa tampilan. Ada label jelas "Menampilkan <tanggal jam>".
- Debounce request saat slider digeser.

Tes: rekonstruksi (event sebelum/sesudah t, perangkat tanpa event), validasi t.

## Comments
Ringkasan:
- Server `server/timetravel.ts` (plugin `timeTravel()`, didaftarkan sebelum `monitor()` di `server/plugins.ts` karena prefiks `/api/status`):
  - `GET /api/status/at?t=<ms>`: status semua perangkat peta pada t, event terakhir <= t per id (urut `t DESC, seq DESC`), tanpa event = `unknown`.
    400 bila t bukan bilangan bulat ms, di masa depan, lebih tua dari event tertua, atau belum ada riwayat; respons 400 menyertakan `{ oldest, newest }`.
  - `GET /api/status/range`: `{ oldest, newest, now, marks }` (`marks` = maks 2000 event terbaru `{t, status}` untuk penanda slider).
- Retensi `status_events` (`server/monitor.ts`, hanya housekeeping): 5000 event (bisa < 7 hari) diganti pemangkasan umur 30 hari (`KEEP_HOURS`)
  + pengaman jumlah `MAX_EVENTS = 500_000`. Tanpa migrasi dan tanpa indeks `status_events(t)` (scan penuh masih murah di skala ini; tambahkan indeks lewat migrasi bila tabel besar).
- Klien: tombol "Putar ulang" di header Digital twin + `src/components/ReplayBar.tsx` (slider waktu dengan penanda event merah/hijau, play 1x/10x/60x,
  label "Menampilkan <tanggal jam>", "Kembali ke live", request di-debounce 250 ms, respons lama dibuang). Status historis disimpan di `useReplay`
  (`src/live.ts`); `useLiveDevices`/`useLiveFull` mengembalikannya selama mode aktif, jadi poll live tidak menimpa tampilan. Mode keluar saat edit,
  saat Simulasi diaktifkan (dan sebaliknya), dan saat meninggalkan halaman.

File: server/timetravel.ts (baru), server/plugins.ts, server/monitor.ts, src/live.ts, src/components/ReplayBar.tsx (baru), src/pages/DigitalTwin.tsx, tests/timetravel.test.ts (baru).

Verifikasi: `npm run typecheck && npm run lint && npm test` lulus (147 tes, tanpa warning lint baru). Browser (dev server, data uji 26 perangkat, event seed):
API 400 untuk t masa depan / terlalu tua / bukan angka; mode putar ulang di t-3 jam menampilkan 10 DOWN, di "sekarang" 1 DOWN, warna gedung ikut;
"Kembali ke live" menutup bar.

Belum dicek: tampilan ponsel (bar di atas bottom sheet), Topologi saat putar ulang, performa dengan ratusan ribu event.

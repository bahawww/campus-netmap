# 07 Time travel status peta

Status: ready-for-agent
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

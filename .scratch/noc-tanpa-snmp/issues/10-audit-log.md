# 10 Log audit asli

Status: resolved
Blocked by: 01, 02, 03 (nomor migrasi)

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu.

- Migrasi: `audit (seq PK, t INTEGER, user TEXT, action TEXT, target TEXT, detail TEXT)` + indeks `(t)`. Retensi 180 hari, dipangkas di tick yang sudah ada.
- Helper `audit(req|user, action, target, detail?)` di `server/audit.ts`. Catat: login sukses dan gagal (username saja, JANGAN password), logout, tambah/ubah peran/nonaktifkan/hapus pengguna (`server/auth.ts`), simpan/pulihkan versi (`server/versions.ts`), backup (`server/backup.ts`), ack/catatan alarm, serta buat/hapus maintenance.
- Edit peta Yjs: jangan mencatat setiap update. Catat ringkas per sesi kolaborasi (siapa, kapan, jumlah perubahan) di `server/collab.ts` saat koneksi ditutup.
- `GET /api/audit?limit=&before=` hanya admin.
- Halaman `/akses`: ganti bagian aktivitas dummy dengan data ini. Daftar pengguna juga diambil dari tabel `users` asli (bukan dummy) bila mudah. Kalau tidak mudah, catat di Comments.

Tes: login gagal tercatat tanpa password, viewer/editor ditolak (403) di `/api/audit`, pemangkasan retensi.

## Comments
Selesai 2026-11-28.

Ringkasan:
- Migrasi 6: tabel `audit (seq, t, user, action, target, detail)` + indeks `audit_t`. `user` = username pelaku (`sistem` untuk backup).
- `server/audit.ts`: helper `audit(req|user|string|null, action, target?, detail?)` (gagal tulis tidak menggagalkan aksi), `pruneAudit` (180 hari, dipanggil di housekeeping `server/monitor.ts`), `GET /api/audit?limit=1..500&before=<seq>` dan `GET /api/audit/users` (pengguna asli + aktivitas terakhir + jumlah login gagal 24 jam). Keduanya hanya admin (403 untuk lainnya). Tidak meng-import auth.ts (hindari siklus).
- Dicatat: login sukses/gagal (username saja; bila bukan bentuk username sah disimpan `(tidak valid)` supaya sandi yang salah ketik di kolom user tidak tersimpan; tidak dicatat saat 429 diblokir), logout, ganti sandi sendiri, admin tambah/peran/reset sandi/nonaktif/aktif/hapus pengguna, simpan/pulihkan versi (bukan snapshot otomatis), backup harian (sukses/gagal), ack alarm (hanya bila benar berubah) dan catatan alarm, buat/hapus maintenance, unggah denah.
- Edit peta Yjs: `server/collab.ts` menghitung update per socket (origin = ws), satu entri `peta.edit` saat koneksi ditutup bila ada perubahan (jumlah perubahan + durasi). Listener dilepas saat tutup.
- `/akses`: data dummy diganti data asli. Pengguna dari tabel `users`, log audit 100 terbaru, ringkasan (pengguna, admin, aktif 24 jam, login gagal 24 jam). Kolom MFA/Tim dihapus (tidak ada sumbernya). Non-admin melihat kartu "Hanya admin".

File: server/db.ts, server/audit.ts (baru), server/auth.ts, server/versions.ts, server/backup.ts, server/alarms.ts, server/maintenance.ts, server/plans.ts, server/collab.ts, server/monitor.ts, server/plugins.ts, src/pages/Access.tsx, tests/audit.test.ts (baru), tests/server.test.ts.

Verifikasi: typecheck lulus, lint tanpa warning baru, `npm test` 160 tes lulus (26 file). Tes: login gagal tercatat tanpa sandi, viewer/editor 403 di `/api/audit`, paginasi `before`, pemangkasan retensi 180 hari, sesi edit peta tercatat. Browser (vite 5210, data scratchpad): `/akses` sebagai admin menampilkan pengguna asli dan log (login, gagal masuk, backup); sebagai viewer tampil "Hanya admin".

Belum dicek / di luar cakupan: perubahan pengguna lewat CLI (`server/cli.ts`) tidak diaudit. Endpoint dummy `/api/metrics/access` dan tipe `AccessData` dibiarkan (tidak dipakai halaman lagi). Paginasi "muat lebih lama" di UI belum ada (API sudah mendukung `before`).

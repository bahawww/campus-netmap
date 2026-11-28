# 10 Log audit asli

Status: ready-for-agent
Blocked by: 01, 02, 03 (nomor migrasi)

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu.

- Migrasi: `audit (seq PK, t INTEGER, user TEXT, action TEXT, target TEXT, detail TEXT)` + indeks `(t)`. Retensi 180 hari, dipangkas di tick yang sudah ada.
- Helper `audit(req|user, action, target, detail?)` di `server/audit.ts`. Catat: login sukses dan gagal (username saja, JANGAN password), logout, tambah/ubah peran/nonaktifkan/hapus pengguna (`server/auth.ts`), simpan/pulihkan versi (`server/versions.ts`), backup (`server/backup.ts`), ack/catatan alarm, serta buat/hapus maintenance.
- Edit peta Yjs: jangan mencatat setiap update. Catat ringkas per sesi kolaborasi (siapa, kapan, jumlah perubahan) di `server/collab.ts` saat koneksi ditutup.
- `GET /api/audit?limit=&before=` hanya admin.
- Halaman `/akses`: ganti bagian aktivitas dummy dengan data ini. Daftar pengguna juga diambil dari tabel `users` asli (bukan dummy) bila mudah. Kalau tidak mudah, catat di Comments.

Tes: login gagal tercatat tanpa password, viewer/editor ditolak (403) di `/api/audit`, pemangkasan retensi.

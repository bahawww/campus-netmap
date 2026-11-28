# Data integrity: deletes, IDs, log

Status: resolved

- server/validate.ts:122 deletes by editors skip all checks; deleting building/device leaves dangling rooms, doors, links.
- server/validate.ts: only KINDS maps observed; new Yjs root types are unchecked and persist.
- server/validate.ts log observer checks inserts only; deletes from log array unchecked, audit trail tamperable.
- src/dataStore.ts:479 device id from local used set; two editors adding at once collide on SW-n, last writer wins.
- src/dataStore.ts:485 auto IP 10.0.L.(count+10+i) duplicates after delete+add; pick first free host.

## Comments

- Fixed (all 5 items). 2026-11-27.
  - Deletes: klien sudah berantai dalam satu transaksi (`prune`, removeBuilding/Floor/Items). Server memeriksa isi akhir transaksi (`stillReferenced`): hapus gedung/ruangan/perangkat yang masih dirujuk (ruangan/perangkat/pintu, pintu, kabel) dikembalikan lewat mekanisme fix/flush yang ada, bukan cascade server (cascade diam-diam menghapus data orang lain; revert konsisten dengan desain validator). Tidak dicek: lantai (`floors[]`) yang dihapus dengan ruangan masih di level itu; klien sudah cascade, server belum.
  - Root tak dikenal: `afterTransaction` mengosongkan item root di luar KINDS + `log` (hapus item langsung lewat `_start`/`_map`, internal Yjs) dan mencatat di log. Update yang membawa root itu tetap ada di ydoc_updates sebagai tombstone dan terhapus saat compact (GC).
  - Log: hapus / sisip di tengah dikembalikan dari `shadow` (isi log sebelum transaksi). Klien tidak lagi menghapus log (gabung baris beruntun jadi lewati, pangkas > 500 dipindah ke server, sisa 400).
  - ID perangkat: ID tidak pernah ditampilkan/di-parse (UI pakai `name`; LibreNMS cocok lewat kolom librenms/IP/nama; monitor memakai id hanya sebagai kunci). Jadi ID baru `SW-3-ab12` (nomor + sufiks acak): tabrakan antar-editor praktis mustahil. Server tidak bisa mendeteksi tabrakan karena Yjs LWW sudah menggabungkannya jadi satu nilai (tampak seperti edit biasa). ID lama tidak diubah.
  - IP otomatis: `freeIp` (src/dataUtil.ts) = host bebas pertama di 10.0.L.x mulai .10; tes di tests/ids.test.ts.

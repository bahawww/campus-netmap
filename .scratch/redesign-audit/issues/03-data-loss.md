# Data loss: export compact, backup, snapshot

Status: resolved

Needs repro before fixing.
- server/cli.ts:147 export calls bindDoc -> compact() (DELETE+INSERT) with no heartbeat guard, unlike import (cli.ts:151).
- server/backup.ts:146 backups copy DB only, not dataDir/plans/ floor images; no temp+rename, no integrity_check.
- server/versions.ts:206 auto-snapshot throttle returns without rescheduling; last edit in window never snapshotted.
- server/librenms.ts:34 fetch failure -> empty list -> apply(exclusive=true) wipes device states.
- /healthz does not touch DB.

## Comments

Diverifikasi dari kode, lalu diperbaiki (tests/backup.test.ts, tests/librenms.test.ts; typecheck, vitest 71/71, check-topology hijau).
- export compact: NYATA. bindDoc() selalu compact() (DELETE+INSERT dari snapshot yang dimuat) tanpa cek heartbeat; saat server hidup, baris yang ditulis server sesudah muat hilang. Fix: bindDoc(..., readOnly=true) dari cli export (tanpa seed/compact/hook tulis). Tes: jumlah baris ydoc_updates tetap setelah export.
- backup: NYATA. Hanya DB, tanpa plans/, tanpa temp+rename, tanpa integrity_check. Fix: plans/ disalin ke backup/plans-YYYYMMDD/ (tmp lalu rename), db via VACUUM INTO .tmp + PRAGMA integrity_check, gagal = .tmp dihapus + error dicatat (logger), rename; rotasi 14 untuk keduanya. Tes: db+plans+rotasi+tanpa sisa .tmp. Catatan: tidak ada tes untuk jalur integrity gagal.
- auto-snapshot: NYATA. Timer 20s keluar saat < AUTO_EVERY tanpa jadwal ulang. Fix: jadwal ulang di lastAt+AUTO_EVERY (timer yang sama, sudah dibersihkan saat http close). Tanpa tes (timer 20s+5m tidak murah).
- librenms: SEBAGIAN SALAH. Kegagalan /devices melempar error -> pollLnms catch -> apply() tidak dipanggil, state terakhir dipertahankan, lnms.error terisi, status stale lewat lnms.at. Fallback [] hanya untuk alerts/ports (opsional), tidak menyentuh apply. Satu celah nyata: respons status=ok tanpa array devices jadi [] lalu exclusive membuang semua status. Fix: lempar error bila devices bukan array. Tes ditambah.
- /healthz: NYATA. Selalu 200. Fix: SELECT 1, 503 bila gagal; tetap tanpa auth. Jalur 503 tidak dites (sulit memaksa db gagal).

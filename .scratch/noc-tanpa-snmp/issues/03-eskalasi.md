# 03 Eskalasi alarm yang tidak di-ack

Status: resolved
Blocked by: 01, 02

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu.

- Env `NETMAP_ESCALATE_MIN` (bawaan 15, 0 = mati). Alarm `open`, tidak suppressed, dan belum di-ack lebih dari N menit dikirim ulang lewat `notify()` dengan prefiks "⏫ Belum ditangani N mnt". Satu alarm maksimal 3 kali eskalasi, dengan jeda N menit (simpan `escalations INTEGER` dan `last_escalated INTEGER`, migrasi baru).
- Opsional env `NETMAP_TELEGRAM_ESCALATE_CHAT`: bila diisi, eskalasi dikirim ke chat ini, bukan chat biasa. Jangan menyalin token ke log.
- Cek eskalasi dijalankan di tick monitor yang sudah ada, tanpa timer baru.
- UI `/alarm`: kolom "eskalasi" (jumlah).

Tes: pakai waktu palsu (`now` sebagai parameter), eskalasi tepat sekali per jeda, berhenti setelah 3 kali, berhenti saat ack atau resolved.

## Comments
- Migrasi 5: `alarms.escalations INTEGER NOT NULL DEFAULT 0`, `alarms.last_escalated INTEGER`.
- `server/alarms.ts` `escalate(min, now)`: alarm `open`, `suppressed = 0`, `parent IS NULL`, `escalations < 3`, umur > N menit dan jeda sejak `last_escalated` > N menit. Menaikkan hitungan dan mengembalikan alarm yang dikirim ulang.
- `server/monitor.ts`: `NETMAP_ESCALATE_MIN` (bawaan 15 bila kosong, 0/tidak valid = mati) dicek di awal `tick()` yang sudah ada (semua mode, tanpa timer baru). Baris "⏫ Belum ditangani N mnt  <perangkat> (eskalasi k/3)" lewat `notify()`. `notify` kini punya outbox per chat; `NETMAP_TELEGRAM_ESCALATE_CHAT` opsional, kosong = chat biasa. Token tidak pernah ditulis ke log.
- `server/maintenance.ts` `releaseSuppressed`: set `last_escalated = now` agar eskalasi pertama datang N menit setelah maintenance selesai, bukan langsung.
- UI `/alarm`: kolom "Eskalasi" (jumlah, mis. `2×`). `docs/architecture.md`: dua env baru.
- Tes `tests/escalate.test.ts` (waktu palsu): sekali per jeda, berhenti di 3, berhenti saat ack/resolved, tidak untuk suppressed/anak, 0 = mati, jeda setelah lepas maintenance.
- Verifikasi: typecheck, lint (hanya warning lama), `npm test` 157 tes lulus. Browser: dev server data-03 dengan `NETMAP_ESCALATE_MIN=1`, alarm uji umur 5 mnt tereskalasi di tick monitor dan tampil `1×` di /alarm, tanpa error halaman.
- Belum dicek: kirim Telegram sungguhan (token tidak diisi di uji). Eskalasi tetap dihitung walau Telegram tidak dikonfigurasi. "N mnt" di pesan = umur alarm sejak dibuka (bukan nilai env). Saat sumber probe/LibreNMS basi, eskalasi tetap jalan untuk alarm yang masih open.

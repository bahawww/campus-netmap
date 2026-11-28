# 03 Eskalasi alarm yang tidak di-ack

Status: ready-for-agent
Blocked by: 01, 02

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu.

- Env `NETMAP_ESCALATE_MIN` (bawaan 15, 0 = mati). Alarm `open`, tidak suppressed, dan belum di-ack lebih dari N menit dikirim ulang lewat `notify()` dengan prefiks "⏫ Belum ditangani N mnt". Satu alarm maksimal 3 kali eskalasi, dengan jeda N menit (simpan `escalations INTEGER` dan `last_escalated INTEGER`, migrasi baru).
- Opsional env `NETMAP_TELEGRAM_ESCALATE_CHAT`: bila diisi, eskalasi dikirim ke chat ini, bukan chat biasa. Jangan menyalin token ke log.
- Cek eskalasi dijalankan di tick monitor yang sudah ada, tanpa timer baru.
- UI `/alarm`: kolom "eskalasi" (jumlah).

Tes: pakai waktu palsu (`now` sebagai parameter), eskalasi tepat sekali per jeda, berhenti setelah 3 kali, berhenti saat ack atau resolved.

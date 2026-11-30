# Alarm tidak terbuka untuk perangkat yang sudah down sebelum fitur alarm aktif

Status: needs-triage
Type: task

## Masalah

Alarm hanya dibuka pada transisi up→down di `server/monitor.ts` (`apply()` → `statusChange()` → `onStatus()` di `server/alarms.ts`). Perangkat yang statusnya sudah `down` di tabel `device_status` sebelum fitur alarm dipasang tidak pernah mengalami transisi lagi, jadi tidak pernah punya baris alarm.

Bukti (2026-11-28, container `campus-netmap-formwork` :5175):
- `/api/status`: banyak perangkat `down` sejak `2026-11-27T19:13:27Z` (mis. `SW-1`, `RT-1`).
- `/api/alarms`: `[]`.
- Akibat di UI: Pemantauan menampilkan "Alarm aktif 0" di samping "2 perangkat offline", dan badge Alarm di nav kosong.

## Usulan

Saat monitor start (dan saat `state` dimuat dari `device_status`), untuk setiap perangkat yang dipantau dengan status `down`, panggil `onStatus(id, name, 'down', since)` sekali. `onStatus` sudah idempoten (`WHERE NOT EXISTS ... state IN ('open','ack')`). Pertimbangkan maintenance aktif (`suppressed`) dan korelasi root cause (`correlate`) seperti jalur transisi biasa. Notifikasi Telegram untuk backfill sebaiknya tidak dikirim (atau satu ringkasan), supaya restart tidak membanjiri chat.

## Kriteria selesai

- Tes: DB dengan `device_status` down tanpa baris alarm → setelah start, ada tepat satu alarm `open` per perangkat; start kedua tidak menambah baris.
- Tidak ada pesan Telegram per perangkat saat backfill.

Ditemukan saat gerbang Fase 1 rombak UI (`.scratch/ui-overhaul/PLAN.md`). Di luar lingkup rombak UI.

# 11 Kapasitas port per switch

Status: ready-for-agent
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu. Hanya klien.

- Untuk setiap perangkat ber-`ports` (src/types.ts, jumlah port fisik), port terpakai = jumlah kabel yang terhubung ke perangkat itu. Bila kabel menyimpan nomor port (cek `src/links.ts` dan `PortGrid`), hitung port unik. Sisa = ports - terpakai.
- Tampilkan di `/perangkat`: kolom "Port" (terpakai/total + bar kecil). Filter "hampir penuh" (>= 80%). Di detail perangkat: ringkasan yang sama.
- Panel "Kapasitas" di Ringkasan: switch dengan sisa port <= 2, serta per gedung total port bebas.
- Perangkat tanpa `ports` tampil "-" dan masuk daftar "data port belum diisi" (sambungkan ke cek data di `src/checks.ts` bila polanya cocok).
- Kabel lebih banyak dari `ports` = peringatan data (bukan crash).

Tes: hitung terpakai (dengan dan tanpa nomor port), kelebihan kabel, ports kosong.

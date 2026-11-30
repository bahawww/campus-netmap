# 11 Kapasitas port per switch

Status: resolved
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu. Hanya klien.

- Untuk setiap perangkat ber-`ports` (src/types.ts, jumlah port fisik), port terpakai = jumlah kabel yang terhubung ke perangkat itu. Bila kabel menyimpan nomor port (cek `src/links.ts` dan `PortGrid`), hitung port unik. Sisa = ports - terpakai.
- Tampilkan di `/perangkat`: kolom "Port" (terpakai/total + bar kecil). Filter "hampir penuh" (>= 80%). Di detail perangkat: ringkasan yang sama.
- Panel "Kapasitas" di Ringkasan: switch dengan sisa port <= 2, serta per gedung total port bebas.
- Perangkat tanpa `ports` tampil "-" dan masuk daftar "data port belum diisi" (sambungkan ke cek data di `src/checks.ts` bila polanya cocok).
- Kabel lebih banyak dari `ports` = peringatan data (bukan crash).

Tes: hitung terpakai (dengan dan tanpa nomor port), kelebihan kabel, ports kosong.

## Comments
Ringkasan:
- `src/ports.ts` (baru): `portUsage` menghitung port terpakai dari kabel di data peta. Kabel berlabel port dihitung per label unik (`portKey`, jadi Gi1/0/1 dan Gi2/0/1 berbeda), kabel tanpa label dihitung satu port per kabel, link `wireless` tidak dihitung. `ports` kosong atau 0 = data port belum diisi (`total: null`). Kelebihan kabel = `over`, sisa dijepit ke 0. `capacity` merangkum switch sisa <= 2, port bebas per gedung, dan switch/router tanpa data port.
- `/perangkat`: kolom "Port" (terpakai/total + Meter, merah dengan tanda peringatan bila kabel melebihi port, "-" bila tanpa data), filter "Hampir penuh" (>= 80%), ringkasan port juga di daftar ponsel.
- Detail perangkat: baris "Port terpakai" di kartu Info perangkat (dari data peta, bukan kartu "Port dan interface" yang dummy).
- Ringkasan: kartu "Kapasitas port" (switch hampir penuh, port bebas per gedung, daftar "Data port belum diisi").
- `src/checks.ts`: cek kelebihan kabel memakai `portUsage` (wireless tidak dihitung lagi, label duplikat dihitung sekali); peringatan baru "data port belum diisi" hanya untuk switch, agar AP/server tidak membanjiri daftar masalah editor.

File: src/ports.ts, tests/ports.test.ts, src/checks.ts, src/pages/Devices.tsx, src/pages/DeviceDetail.tsx, src/pages/Overview.tsx.

Verifikasi: typecheck, lint (hanya warning lama), test 17 file / 107 tes lulus. Cek browser (vite 5211, data scratch data-11, `ports` diisi lewat updateDevice): kolom Port, filter Hampir penuh (2 baris), kartu Kapasitas port, dan detail Switch 2 (9/10, sisa 1) tampil benar.

Belum dicek: tampilan ponsel; asal beberapa respons 403 di konsol saat cek browser (tidak diselidiki). Hitungan `PortGrid` (per nomor kotak, tanpa kabel tanpa label) bisa berbeda dari hitungan baru ini untuk perangkat yang sama.

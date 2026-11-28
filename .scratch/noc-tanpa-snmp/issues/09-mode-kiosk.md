# 09 Mode layar dinding (kiosk)

Status: ready-for-agent
Blocked by: -

## Prompt
Baca `.scratch/noc-tanpa-snmp/spec.md` dulu. Hanya klien.

- Rute `/dinding`: tanpa sidebar dan header (bypass `Shell`), font besar, tema gelap paksa. Isinya bergilir tiap N detik (`?rotasi=30`) antara Ringkasan kesehatan per gedung, peta digital twin (read-only), dan daftar alarm aktif (bila tiket 01 sudah ada; bila belum, kejadian terbaru).
- Tombol layar penuh (Fullscreen API). Kursor disembunyikan setelah diam. Jam dan "terakhir diperbarui". Indikator merah besar bila data basi lebih dari 3x interval polling.
- KEAMANAN: tetap di balik login biasa. Jangan membuat bypass auth atau token di URL. Cukup login sekali dengan akun viewer di PC dinding.
- Tidak ada aksi tulis di layar ini.

Verifikasi: buka `/dinding` di browser, rotasi jalan, tidak ada error konsol, dan tidak memicu render ulang berat (cek memori setelah beberapa putaran).

# Prosedur kerja untuk worker (twin-hardening)

Rencana induk: `/opt/campus-netmap-v4/.scratch/twin-hardening/PLAN.md`. Baca HANYA bagian butirmu di bagian 6, bagian 3 (baris yang relevan), dan bagian 10. Jangan baca seluruh berkas dan jangan baca `.scratch/v4/PLAN.md`.

## Aturan
1. Tujuan: kerjakan SATU butir, satu cabang, satu PR kecil ke `beta`. Jangan mengerjakan butir lain dan jangan menambah fitur di luar butirmu.
2. Checkout: kamu berada di worktree terpisah. Jalankan `git fetch origin && git switch -c <cabang> origin/beta` (nama cabang dari bagian 10 plan). Jangan menyentuh `/opt/campus-netmap`, `/opt/campus-netmap-v4`, `/opt/campus-netmap-beta`, container, data alpha/beta/prod, atau branch `main`.
3. Kode dibaca dengan sempit: `graphify` tidak dipakai (basi). Pakai `grep -n` dan baca potongan baris, jangan baca `MapView.tsx` utuh kecuali butirmu A1a.
4. Alur untuk logika baru: tulis tes dulu dan lihat gagal, lalu implementasi sampai hijau. Tes menguji perilaku yang terlihat, bukan internal.
5. Gerbang (semua harus hijau sebelum PR). Di worktree-mu:
   ```
   D="docker run --rm --user $(id -u):$(id -g) -e HOME=/tmp -v $(pwd):/app -w /app node:22"
   $D npm ci --silent        # sekali, karena worktree baru belum punya node_modules
   $D npm run typecheck && $D npm run lint && $D npm test && $D npm run build
   ```
   Tempel ringkasan hasil (jumlah tes lulus, error bila ada) di PR. Bila ada kegagalan yang sudah ada di `origin/beta` (bukan karenamu), laporkan satu baris dan lanjut. `tests/librenms.test.ts` kadang flaky, jalankan ulang sekali.
6. Commit: bahasa Indonesia, `type(scope): subjek`, badan singkat. TANPA trailer AI (`Co-Authored-By`, "Generated with"), tanpa nama AI. Stage hanya berkas yang kamu ubah. Jangan commit `.scratch/`, `node_modules`, atau data.
7. PR: `git push -u origin <cabang>` lalu `gh pr create --base beta --head <cabang>`. Judul `type(scope): subjek`. Isi maksimal 40 baris dengan heading `##` berurutan: Why, What changed, Scope, Tradeoffs, Blast Radius, Verification (kosong dibuang). Buka siap-review, bukan draft. Tanpa trailer AI.
8. Jangan deploy, jangan merge, jangan force-push, jangan menghapus data. Jangan memakai tool yang menampilkan pertanyaan ke manusia: ambil pilihan yang bisa dibatalkan, lalu tulis pilihanmu di PR.
9. Komentar kode: hanya "kenapa" yang tak terlihat dari kode, satu baris. Jangan hapus atau persingkat komentar yang sudah ada. Jalan pintas yang punya batas diberi komentar `shortcut: <batas>, <kapan ditingkatkan>`.
10. Bahasa kode, tes, commit, PR: Indonesia, mengikuti gaya berkas sekitar.

## Laporan akhir (balasan terakhirmu, maksimal 15 baris)
- URL PR dan SHA head.
- Hasil gerbang (angka nyata, bukan "hijau" saja).
- Perubahan perilaku yang terlihat user (atau "tidak ada").
- Hal yang tidak kamu verifikasi dan risiko yang kamu lihat.
- Klaim di plan yang ternyata salah, kalau ada.
Jangan menempelkan diff atau log panjang. Taruh log panjang di `/tmp` atau komentar PR.

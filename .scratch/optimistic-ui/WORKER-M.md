# Aturan worker migrasi Astryx (M/H) — baca semua

Base: branch `optimistic/int` (sudah ada Astryx 0.7.17, tema `netmap` di src/themes/netmap + src/astryx-themes.ts, <Theme> di src/App.tsx, layer CSS di src/layers.css, Hairline 0.5.1 + var --hairline-* di src/index.css, halaman contoh dev-only src/pages/AstryxSmoke.tsx, store optimistic src/pending.ts).
Plan: /opt/campus-netmap/.scratch/optimistic-ui/PLAN.md — baca "Arah desain", tabel temuan audit S1–S12, dan baris milikmu.

Cara kerja Astryx (wajib):
- Sebelum memakai komponen: `astryx component <Nama> --dense` dari dalam worktree (CLI menjawab versi proyek). Pola: `astryx docs <topik> --dense`. Jangan baca file di node_modules.
- Nama prop Astryx: teks tombol/badge/tab di `label`; boolean berawalan is/has; input pakai value + onChange.
- Tanpa hex/px mentah baru: pakai komponen atau token. Tailwind boleh untuk layout lokal, nilai dari token. Tidak menaikkan scripts/ui-gate.colors.
- Komponen lama di src/components/ui/* JANGAN dihapus (M10 yang menghapus); cukup berhenti memakainya di permukaan milikmu.

Unslop (heydamir) untuk permukaan milikmu, urut: spacing (grid 4px) → warna (netral graphite, satu aksen, status diredam) → ikon (satu set, satu ukuran, warna peran teks) → copy (bahasa Indonesia, istilah teknis boleh Inggris, tanpa tanda seru/titik di label, sentence case) → type (sans + tabular-nums; mono hanya IP/MAC/ID; berat 400–600) → layout (fitur dan urutan tetap) → detail (radius bersarang, kontrol 8–10 bukan pill, fokus terlihat) → visual (tidak ada dekorasi baru) → motion (tanpa loop/bounce, sebut properti transisi). Tanda khas `data-pending` (garis putus) hanya untuk status konfirmasi server.

Aturan repo:
- graphify: `graphify query "<pertanyaan>"` dari /opt/campus-netmap sebelum membaca kode.
- node_modules = symlink ke /opt/campus-netmap/.claude/worktrees/opt-int/node_modules. JANGAN npm install / ubah package.json.
- Komentar bahasa Indonesia satu baris, hanya "kenapa". Ikuti gaya kode sekitar.
- Tes yang ada harus tetap hijau; perbarui tes yang menguji markup lama bila perlu (sebut di laporan). Tambah tes perilaku untuk logika baru.
- Verifikasi wajib: `npm run typecheck && npm run lint && npx vitest run && npx vite build` (lapor angka; tes SSR pages6c/kiosk kadang timeout karena beban — jalankan ulang file itu sendiri sebelum melapor gagal).
- Visual: server dev butuh login + DB, jadi tidak wajib. Bila mau, render permukaanmu di halaman dev-only /__astryx atau konfigurasi vite sementara tanpa plugin server (hapus sesudahnya); simpan PNG di /opt/campus-netmap/.scratch/optimistic-ui/shots/<baris>-{light,dark}.png.
- Commit konvensional bahasa Indonesia, satu commit per baris plan. JANGAN tambah Co-Authored-By / atribusi AI. Jangan push, deploy, sentuh docker/SQLite live, atau file di luar worktree.
- Laporan akhir (<35 baris): PASS / ISSUES / BLOCKED, SHA, file, hasil verifikasi, temuan S yang diperbaiki, deviasi + alasan.

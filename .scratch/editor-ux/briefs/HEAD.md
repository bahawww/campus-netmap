# Gelombang 3–4 — aturan bersama
1. Baca dulu `/opt/campus-netmap/.scratch/editor-ux/COMMON.md` (aturan wajib), `KIT.md` (API kit editor), `PLAN.md` §2–§5.
2. Worktree kamu dibuat dari alpha; pindah ke basis integrasi dulu: `git checkout -B <branch-kamu> editor-ux` (editor-ux = 399fd8f atau lebih baru). Jangan sentuh `/opt/campus-netmap-ux`.
3. graphify: jalankan `graphify query "<pertanyaan>"` sebelum grep/baca file sumber; `graphify update .` setelah ubah kode (jangan commit graphify-out).
4. Tata letak sekarang: Lapisan kiri (`src/components/editor/Lapisan.tsx` + `lapisan/`), Properti kanan (`Properti.tsx` + `props/`), dok bawah (`Toolbar.tsx`), bilah status (`Hud.tsx`), atas (`editor/TopBar.tsx`), cangkang `EditorPanel.tsx`. Registry aksi `src/editorActions.ts`, alat `src/editorTools.ts`.
5. Commit sering (pesan Bahasa Indonesia gaya repo, tanpa trailer AI, `git add` path eksplisit). Batas API bisa memutus sesi: WIP yang belum di-commit hilang.
6. Hanya file di daftar "milikmu". File lain perlu diubah? Hunk sekecil mungkin dan sebutkan di laporan.
7. Gate wajib hijau (lihat COMMON.md). Lab: port di brief kamu, data salinan saja. Lihat screenshot sendiri sebelum lapor.

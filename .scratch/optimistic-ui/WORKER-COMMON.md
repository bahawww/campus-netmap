# Aturan bersama worker gelombang O (baca semua)

- Plan: /opt/campus-netmap/.scratch/optimistic-ui/PLAN.md. Baca "Keputusan", "Arah desain" (terutama Tanda khas), dan baris Fase O milikmu.
- Kerjakan HANYA di worktree yang disebut di brief. node_modules = symlink ke checkout utama: JANGAN npm install / tambah dependensi.
- Sebelum membaca kode: `graphify query "<pertanyaan>"` dari /opt/campus-netmap. Baca file mentah hanya baris yang ditemukan graph.
- Store optimistic sudah ada di `src/pending.ts`: `runOptimistic({kind,target,patch,send:(idemKey)=>fetch(...,{headers:{'Idempotency-Key':idemKey}}),landed:(serverState)=>boolean})` mengembalikan id op; `observe(serverState)` dipanggil setiap poll/refresh dengan state server segar; `overlay(serverList, ops, apply)` untuk selector; `usePending` (zustand {ops}); `dismiss(id)`; op.retry(); op.status 'pending'|'failed'; op.error.
- Server sudah menerima header `Idempotency-Key` di POST /api/maintenance, /api/users, /api/versions (+ /restore).
- UI sekarang: tampilan berubah SEKETIKA (tanpa await sebelum update). Hapus spinner `loading`/`busy` dan `disabled` saat menunggu untuk aksi milikmu. Elemen yang mewakili item tertunda diberi atribut `data-pending="pending"` atau `data-pending="failed"` (gaya visualnya dikerjakan nanti di O10; jangan tambah CSS baru). Gagal: item kembali ke keadaan server, alasan dari server tampil inline di dekat item, plus `toast.error(alasan, { action: { label: 'Coba lagi', onClick: op.retry } })` dari `src/components/ui/Toast.tsx`. Tutup toast tanpa retry = biarkan; boleh panggil `dismiss(id)` saat item tidak relevan lagi.
- Komentar: bahasa Indonesia, satu baris, hanya "kenapa". Ikuti gaya kode sekitar (satu baris padat, tanpa titik koma).
- Uji: vitest (happy-dom ada) di tests/, gaya ikuti tes yang ada; fetch di-mock. Minimal: perubahan tampil sebelum fetch selesai; gagal mengembalikan keadaan + alasan; retry memakai Idempotency-Key yang sama; poll di tengah op tidak membatalkan overlay.
- Verifikasi wajib: `npm run typecheck && npm run lint && npx vitest run` di worktree (lapor jumlah lulus/gagal; nama tes gagal persis).
- Commit konvensional bahasa Indonesia seperti log repo, satu commit per baris plan. JANGAN tambah Co-Authored-By / atribusi AI apa pun. Jangan push, deploy, sentuh docker atau SQLite live, atau file di luar worktree.
- Laporan akhir (<35 baris): PASS / ISSUES / BLOCKED, SHA per commit, file yang diubah, hasil verifikasi, deviasi dari plan + alasan.

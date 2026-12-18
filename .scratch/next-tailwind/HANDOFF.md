# Handoff migrasi Next + Tailwind (2026-12-18)

Kerja dihentikan di tengah Fase 3 putaran 1. Dokumen pendamping: `PLAN.md`, `WORKER-RULES.md`, `F3-BRIEF.md` di folder ini.

## Keadaan lingkungan

| Env | Container | Image | Rollback |
|---|---|---|---|
| alpha | `campus-netmap-alpha` (port 5175) | `campus-netmap:alpha-next-0abc98aa` (Fase 2) | `campus-netmap-alpha-prev-d46f495f` (Fase 1) |
| beta | `campus-netmap-beta` | `beta-34c3747` (belum Next) | `beta-prev-23ba9d6`, `beta-prev-c6aad06` |
| prod | `campus-netmap` | `rel-0040d1b` (belum Next) | lihat memori rilis prod |

- `origin/alpha` = 0abc98aa (Fase 2). `origin/main` = 3666212f. `origin/beta` = 34c37475 dan **bercabang** dari alpha, jadi beta tidak bisa fast-forward. Rekonsiliasi diperlukan di Fase 5.
- Hash ekspor alpha sebelum dan sesudah deploy Fase 2: `5aff91142876be06` (`docker exec campus-netmap-alpha node server/cli.ts export | sha256sum | cut -c1-16`).
- Backup data alpha: `/opt/campus-netmap-formwork-data.bak-20261218-f2.tgz`.

## Selesai

- **Fase 0**: spike GO.
- **Fase 1**: SPA di atas Next 16 custom server (`server/index.ts`), Vite dibuang dari runtime. Live alpha 2026-12-17.
- **Fase 2**: Tailwind v4 (`app/globals.css`, satu `@theme static`, layer order di `src/layers.css`), primitif `src/ui/` (Radix), galeri `app/dev/ui`, penjaga `tests/tailwind/*`, codemod `scripts/migrate/stylex-to-tw.ts`, harness paritas `scripts/parity/run.sh`. Live alpha 2026-12-18.
- **Fase 3 putaran 1, sebagian**. Sudah di-merge ke `feat/next-tailwind` (c1f28e30):
  - `f3/s4` perangkat (Devices, DeviceDetail, panel, konsol, port, rak, SplitPane, Row)
  - `f3/s6` chrome peta (MapView, Hud, Toolbar, pin, inspector, ConfirmAction)
  - `f3/perf` kompresi `/api` (br/gzip, `server/compress.ts`), notifikasi tanpa fetch ganda, prefetch DigitalTwin paling akhir
  - perbaikan penjaga warna dan radius (dibaca dari `@theme`)
  - Gerbang penuh (vitest, e2e) **belum** dijalankan ulang setelah merge-merge ini.

## Belum selesai

### Fase 3 putaran 1: slice belum di-merge

Semua branch sudah di-push ke origin.

| Branch | Isi | Keadaan | Uji merge ke `feat/next-tailwind` |
|---|---|---|---|
| `f3/s1` | Shell, BottomNav, NotificationBell, App, toast, account, formwork, CommandPalette | Commit lengkap, laporan akhir belum ada | konflik `tests/radius.test.ts` |
| `f3/s2` | Akses, Akun, Laporan, ReportSchedule | Sudah merge `f3/s1` (ambil versi S1 untuk `src/account/**`) | konflik `tests/radius.test.ts` |
| `f3/s3` | Alarm, AlarmSplit, Pemantauan, NetworkPressure, Leaderboard, DayGrid, Insights, Marquee | Commit WIP terakhir b71d7dd7 belum diverifikasi, paritas sedang jalan saat berhenti | bersih |
| `f3/s5` | Ringkasan, MapPanel, DigitalTwin, Topologi, twin controls, replay, history, diff | e2e belum jalan | konflik `tests/radius.test.ts` |
| `f3/s7` | editor/**, EditorLayer, EditorPanel | Commit WIP 50654e36 menyentuh `src/ui/*`, `app/globals.css`, codemod, penjaga. Di luar kepemilikan slice: tinjau dulu | konflik `app/dev/ui/registry.tsx` |

Konflik `tests/radius.test.ts`: ambil versi `feat/next-tailwind` (skala dibaca dari `@theme`), lalu tambah pengecualian slice bila perlu.

Urutan merge yang disarankan: s3, s1, s2 (sudah berisi s1), s5, s7. Setelah itu:

1. Tambah token yang diminta worker: `--color-border-warning` (S4), `@utility` panah `summary` (S6, sekarang `.nm-summary` di `src/components/mapChrome.css`). Rapikan CSS baru yang dobel (SplitPane.css, DeviceConsole.css, RackSection.css, DeviceDetail.css, mapChrome.css).
2. Gerbang penuh: typecheck, lint 0 error, `vitest --maxWorkers=4 --testTimeout=120000`, `next build`, e2e penuh dengan konkurensi rendah. Node lewat docker `node:22` (host Node 18).
3. Isu paritas terbuka:
   - S4: Konsol 8.7k–22k px dan facet terang 18k px belum terjelaskan. Ikon cari/urut di Perangkat 116–202 px.
   - 7 e2e gagal di S4: corner.spec:18, mobileSpec 320/375/414, sub-menu, navOverlap:25. Cek dulu apakah juga gagal di base.
   - S6: 16 klik hook timeout. Selector tanpa grup ("Sambung ke" jadi datar). Bentrok `nm-material` dengan `bg-surface`.
4. Deploy alpha dengan prosedur yang sama dengan Fase 2: hash ekspor, stop, backup tar data, rename container jadi `-prev-0abc98aa`, run image baru, cek hash dan login Playwright dengan akun sementara `uix-deploy-check`, hapus akun, `git push origin HEAD:alpha`, hapus prev `d46f495f` beserta imagenya.

### Fase 3 putaran 2: belum mulai

- `app/(shell)/layout.tsx` plus halaman per rute. `src/router.ts` di atas `next/navigation`, API tetap.
- Redirect `/d/:id` ke `/digital-twin?node=:id`, `/anomali` ke `/digital-twin`, `/log` ke `/`. Hapus catch-all `app/[[...slug]]`. Ini juga perbaikan utang perf muat pertama dari Fase 1. Ukur ulang.
- Audit: desktop, ponsel 390/320, twin/editor/collab, a11y dan aturan desain, sisa StyleX.

### Fase 4: belum mulai

Hapus StyleX, Astryx, Vite (kecuali peer vitest), modul gaya bersama, `themes/`, css astryx, `xstyle` transisi (`// transisi Fase 4: hapus xstyle`), penjaga lama, halaman dev paritas. Gerbang nol-hit CLEANUP-MANIFEST §G. Perbarui docs, `graphify update .`, ukur payload/RAM. Deploy alpha.

### Fase 5: belum mulai, butuh persetujuan owner

- Beta: rekonsiliasi branch beta yang bercabang dari alpha, image baru, simpan `beta-prev-*`.
- Prod: uji kering di salinan DB segar, buka semua gedung lewat Playwright, diff ekspor penuh. **Tanya owner ya/tidak sebelum menghentikan container prod.** Jangan jalankan mcp-live-check di beta/prod.

## Branch

| Branch | Status | Nasib |
|---|---|---|
| `feat/next-tailwind` | Integrasi, di-push ke origin | Di-merge ke `alpha` setelah Fase 3 selesai dan gerbang lolos. Lalu ke beta dan main di Fase 5 |
| `f3/s1`, `f3/s2`, `f3/s3`, `f3/s5`, `f3/s7` | Di-push ke origin, belum di-merge | Di-merge ke `feat/next-tailwind`, lalu dihapus |
| `f3/s4`, `f3/s6`, `f3/perf` | Sudah di-merge ke `feat/next-tailwind`, juga di-push | Hapus |
| `f2/w1`..`f2/w7` | Lokal saja, sudah di-merge (Fase 2) | Hapus |
| `alpha` | Fase 2 live | Tujuan merge berikutnya |
| `beta`, `main` | Belum Next | Fase 5 |

Worktree lokal di `/opt/campus-netmap/.worktrees/`: `next-tailwind`, `f3-s1`..`f3-s7`, `f3-perf`, `f3-trial`, `f3-s1-probe`, `f3-s5-base`, `f2-w*`, `parity-*-base`. Hapus semua kecuali `next-tailwind` setelah merge selesai.

## Aturan wajib (ringkas)

Lihat `WORKER-RULES.md`. Intinya:
- Jangan build atau checkout di `/opt/campus-netmap` (checkout prod).
- Jangan `pkill -f`.
- Jangan sentuh container `campus-netmap*` kecuali saat deploy.
- Commit sebagai `bahawww <130915995+bahawww@users.noreply.github.com>` tanpa atribusi AI.
- Grid 4 px, tanpa nilai arbitrer, tanpa hex di komponen.

# Progres eksekusi editor-ux (orkestrator)

Disetujui pemilik 2026-12-10 malam: eksekusi dengan swarm worker Sonnet (claude-sonnet-5-5, effort low per pstack-models.md). Keputusan §9 memakai rekomendasi: tata letak A, sidebar jadi rail saat edit.
Integrasi: branch `editor-ux`, worktree `/opt/campus-netmap-ux` (dari alpha 8857c73). Baseline gate: 168 file / 1190 tes, lint 0 error.

## Gelombang
1. W1 harness+perbaikan cepat (ux-w1) · W2 registry (ux-w2) · W3 kit primitif (ux-w3) · W4 investigasi nudge (ux-w4) — diluncurkan
2. Dok+status+atas+rail (P2) · Properti kanan (P3) · Lapisan kiri (P4) — dari editor-ux setelah gelombang 1 digabung
3. Menu klik kanan + kecepatan (P5) · sisa perf (P6)
4. Sapu akhir (P7): ponsel, 3D, mode gedung, gelap, a11y, metrik akhir
5. Orkestrator: gate penuh, review, deploy alpha (backup + tag rollback), laporan pagi

## Catatan
- W3 kit digabung 2f8e033. W2 registry digabung 9dca670.
- W4: baseline "200 ms/nudge" di PLAN §1.5 SALAH UKUR. Objek tidak bergeser (LTB L1 penuh, canPlace menolak); 4,2 s = MapLibre keyboard handler menggeser kamera + render GL software. Fix: MapView keyboard mati saat edit+ada pilihan (bug nyata: panah menggeser pilihan DAN kamera). Nudge yang benar-benar memindah: p50 133 → 66–116 ms di headless; lantai render GL software 86–157 ms, jadi ≤16 ms tidak bisa diukur di headless. Target perf di laporan harus dikoreksi; ukur di GPU nyata tidak mungkin di lab.
- W1 digabung ea19e38; gate gabungan gelombang 1 hijau: 171 file / 1215 tes, lint 0 error. Baseline klik ada di baseline.json (metode perf diganti ke 1 ruangan, angka lama §1.5 tidak valid).
- 443d3d9: kerangka Properti.tsx/Lapisan.tsx sebagai sambungan gelombang 2. KIT.md = API kit.
- Gelombang 2 diluncurkan: W5 cangkang+dok+status+atas+rail (ux-w5), W6 Properti (ux-w6), W7 Lapisan (ux-w7).
- ~23:30–04:30 WIB: W5/W6/W7 mati karena batas 5 jam API Claude. WIP belum di-commit tetap di worktree lama. 04:31 diluncurkan ulang (W5b/W6b/W7b) di worktree lama yang sama, diminta commit sering.
- W7 Lapisan digabung (ux-w7 d3c3144). Sisa: hapus ListTab/LayersPanel setelah W5/W6 lepas impor.
- W5 cangkang digabung. API tambah lantai: useAddFloorOpen {want,request,clear} di src/addFloorActions.ts (W6 disuruh buat useAddFloor {want,open,clear}: selaraskan saat gabung W6).
- W6 Properti digabung 5a082d6 (konflik addFloorActions: pakai useAddFloor{want,open,clear} W6, TopBar disesuaikan). 9f43439 hapus StructureTab/BuildingSection/SelectionInspector/ToolsTab/ListTab/LayersPanel + cabang mode gedung ganda. Gate: 173 file / 1227 tes, lint 0 error.
- Lab integrasi uxlab-int (:5220, image campus-netmap:ux-int). Screenshot 1440 terang & 1280 gelap: tata letak A jalan, Lapisan jadi strip di 1280. Cacat: X ganda saat ada pilihan, "Ikut ged…" terpotong, penanda lipat campur (▶ details vs chevron), kontrol navigasi MapLibre mengintip di balik panel kanan, hint status bar terpotong di 1440.
- 05:2x WIB gelombang 3 diluncurkan dari editor-ux 9f43439: W8 menu klik kanan+palette (ux-w8), W9 kecepatan (ux-w9), W10 rapikan Properti+lazy-load (ux-w10). Brief di briefs/.
- W8 digabung c1f25de (menu klik kanan 2D/3D satu komponen ActionRow, palette pakai actionKbd). Lint gabungan 38 warning.
- W9 digabung (klik dua kali = ganti nama, Enter→Properti, Esc→peta). Gate gabungan: 176 file / 1239 tes, lint 0 error/38 warning. Klik tugas inti 16→14 (−12,5 %), target P5 −50 % TIDAK tercapai: baseline sudah jalur terpendek; tugas b/d/f turun 1 klik, a/c/e tetap. Tugas g ganti nama baru 2 klik.
- W10 digabung 399fd8f: Fold seragam, 0 <select>/checkbox native di editor/, X tunggal, hint ≤60 char, kontrol MapLibre geser kiri panel, ctx dirampingkan, lazy ApPlanner/Stamp/PlanPanel/AutoNumber. Chunk EditorPanel 161,4→145,0 kB (gzip 47,0→43,3). Gate: 176 file / 1239 tes, lint 0 error/37 warning. Sisa: input native BulkField/webmcp/datalist/range, select band di inspectors.tsx, adapter controls.tsx.
- 05:36 WIB gelombang 4 diluncurkan dari 399fd8f: W11 sapu tata letak (ponsel/3D/mode gedung/gelap, ux-w11), W12 a11y+keyboard+sisa primitif+verifikasi+perf (ux-w12).
- W11 digabung b54e59f: dok 3D subset, kontrol 3D tidak tertutup Properti, kontrol peta ponsel satu baris, Lapisan sempit di atas dok, hint status pindah baris <520px. Detektor 0 TRUNC/CLIPX/OFFSCREEN di 390/768/1280/1440/1920 terang+gelap; sisa CUT judul bagian Properti (kemungkinan positif palsu). Dok 768 dua baris (diizinkan).
- W12 digabung: axe 0 serious/critical (10 run), jalur keyboard penuh (kecuali titik pertama ruangan perlu mouse), controls.tsx dihapus, select band → Selector, klik dua kali perangkat diperbaiki. Gate akhir editor-ux: 176 file / 1240 tes, lint 0 error/37 warning. Lab final (ux-final) 1440/1920 gelap/390: tanpa error halaman.

---
# LAPORAN PAGI (2026-12-10 06:05 WIB)

## Status
Selesai dan sudah jalan di **alpha :5175** (image `campus-netmap:alpha-ux-d819bc3`). Beta dan prod tidak disentuh. Branch lokal `alpha` di-fast-forward ke `d819bc3` (= `editor-ux`); **belum di-push** ke origin, menunggu izin.

## Yang berubah (lihat di alpha → Digital twin → Edit peta)
- **Tata letak A**: Lapisan kiri (pohon + cari `/` + mata/gembok + kaki "Periksa denah"), Properti kanan selalu ada, dok alat bawah dengan huruf pintasan, bilah status (Snap/Grid/Ortho/Magnet + bantuan), atas kiri pemilih gedung + lantai, atas kanan simpan/urungkan/Selesai/⋮. Sidebar aplikasi jadi rail ikon saat edit. Tab Struktur/Alat/Cari/Periksa hilang. `[`/`]` sembunyikan panel.
- **Satu sumber perintah**: registry aksi menggerakkan dok, menu klik kanan, palette Ctrl+K, bilah status, bantuan, dan pintasan. Nama disatukan (Belah ruangan, Tahan alat, Samakan panjang); `I` = Pin isu.
- **Satu primitif per peran**: ToolButton, ActionRow, Fold, PropRow, NumScrub (label diseret), SwitchRow, Selector Astryx. 0 `<select>`/checkbox native di editor.
- **Menu klik kanan** 2D dan 3D satu komponen, berikon + pintasan, isi per jenis objek, Hapus merah di akhir, bisa keyboard (Shift+F10).
- **Lebih cepat**: klik dua kali objek = ganti nama; Enter di peta = isian pertama Properti; Esc = balik ke peta; chip "Tambah di ruangan ini" (AP/Switch/Router/Server/Pintu/Tangga); tombol + lantai langsung fokus ke nama.
- **Responsif**: <700 px tengah → Lapisan jadi strip; ponsel = lembar bawah Properti/Lapisan; dok 3D hanya alat yang berlaku di 3D; kontrol peta tidak tertutup panel.
- **Bug nyata yang ikut diperbaiki**: panah menggeser objek DAN kamera sekaligus; klik dua kali perangkat jatuh ke pegangan; Tab dari peta tidak bisa ke dok.

## Angka (lab, data salinan alpha, Chromium headless 1440×900)
| Ukuran | Sebelum | Sesudah |
|---|---|---|
| Kontrol terlihat, tanpa pilihan | 98 (56 tombol, 37 input, 5 select, 4 tab) | 62 (55 tombol, 7 input, 0 select, 0 tab) |
| Kontrol, 1 ruangan terpilih | 144 | 41 |
| Kontrol, Ctrl+A | 152 | 68 |
| Lebar peta terlihat, 1 ruangan terpilih | ±536 px | 808 px |
| Lebar peta, tanpa pilihan | ±856 px | 808 px (turun 48 px demi Properti tetap; `[`/`]` untuk peta penuh) |
| Label terpotong/meluap (TRUNC/CLIPX/OFFSCREEN) 390–1920, terang+gelap | 2–8 per keadaan | 0 |
| axe serious/critical (5 keadaan × 2 tema) | tidak diukur | 0 |
| Chunk EditorPanel | 161,4 kB (gzip 47,0) | 145,0 kB (gzip 43,3) + 4 chunk lazy kecil |
| Klik tugas inti (gambar ruangan, taruh AP, kabel, tambah lantai, perbaiki masalah, mode gedung) | 16 | 14 (−12,5 %) |
| Ganti nama ruangan | buka panel, cari isian | 2 klik (klik dua kali) |

## Target yang TIDAK tercapai (jujur)
- **Klik −50 %**: hanya −12,5 %. Skrip baseline sudah memakai jalur terpendek; gambar ruangan, kabel, dan perbaiki masalah tetap sama jumlah kliknya. Hematnya ada di jarak kursor dan "cari di mana tombolnya", yang tidak tertangkap hitungan klik.
- **Nudge ≤16 ms**: tidak bisa dibuktikan di lab. Baseline lama "±200 ms" ternyata salah ukur (objek tidak bergerak, yang lambat kamera ikut geser). Di headless (GL software, 86–157 ms per gambar ulang) nudge p50 sebelum 100 ms, sesudah 67–117 ms (noise). Perlu dicoba di laptop dengan GPU.
- Sisa: titik sudut pertama ruangan masih perlu mouse (belum ada jalur keyboard); Enter di tombol "Edit peta" membuat fokus jatuh ke body; tooltip Astryx kadang masih tampil setelah fokus pindah dengan Tab; input native sengaja tersisa di BulkField (commit saat blur), form webmcp, datalist "Fungsi", slider denah; dok di 768 px dua baris.

## Gate
`d819bc3`: typecheck bersih, lint 0 error / 37 warning (baseline 38), 176 file / 1240 tes lulus (baseline 168 / 1190).

## Deploy alpha 2026-12-10 06:03 WIB
- Image baru `campus-netmap:alpha-ux-d819bc3`, container `campus-netmap-alpha` (`-p 5175:5173 -v /opt/campus-netmap-formwork-data:/data -e NETMAP_DATA=/data --restart unless-stopped`).
- Data sama persis sebelum/sesudah: devices 213, links 215, rooms 529, buildings 27, doors 280, hash isi `82b1915ffd0630cc` (backup = live sebelum = live sesudah).
- Rollback:
  ```
  docker stop campus-netmap-alpha && docker rm campus-netmap-alpha
  docker run -d --name campus-netmap-alpha --restart unless-stopped -p 5175:5173 -e NETMAP_DATA=/data -v /opt/campus-netmap-formwork-data:/data campus-netmap:alpha-prev-20261210-0603
  ```
  DB backup: `/opt/campus-netmap-formwork-data/backup/pre-ux-20261210-0603.db` (hanya perlu bila data rusak; UI ini tidak mengubah skema/data).
  Kode: `git -C /opt/campus-netmap reset --hard 8857c73` di branch alpha (hanya bila diminta).

## Menunggu keputusan pemilik
1. Coba di alpha; push ke origin/alpha?
2. Promosi ke beta/prod (belum, hanya atas perintah).
3. Bersihkan worktree/branch worker `ux-w1`…`ux-w12` + `/opt/campus-netmap-ux` + 3 worktree t3 kosong (`t3/implement-layers-panel`, `t3/editor-edit-mode-layout`, `t3/editor-properties-panel-1`)?

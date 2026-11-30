# Plan — agy-bahar-sonnet — MAP EDITOR FUNCTIONAL UX

Read-only review. Paths relative to `src/`. Lens: alur editor (gambar, pilih, geser, putar, multi-select, undo/redo, simpan, kolaborasi, pintasan, CheckTab). Copy tetap Indonesia.

## A. Temuan (file:line)

### Alur & struktur panel
1. **Panel 4 tab + inspector + "Data & riwayat" = tiga mode tumpang tindih.** `components/EditorPanel.tsx:20,46-66,70-111`: tab aktif hanya jika `!showInspector && !showData`; klik tab menyetel `dismissedSelKey` supaya inspector menyingkir. Hasil: pilih objek → panel loncat ke inspector, tombol "← Tab" harus ditekan untuk kembali. Pemakai kehilangan konteks tab (Struktur/Alat). Ada juga kartu "Terpilih … Properti →" (`:94-101`) yang berfungsi sebagai jalan kembali — dua UI untuk satu state.
2. **Alat gambar terpecah di dua tempat.** Toolbar atas peta berisi alat (`components/Toolbar.tsx:110-146`), tab "Alat" di panel berisi *hint* alat aktif + opsi (lebar pintu, jenis kabel) + form tambah perangkat + toggle tampilan + salin/tempel (`components/editor/ToolsTab.tsx:35-136`). Teks `ToolsTab.tsx:115` harus menjelaskan "alat ada di toolbar di atas peta" → tanda desain terbelah. Opsi alat (lebar pintu, jenis kabel, bentuk tangga, ramp, lantai tujuan) jauh dari alatnya.
3. **Label tab "Cari" (`EditorPanel.tsx:48`, id `daftar`) = daftar objek lantai + pencarian global + kabel + pintu.** `ListTab.tsx:8-85`: satu tab isi 5 daftar panjang tanpa pengelompokan/virtualisasi; pencarian `slice(0,50)` diam-diam memotong hasil (`ListTab.tsx:11-12`) tanpa indikator "50+".
4. **Badge "Periksa" menghitung semua issue, warna merah jika ada satu `err`** (`EditorPanel.tsx:49,61`) tapi tab lain tidak punya indikator; issue hanya dihitung ulang 400 ms setelah data diam (`editor/ctx.ts:49`) → angka basi saat menyeret; tidak ada loading state.
5. **Konteks lokasi (gedung/lantai/mode) tidak terlihat jelas di panel.** Mode `rooms|building` hanya muncul lewat hint HUD (`Hud.tsx:30`) dan grup toolbar berganti judul (`Toolbar.tsx:115`); tab disembunyikan total saat `mode==='building'` (`EditorPanel.tsx:46`) tanpa tombol keluar yang jelas selain memilih alat lain / `setMode`.

### Gambar, pilih, geser, putar
6. **Pintasan kontekstual dan tersembunyi.** `components/editorShortcuts.ts:25-37`: V/B/P/M/D/O/T/K/X/F/L/1-4 — `B` dan `P` berubah arti di mode gedung (`:26-27`), `T` ditekan lagi = ganti bentuk tangga (`:31`) tanpa umpan balik visual selain HUD. Angka 1-4 = alat perangkat (`:24,37`) bentrok dengan pengetikan ukuran saat menggambar hanya karena cek `draft.length` (`:16`) — saat `tool==='device'` (tanpa draft) mengetik angka mengganti jenis perangkat, tidak jelas.
7. **Backspace/Delete menghapus langsung tanpa konfirmasi** untuk multi-seleksi (`editorShortcuts.ts:53`, `editorStore.ts:~545-553`). Hanya satu notice di HUD, hilang saat gerakan berikutnya; undo ada tapi pengguna tidak diberi toast "Urungkan".
8. **Rotate/flip tanpa preview dan tanpa pusat jelas.** `R` = 90° (`editorShortcuts.ts:41`), `,`/`.` = ±15° (`:42`); `RotateFlip` ada di inspector multi-seleksi (`SelectionInspector.tsx:~32`) dan BuildingSection, tak ada handle putar di kanvas. Tidak ada input sudut bebas / cek pusat pivot.
9. **Notice satu slot, bersama untuk semua pesan.** `editorStore.ts:16,275,552,566,600-602`; ditampilkan dua kali: di header panel merah (`EditorPanel.tsx:45`) dan di HUD (`Hud.tsx:42`). Tidak ada kategori (info/peringatan/galat), tidak ada auto-dismiss, hilang saat `setTool` (`editorStore.ts:413`) — pesan galat bisa terhapus sebelum dibaca. Konflik dengan `toast` yang dipakai di ToolsTab (`ToolsTab.tsx:54,62,66`) → dua sistem umpan balik.
10. **Marquee = Shift+seret saja, menonaktifkan pan lewat tombol Shift global** (`components/Marquee.tsx:20-23,25`). Pengguna touch/trackpad tanpa Shift tidak bisa pilih-area; tidak ada alat "Pilih kotak" eksplisit. `Shift` juga = ortho saat menggambar dan tambah-pilihan (`Toolbar.tsx:32`) → satu tombol, tiga arti. `blur` window mengaktifkan lagi pan (`:47`) tapi `keyup` yang hilang saat fokus ke input bisa meninggalkan pan mati.
11. **Hint HUD sangat panjang dan satu baris** (`Hud.tsx:9-31`): mis. hint poly > 150 karakter; `flex-[1_1_320px]` + wrap membuat bar naik tinggi menutupi peta; `pointer-events-none` di bar (`Hud.tsx:38`) jadi isi tidak bisa diseleksi/disalin. Status snap/ortho tampil teks mentah "snap off · ortho off" (`:43`) alih-alih toggle klik.
12. **Tooltip toolbar hanya muncul hover/focus-visible** (`Toolbar.tsx:16`), tidak tampil di touch; ikon tanpa teks untuk 20+ alat → discoverability rendah. Lembar bantuan modal dialog `Toolbar.tsx:155-158` bagus tapi 40+ baris pintasan satu daftar rata (`:28-34`), tidak dapat dicari, tidak dikelompokkan per tugas.

### Undo/redo, simpan, kolaborasi
13. **"Selesai" vs "Batal edit" berdampingan dan ambigu.** `EditorPanel.tsx:39-42`: "Batal edit" (merah, `danger`) = `undoAll()` setelah konfirmasi, hanya aktif jika `past`; tapi karena perubahan **sudah disiarkan ke semua kolaborator & server secara langsung** (`EditorPanel.tsx:28` title), "Batal edit" juga mengirim perubahan balik, bukan "buang draft". Label menyiratkan transaksi (commit/rollback) padahal model-nya live-sync. Tidak ada tombol simpan eksplisit; indikator "Tersimpan" hijau (`:30`) muncul bahkan bila server belum konfirmasi tulis (hanya `online` WebSocket, bukan `synced`).
14. **Status sync menyamarkan tiga state.** `components/editor/ctx.ts:21`, `collab.ts:38-40`: `useSync.synced` ada tapi UI hanya memakai `status`. Offline = merah "Offline" tanpa jumlah perubahan tertunda, tanpa tombol coba lagi. `beforeunload` hanya menahan jika `status!=='online' && canUndo` (`ctx.ts:55`) — `canUndo` bukan "ada perubahan belum terkirim" (undo stack tetap terisi setelah online).
15. **Undo hanya perubahan sendiri tapi tanpa kejelasan saat konflik.** `collab.ts:27`: `trackedOrigins: LOCAL`, `captureTimeout: 500`. Edit objek yang sudah diubah/dihapus kolaborator → undo bisa no-op diam-diam / mengembalikan objek yang orang lain hapus. Tidak ada UI konflik, toast "diubah oleh X", atau penanda objek yang sedang disunting orang lain (hanya `sel` presence dikirim, `ctx.ts:61`, tidak dipakai menandai di peta/inspector).
16. **Deskripsi undo tidak tersedia.** Toolbar `Toolbar.tsx:144-145` hanya "Urungkan"/"Ulangi" tanpa nama aksi ("Urungkan: pindah 3 ruangan"). `captureTimeout 500ms` menggabungkan aksi berbeda secara tak terduga (geser lalu putar < 0,5 dtk = satu undo).
17. **Chip kolaborator memakai warna acak pengguna + emoji 👁** (`EditorPanel.tsx:44`): `p.user.color` sebagai background dengan `textOn()`; kontras tidak terjamin untuk palet baru; emoji melanggar ban-list; tidak ada indikator "sedang mengedit lantai lain" (`Collaborators.tsx:13` hanya tampilkan yang di gedung+lantai sama; peer di lantai lain tak terlihat di mana).
18. **Kursor kolaborator `Marker` tanpa fade/idle** (`Collaborators.tsx:13-19`): peer yang diam tetap tampil selamanya; tak ada stempel waktu; stroke putih tetap `#fff` hardcode (`:16`).

### Validasi (CheckTab)
19. **CheckTab daftar datar tanpa filter, tanpa "abaikan", tanpa "perbaiki otomatis".** `editor/CheckTab.tsx:9-33`: hanya err/warn dua grup; emoji 👍 (`:10`) melanggar ban-list; klik = `goTo` (lompat gedung+lantai+pilih) tanpa menandai item yang sudah dilihat; issue yang tak bisa diperbaiki (mis. "Ruangan tanpa nama") tidak punya aksi cepat (fokus ke kolom nama). Tidak ada ringkasan per gedung. Issue muncul setelah debounce 400 ms (`ctx.ts:49`) tanpa skeleton.
20. **Warna status hardcode Tailwind** (`red-600/amber-600/emerald`) di CheckTab `:23`, EditorPanel `:28-29,61`; perbedaan err vs warn hanya ikon + warna (ikon CircleAlert vs TriangleAlert berbeda bentuk → bagus, pertahankan), tapi badge tab hanya warna `bg-red-500/bg-amber-500` (`EditorPanel.tsx:61`) → gagal untuk buta warna.

### Panel pendukung
21. **PlanPanel (denah latar) bercampur di `BuildingSection`/struktur** dan memakai `Num` duplikat dari `NumField` di `inspectors` (`PlanPanel.tsx:9-15` komentar "seperti NumField di EditorPanel") → duplikasi. Mode "Geser denah" memblokir pemilihan objek lain (`PlanPanel.tsx:61`) tanpa indikator di toolbar/HUD. Kalibrasi skala = dua input manual (`:66-72`) padahal alat penggaris sudah ada → tidak terhubung (ukur dengan M lalu "pakai hasil ukur").
22. **Ruler mode fokus hardcode hex** (`Ruler.tsx:42-48,56,62`: `#1c1e22 #f1f3f5 #adb5bd #e8590c …`) — tidak ikut token baru; jarum bidik oranye `#e8590c` bisa tabrakan dengan warna status warn.
23. **HistoryPanel**: `<details>` dibuka-tutup menentukan fetch (`HistoryPanel.tsx:23,26`), "Simpan versi" tanpa konfirmasi/estimasi ukuran, hanya admin bisa restore (`:48`) tanpa penjelasan kenapa non-admin tidak punya tombol; versi dibatasi `slice(0,30)` diam-diam (`:44`); tanda ★ untuk manual (`:46`) bukan teks/aksesibel. Terkubur di "Data & riwayat" (`EditorPanel.tsx:117-118`).
24. **Inspector multi-seleksi** (`SelectionInspector.tsx:20-48`): tombol rata/sebar memakai karakter unicode `⇤ ↔ ⇥ ⤒ ↕ ⤓ ⇹ ⥮` sebagai ikon (`:13`) → pseudo-emoji, rendering beda tiap font, tak terbaca screen reader (hanya `title`). "⊕ Gabungkan" idem. Hapus "Hapus semua terpilih" (`:44`) tanpa konfirmasi untuk >N item.
25. **A11y**: tab `role="tablist"` tanpa `aria-controls`/panel `role="tabpanel"` dan tanpa navigasi panah (`EditorPanel.tsx:47-62`); `aside` tanpa label; ikon unicode; grup sync `title` saja untuk keterangan status (`:28`); kontras `text-slate-400` kecil `text-xs` di banyak daftar (`ListTab.tsx:17,21,33…`) di bawah 4.5:1 pada putih (slate-400 ≈ 2.6:1).
26. **Warna hardcode luas**: seluruh editor Tailwind slate/emerald/red/amber dan `bg-white` (tidak ada dukungan `.dark` di `EditorPanel.tsx:23` — `bg-white text-slate-800` tetap). Ruler baca `useTheme` (benar) tapi panel tidak.

## B. Usulan layout editor baru

```
┌ Topbar editor (48px) ───────────────────────────────────────────────────────────┐
│ ← Selesai   Gedung ▾ · Lantai ▾ · [Ruangan|Gedung]   ●Tersimpan 12:04  Undo Redo │
│                                           Kolaborator (avatar-stack)   ⌘K  ?     │
├ Rel alat kiri (44px) ┬ Kanvas peta ───────────────────────────┬ Panel kanan 320 ─┤
│ V  Pilih             │                                        │ [Properti]       │
│ B  Kotak             │      HUD kecil kiri-bawah (1 baris):   │ [Lantai]         │
│ P  Poligon           │      alat · snap · ortho · koordinat   │ [Periksa 3]      │
│ D  Pintu · T Tangga  │                                        │ Isi konteks      │
│ K  Kabel · 1-4 Perang│      Chip petunjuk langkah (atas-tengah│ mengikuti        │
│ M  Ukur              │      kanvas, hilang saat idle)         │ pilihan          │
└──────────────────────┴────────────────────────────────────────┴──────────────────┘
```

Prinsip: **satu tempat per hal.** Alat = rel kiri vertikal; opsi alat aktif = strip tipis tepat di bawah topbar (muncul hanya untuk alat tsb: lebar pintu, jenis kabel, bentuk tangga, ramp, lantai tujuan). Panel kanan hanya tiga tab: **Properti** (inspector; saat tak ada pilihan tampil ringkasan lantai + daftar objek), **Lantai** (struktur gedung/lantai + denah latar + tambah perangkat), **Periksa**. "Cari" dipindah ke palet perintah `Ctrl+K`. "Data & riwayat" → dialog "Versi & riwayat" dari topbar.

## C. Model interaksi

- **Pilih**: klik = ganti pilihan; Shift/Ctrl+klik = toggle; seret di kosong = kotak pilih (tanpa Shift; pan = Spasi+seret / tombol tengah / dua jari); Shift+seret tetap berfungsi. Hilangkan overload Shift: ortho = **F8 atau tombol HUD**, bukan Shift.
- **Properti**: panel kanan otomatis ke Properti saat ada pilihan, kembali ke tab terakhir saat Esc. Hapus tombol "← Tab" dan kartu "Properti →".
- **Putar**: handle putar di atas kotak pilihan (snap 15°, Shift 1°); input sudut di Properti; `R` tetap.
- **Hapus**: langsung + toast dengan tombol "Urungkan" (5 dtk); konfirmasi hanya jika >10 objek atau menyentuh tangga multi-lantai.
- **Umpan balik**: satu `toast`-style notice berkategori (info/peringatan/galat), auto-dismiss 4 dtk, tidak terhapus oleh `setTool`; hilangkan duplikat di header panel.
- **Simpan**: ganti "Selesai/Batal edit" dengan satu tombol "Selesai" + menu "⋯ → Urungkan semua perubahanku" (konfirmasi tetap). Indikator sync 3 state: `Tersimpan` (online+synced) · `Menyimpan…` (online, belum synced / ada update pending) · `Offline · N perubahan tertunda` (+ tombol "Sambung ulang").
- **Kolaborasi**: avatar-stack (inisial, warna dari token palet, bukan acak bebas; ring = sedang mengikuti); peer di lantai lain ditampilkan sebagai "di Lantai 2" + klik = lompat; objek yang dipilih peer diberi outline berwarna peer di peta + lencana "dipilih Sari" di Properti (data `sel` sudah ada, `ctx.ts:61`). Saat objek dihapus/diubah peer waktu kamu memilihnya: banner kecil "Objek diubah Sari — muat ulang nilai". Kursor peer idle >30 dtk → pudar.
- **Undo**: tooltip bernama aksi; ganti `captureTimeout` per jenis aksi (geser=sekali per seret); tombol riwayat undo (daftar 10 terakhir).
- **Pintasan**: lembar bantuan dikelompokkan (Alat · Pilihan · Tampilan · Gambar), bisa dicari, plus palet `Ctrl+K` (cari objek + jalankan perintah). Tooltip rel alat selalu menampilkan huruf pintasan di label kecil di bawah ikon pada lebar ≥1280.
- **Periksa**: filter (Semua/Galat/Saran), per-gedung, tombol aksi cepat per jenis (fokus nama, buka tangga, pisahkan tumpang tindih), "Abaikan" tersimpan per sesi, skeleton saat menghitung, hitung ulang real-time ringan (worker) atau tombol "Periksa ulang".
- **Denah latar**: indikator "Mode geser denah aktif" di topbar + Esc keluar; kalibrasi: "Ukur dengan penggaris → pakai jarak" mengisi `Terukur` otomatis.

## D. Rencana perubahan konkret (ranking)

### P0
1. **Satukan umpan balik** (`editorStore.ts` `notice` → `{level,text,id}`; render di satu komponen; hapus dari `EditorPanel.tsx:45`; adopsi `toast` untuk aksi hasil). Alasan: pesan hilang/duplikat.
2. **Ganti IA panel**: 3 tab (Properti/Lantai/Periksa), auto-switch ke Properti, hapus `showInspector/dismissedSelKey` state machine (`ctx.ts:33`, `EditorPanel.tsx:20,58,82,97`). Alasan: satu state bukan tiga.
3. **Pindah alat ke rel kiri + strip opsi alat**; hapus tab "Alat" (`ToolsTab.tsx`); form tambah perangkat → tab Lantai atau dialog (`ToolsTab.tsx:35-105`).
4. **Sync status 3 state + perubahan tertunda**, perbaiki `beforeunload` (`ctx.ts:55`) memakai pending-updates sebenarnya dari provider, bukan `canUndo`. Ganti "Batal edit" jadi menu sekunder (`EditorPanel.tsx:39-42`).
5. **Gelapkan editor**: ganti semua `bg-white/text-slate-*/red/amber/emerald` dan hardcode Ruler dengan token palet baru (`EditorPanel.tsx:23-122`, `Toolbar.tsx:12-14`, `CheckTab.tsx`, `Ruler.tsx:42-62`, `Hud.tsx:38`). Hapus emoji (👁 `EditorPanel.tsx:44`, 👍 `CheckTab.tsx:10`, 🔒 `ListTab.tsx:73` `SelectionInspector.tsx`, unicode panah `SelectionInspector.tsx:13` → ikon lucide: `AlignStartVertical`, `AlignCenterVertical`, … `Merge`).

### P1
6. Marquee tanpa Shift + pan Spasi/tombol tengah; lepas overload Shift (`Marquee.tsx`, `editorShortcuts.ts`, `Toolbar.tsx:32`).
7. Hapus dengan toast Urungkan + ambang konfirmasi (`editorStore.ts` `deleteSelected`, `editorShortcuts.ts:53`).
8. CheckTab: filter, aksi cepat, skeleton, ikon jelas (`CheckTab.tsx`, `ctx.ts:49`). Badge tab: ikon + angka, bukan hanya warna (`EditorPanel.tsx:61`).
9. Kolaborasi: avatar-stack, peer di lantai lain, outline seleksi peer, banner konflik, idle fade (`EditorPanel.tsx:44`, `Collaborators.tsx`, `collab.ts`).
10. Undo bernama + tooltip + riwayat 10 aksi (`Toolbar.tsx:144-145`, `collab.ts:27,32`).
11. HUD: pecah jadi chip petunjuk (atas-tengah) + status bar mini (kiri-bawah) dengan toggle snap/ortho yang bisa diklik; hapus `pointer-events-none` pada toggle (`Hud.tsx:38-46`).

### P2
12. Palet perintah Ctrl+K menggantikan tab "Cari"; hasil dipaginasi dengan indikator "50+" (`ListTab.tsx:11-12`).
13. Handle putar di kanvas + input sudut bebas (`editorStore.ts:569`, `SelectionInspector.tsx`).
14. PlanPanel: ganti `Num` duplikat dengan `NumField`, kalibrasi dari penggaris, indikator mode geser (`PlanPanel.tsx:9-15,61-72`).
15. HistoryPanel jadi dialog; penjelasan izin admin; label teks untuk versi manual; hilangkan `slice(0,30)` diam-diam (`HistoryPanel.tsx:44-48`).
16. A11y tab: `aria-controls`, `tabpanel`, panah kiri/kanan; `aside aria-label="Editor peta"`; kontras teks sekunder ≥4.5:1 (`EditorPanel.tsx:47-62`, `ListTab.tsx`).
17. Lembar bantuan dikelompokkan + bisa dicari (`Toolbar.tsx:28-34,155-158`).

## E. Catatan palet untuk editor (terkait lensa lain)
- Editor harus memakai token semantik: `surface`, `surface-2`, `fg`, `muted`, `border`, `accent` (pilihan/aktif), `success/warning/error` + tinted. Aksen pilihan di peta (outline + handle) ≠ warna status perangkat.
- Warna kursor/avatar kolaborator: 8 warna tetap dari palet chart (kontras ≥3:1 pada kanvas terang dan gelap), nama di pill dengan teks `textOn()` diuji AA; tambah pola/inisial agar tidak hanya warna.
- Status galat vs saran jangan hanya merah vs kuning: pakai bentuk ikon berbeda (sudah ada CircleAlert/TriangleAlert — pertahankan) + label teks.
- Ruler/kanvas fokus: `bg` kanvas = `surface-2`, tick = `muted`, garis bidik = `accent` (bukan oranye `#e8590c`).

## F. Top 10 aksi (urut)
1. Satukan sistem notice/toast; hapus duplikat header panel + HUD.
2. Rombak IA panel jadi 3 tab (Properti/Lantai/Periksa) dengan auto-switch; hapus state `showInspector/dismissedSelKey`.
3. Rel alat kiri + strip opsi alat; hapus tab "Alat" dan hint panjang.
4. Sync status 3 state + pending count; perbaiki `beforeunload`; pindahkan "Batal edit" ke menu sekunder.
5. Token warna editor (light+dark), hilangkan hardcode slate/hex di EditorPanel/Toolbar/Hud/Ruler/Collaborators/CheckTab.
6. Ganti semua emoji & karakter unicode ikon dengan lucide + label aksesibel.
7. Marquee tanpa Shift, pan Spasi; lepas overload Shift.
8. Hapus + toast Urungkan; undo bernama + riwayat.
9. CheckTab: filter, aksi cepat, ikon + teks, tidak hanya warna.
10. Kolaborasi: avatar-stack, outline seleksi peer, banner konflik, peer di lantai lain.

## G. Pertanyaan untuk owner
1. Apakah peta harus tetap live-sync tanpa tombol simpan (model Google Docs), atau mau mode "draf → Terbitkan" untuk perubahan besar? (Menentukan nasib "Batal edit".)
2. Perangkat utama editor: desktop saja, atau tablet/ponsel juga? (Menentukan rel alat, tooltip, marquee tanpa Shift.)
3. Berapa banyak editor serentak yang realistis? (Menentukan investasi UI konflik & outline seleksi peer.)
4. Boleh menambah palet perintah Ctrl+K (dependensi kecil atau buatan sendiri)?
5. Non-admin boleh memulihkan versi? Saat ini hanya admin (`HistoryPanel.tsx:48`).
6. Mode "Gedung" (`mode==='building'`): tetap sebagai mode terpisah atau jadi tab pada panel Lantai?

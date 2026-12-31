# Mode edit peta — mobile (kontrak swarm, 2026-12-11)

Tujuan: mode edit peta di ponsel nyaman dipakai dengan jari, navigasi di bawah layar. Desktop (>700px dengan mouse) TIDAK berubah sedikit pun.

## Predikat mobile edit
`(max-width: 700px), (pointer: coarse) and (max-height: 500px)` (ponsel tegak + ponsel miring). Dihitung di `DigitalTwin.tsx`, diteruskan sebagai prop `mobile` ke komponen. Komponen JANGAN pakai kelas `max-[700px]:` untuk perilaku editor mobile baru — pakai prop `mobile` (kelas lama `max-[700px]:` boleh tetap ada).

## Tata letak (pemilik: orkestrator)
```
┌ TopRight mobile (gedung·lantai, status simpan, Urungkan, Ulangi, Selesai, ⋮) ┐
│ peta                                    FloorSwitcher (kanan)               │
│                                                                              │
│ [SelectionBar]  ← bila ada pilihan & tab = null                              │
│ [Hud mobile]    ← petunjuk + tombol langkah (Selesai/Batal/Hapus titik)       │
│ [Toolbar mobile]← strip alat 1 baris gulir + baris opsi                       │
├──────────────────────────────────────────────────────────────────────────────┤
│ lembar (sheet) — hanya bila tab ≠ null: Lapisan | Properti | Lainnya          │
├──────────────────────────────────────────────────────────────────────────────┤
│ Navbar bawah: Alat · Lapisan · Properti · Lainnya   (+ safe-area-inset-bottom) │
└──────────────────────────────────────────────────────────────────────────────┘
```
- Store `useMobileEdit` (src/components/editor/mobileTab.ts): `tab: null | 'lapisan' | 'properti' | 'lainnya'`. `null` = tab "Alat" (peta penuh + strip alat).
- Pilih alat gambar → tab = null (lembar tutup, peta lega).
- Lainnya: Data & riwayat, Bantuan, sakelar bantu gambar (Snap/Grid/Ortho/Magnet), Mode fokus.
- Tanpa modal/overlay baru. Komponen dalam Shell SPA.

## Slice dan file eksklusif
- Orkestrator: `src/pages/DigitalTwin.tsx`, `src/components/EditorPanel.tsx`, `src/components/editor/MobileNav.tsx` (baru), `src/components/editor/MobileMore.tsx` (baru), `src/components/editor/mobileTab.ts` (baru), `src/components/FloorSwitcher.tsx`, `index.html`, `src/index.css`, `src/themes/netmap/netmap.css`.
- A (dok alat): `src/components/Toolbar.tsx`, `src/components/editor/kit/Dock.tsx`, `src/components/editor/kit/ToolButton.tsx`, `src/components/editor/kit/OptionSegment.tsx`.
- B (sentuh di kanvas): `src/components/Hud.tsx`, `src/components/EditorLayer.tsx`, `src/components/editor/ContextMenu.tsx`, `src/components/MapView.tsx` (hanya handler edit), `src/editorMenu.ts`, `src/editorStore.ts`, file baru `src/components/editor/SelectionBar.tsx`.
- C (isi lembar): `src/components/editor/kit/*` kecuali Dock/ToolButton/OptionSegment, `src/components/editor/lapisan/*`, `src/components/editor/props/*`, `src/components/editor/Lapisan.tsx`, `src/components/editor/Properti.tsx`, `src/components/editor/DataPanel.tsx`, bagian lain di `src/components/editor/*Section.tsx`, `AutoNumber.tsx`, `BulkDevice.tsx`, `CheckTab.tsx`, `FloorShape.tsx`, `SideLengths.tsx`, `shared.tsx`.
- D (kepala & bantuan): `src/components/editor/TopBar.tsx`, `src/components/editor/HelpPanel.tsx`.

## Antarmuka yang dijanjikan
- A: `Toolbar({ side?, mobile?: boolean })`. `mobile` = strip satu baris gulir horizontal, tombol ≥44px, tanpa label pintasan keyboard, baris opsi alat di atas/bawah strip penuh lebar.
- B: `Hud({ mobile?: boolean })`. `mobile` = tanpa sakelar Snap/Grid/Ortho/Magnet/? (pindah ke Lainnya), petunjuk berbahasa sentuh ("Ketuk", bukan "Klik"/"Esc"), tombol langkah gambar.
- B: `export default function SelectionBar(): JSX | null` — null bila tidak ada pilihan.
- D: `TopRight({ ctx, mobile })` mobile = Urungkan + Ulangi, Selesai, menu ⋮, target ≥44px.

## Aturan umum
- `graphify query "<pertanyaan>"` sebelum grep/baca file sumber untuk pertanyaan kode.
- Ikon hanya lewat `src/icons.ts` (Lucide). Komponen `@astryxdesign/core` yang sudah dipakai. Tanpa dependensi baru.
- Teks UI bahasa Indonesia. Target sentuh ≥44px (`pointer-coarse:` atau prop mobile). Input font ≥16px di pointer coarse (cegah zoom iOS).
- Jangan sentuh file di luar slice. Jangan commit. Jangan build di `/opt/campus-netmap` ke `dist/`.
- Typecheck: `docker run --rm -v /opt/campus-netmap:/w -w /w node:22-alpine npx tsc -b --incremental false --noEmit` atau `npm run typecheck` di container (lihat package.json).

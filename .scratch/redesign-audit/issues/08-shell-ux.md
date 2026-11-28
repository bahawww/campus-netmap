# Shell UX: dialogs, error states, a11y

Status: resolved

- App.tsx:179 load() failure = skeleton forever; ErrorState component imported nowhere. No offline/auth-expiry state.
- Native confirm()/alert(): PlanPanel.tsx:75, HistoryPanel.tsx:39, EditorPanel.tsx:218,229,259,320. Build one dialog-based ConfirmDialog.
- HistoryPanel.tsx:29 api.save() no catch; shows 'Belum ada versi' while loading.
- App.tsx:310 sidebar resize grip pointer-only; Toolbar.tsx:11 focus:outline-none; Toolbar tips hover-only; help dialog no focus trap.
- App.tsx:242 flex-col-reverse on mobile: tab order differs from visual.
- 9-10px text in SidebarRail.tsx:52, App.tsx:268; Collaborators white text on #f08c00 ~2.6:1; topology utp color 2.28:1.
- Mixed breakpoints 640/700/701/900.

## Comments

- Semua item terverifikasi benar (tidak ada yang palsu). Diperbaiki:
  - load(): `error` di dataStore + batas waktu 20 dtk untuk sinkron pertama; App menampilkan ErrorState + "Coba lagi". 401 dari /api/* (status, history, nms, librenms, versions, me, berkas seed) -> `authed()` di live.ts mengarahkan ke /login (tidak ada titik fetch pusat; helper dipakai di tiap titik).
  - ConnectionStatus (role=status, berlabel) menggantikan titik amber tanpa label di SidebarRail: offline / menyambung / status live terputus / basi.
  - ConfirmDialog (<dialog> + showModal, `await confirmDialog({...})`, `<ConfirmHost/>` di App) menggantikan 8 confirm(); alert() impor -> toast.error.
  - HistoryPanel: catch di save/restore -> toast.error; Skeleton saat daftar versi dimuat.
  - a11y: grip sidebar role=separator + panah kiri/kanan; Toolbar focus-visible ring (tbSel & tombol), tip muncul saat focus-visible; dialog bantuan memakai <dialog>; urutan DOM ponsel = urutan visual (useMobile, peta lalu sheet); tombol ubah tinggi sheet terlihat saat fokus.
  - Teks < 11px dinaikkan ke 11px (SidebarRail, App, DevicePanel, DeviceDetail, Insights, EditorPanel tab, Topology label 10.5).
  - `textOn()` di ui.ts (hitam/putih menurut luminans) dipakai Collaborators, avatar rail, tombol peer; tes di tests/textOn.test.ts.
- Dilewati: breakpoint 640/700/701/900 (bagian 09); warna utp topologi 2.28:1 (tidak ada di daftar tugas); badge 9px Topology (node React Flow berukuran tetap, bisa pecah) dan kbd 10px dekoratif (DevicePanel, Toolbar tip, Ruler) dibiarkan.

# Perf and structure

Status: resolved

- Whole-store subscriptions: App.tsx:103-110, Collaborators.tsx:8, EditorPanel.tsx:70, inspectors.tsx:41: every 10s poll re-renders tree.
- main.tsx:4 full fontsource packages (all subsets); import latin only.
- Unused tokens --space-*, --surface-* (index.css:66-78); hardcoded hexes (inspectors.tsx:136).
- Splits: EditorPanel 810, DevicePanel 701 (DeviceRow duplicated 3x), MapView 707, editorStore 615, dataStore 588, layout.ts 547.
- floorLabel duplicated in ~6 places with inconsistent fallbacks.
- webmcp.ts:4 isWebMCPSupported has no callers.

## Comments

- Selector sempit (`useShallow` / selector per-field) di App, Collaborators, EditorPanel (data + map store), inspectors, DevicePanel, Topology. `downCount` di App dibungkus useMemo.
- Font: paket @fontsource-variable tidak punya entri CSS latin-saja (hanya index.css/wght.css, semua subset berbasis unicode-range; browser hanya mengunduh subset yang dipakai). Dilewati, tidak ada angka sebelum/sesudah. dist/assets 3,757,770 B -> 3,756,823 B (hanya token CSS dibuang).
- Token `--space-*`, `--surface-*`, `--radius-sm/lg/full` dibuang (nol referensi di src + index.html). Hex status (#e03131 di inspectors/MapView/Topology) tidak punya token status identik (`--status-down-fg` = #b91c1c), jadi dibiarkan.
- `floorName(b, level)` / `floorLabel(buildings, p, onlyMulti)` di src/dataUtil.ts. Output berubah hanya pada cadangan saat lantai tidak ditemukan: `level` -> `level + 1` (DeviceDetail x2, DevicePanel x2, MapView, Insights, inspectors, EditorPanel). Dipakai juga di Topology, Monitoring, report.ts. Tidak diubah: stairs.ts, dataStairs.ts, EditorPanel/MapView yang tanpa trim, Insights `L${level+1}`.
- DevicePanel: `DeviceRow` satu komponen untuk 3 baris perangkat.
- EditorPanel dipecah ke src/components/editor/ (ctx.ts = hook state+turunan bersama, BuildingSection, DataPanel, SelectionInspector, StructureTab, ToolsTab, CheckTab, ListTab, shared, consts). EditorPanel.tsx jadi cangkang 124 baris, export default sama.
- webmcp.ts: `isWebMCPSupported` dihapus (WebMCP hanya atribut deklaratif, tidak ada registrasi untuk dijaga).
- Breakpoint kustom: max-[700px] (24x, + matchMedia di App useMobile + innerWidth > 700), min-[701px] (1), max-[640px]/min-[641px] (App/Toolbar), max-[900px] (8). 700 tidak sama dengan default Tailwind (sm 640, md 768), jadi tidak disatukan tanpa risiko visual; didokumentasikan saja.
- Dilewati (belum ada tes UI): dataStore.ts, editorStore.ts, MapView.tsx, topology/layout.ts.
- Verifikasi: typecheck, vitest 87/87, check-topology, lint (8 warning lama, tidak ada baru), build OK.

# Plan haiku — lens INVENTORY

Scope: `src/` only (node_modules, dist skipped). Read-only. No source edits.

Method: grep counts per file are exact. Line tables are complete for hex/rgb in CSS and map/chart files, and representative (not every line) for Tailwind palette classes in components. Re-run the grep patterns in §9 to get the full list before sizing work.

Note: design skills (hallmark, taste, anti-slop) not applied. Lens is inventory only; palette hex proposals belong to the design lens.

---

## 1. Totals

| Kind | Count | Where |
|---|---|---|
| Hex literals in `src/**/*.{ts,tsx,css}` | 298 | 16 files |
| rgb/rgba/hsl literals | ~17 | 6 files |
| Tailwind palette classes (color utilities) | ~560 | ~45 files |
| Palette families used | slate 334, primary 103, red 70, emerald 31, amber 26, orange 24, violet 20, blue 11, sky/others small | — |
| Arbitrary `text-[11px]`/`text-[13px]` etc. | 37 + 22 | — |
| Shadows | `shadow-xs` 22, `shadow` 15, `shadow-sm` 10, `shadow-md` 8, `shadow-lg` 11, `shadow-2xl` 2, `shadow-primary` 2 (no such token) | — |
| Radii | `rounded-full` 66, `rounded-lg` 40, `rounded-md` 18, `rounded-xl` 17, `rounded-ctl` 16, `rounded` 11, `rounded-chip` 9, `rounded-card` 7, `rounded-sm` 6, `rounded-2xl` 6, `rounded-xs` 1, `rounded-note` 1 | — |
| Font sizes | `text-xs` 99, `text-caption` 73, `text-body` 60, `text-sm` 19, `text-micro` 9, `text-value` 6, `text-3xl` 6, `text-xl` 5, `text-2xl` 5, `text-title` 4, `text-base` 3, others 3 | — |
| Gap/padding/margin values | `2` 181, `1.5` 129, `2.5` 120, `1` 103, `3` 97, `4` 58, `0.5` 55, `0` 40, `3.5` 12, `6` 11, `5` 8, `8` 3, `4.5` 3 | — |
| `backdrop-blur` | 5 files: ui.ts 2, DigitalTwin 1, Toast 1, Toolbar 1, Hud 1 | — |
| `dark:` variants | 6 in 4 files | low: most dark mode via `.dark` CSS vars |

Problem: two token systems live side by side. `--fw-*` (tokens.css) and `--color-dash-*` / `--status-*` (index.css) hold the same hex values twice, and Tailwind `primary-*` is a third source (oklch, index.css 42–52, 109–117).

---

## 2. Hex / rgb literals by file (count)

| File | Hex | rgb/hsl | Note |
|---|---|---|---|
| src/components/MapView.tsx | 104 | 1 | map paint, device colors, dark/light theme objects (126–127) |
| src/index.css | 69 | 4 | duplicate token set (13–26, 180–193), status vars (68–79, 199–210), popup overrides (226–233), maplibre (217–233) |
| src/formwork/tokens.css | 38 | 0 | canonical `--fw-*` token source (55–100) |
| src/components/Topology.tsx | 28 | 2 | xyflow node/edge/minimap colors |
| src/report.ts | 18 | 0 | PDF/XLSX export colors (lines 47, 74, 113–152) |
| src/components/Ruler.tsx | 12 | 0 | ruler palette, dark/light pairs (45–48) |
| src/collab.ts | 8 | 0 | collaborator color palette (43) |
| src/components/Insights.tsx | 5 | 0 | RSSI legend swatches (306) |
| src/components/editor/consts.ts | 4 | 0 | default room/floor colors (4) |
| src/ui.ts | 3 | 1 | textOn helper returns #000/#fff (8–9); `shadow-[..rgb]` (82) |
| src/basemap.ts | 3 | 8 | basemap recolor math (23–53) |
| src/components/EditorPanel.tsx | 2 | 1 | presence ring (29, 44) |
| src/plan.ts | 1 | 0 | export bg #fff (36) |
| src/components/inspectors.tsx | 1 | 0 | error border #e03131 (37) |
| src/components/editor/SelectionInspector.tsx | 1 | 0 | — |
| src/components/Collaborators.tsx | 1 | 0 | cursor stroke #fff (16) |

Totals: MapView+Topology+Ruler+report+basemap = ~167 of ~290 hex; most of it is map/diagram, not UI chrome. Those need a separate map palette track.

---

## 3. Table A — hardcoded colors → proposed new token

Proposed token names (new, to be finalized by design lens): `--c-bg`, `--c-surface`, `--c-surface-2`, `--c-fg`, `--c-muted`, `--c-subtle`, `--c-border`, `--c-border-strong`, `--c-accent`, `--c-success|warning|error` (+ `-tint`), `--c-chart-1..5`, `--c-dev-router|switch|ap|server`, `--c-map-*`, `--c-link-{utp,fiber,wireless}`.

### A1. Canonical duplicates (delete after migration)

| File:line | Value | Purpose | Map to |
|---|---|---|---|
| src/formwork/tokens.css:55–68 (light) | `#f9fafc #f3f4f7 #e8eaef #15171b #585b5f #6a6c70 #898c92 #d7d9dd #bcbfc5 #4766ca #00863f #ad7300 #c92f30 #008986` | fw light tokens | `--c-*` (keep values, rename) |
| src/formwork/tokens.css:82–100 (dark) | `#090a0d #111316 #1c1e22 #eff0f3 #a2a5aa #8a8c91 #66696e #282a2e #3d4045 #82a0f6 #5dc47e #ddab46 #f97772 #28c2be` | fw dark tokens | `--c-*` dark |
| src/index.css:13–26 | `--color-dash-*` light, same hex as fw + `#007a38 #945e00 #007d7a` (success/warn/chart2 differ by a few units) | duplicate set, drift | delete; pick one value per role |
| src/index.css:180–193 | `--color-dash-*` dark, same as tokens.css dark | duplicate | delete |
| src/index.css:55 | `--color-ink: #15171b` | = fg | `--c-fg` |
| src/index.css:97 (dark block) | `--color-white: #111316` | "white" that is dark | rename; this is an inversion hack |
| src/index.css:221–223 | `--color-white:#fff`, `--color-slate-100/300/400/500`, `--color-emerald-300`, `--color-red-300`, `--color-primary-500 #3b6cf6` | Tailwind override, `primary-500` is not the oklch 500 | delete, conflicting with index.css:47 |

### A2. Status colors (UP/DOWN/WARN/UNKNOWN)

| File:line | Value | Purpose | Map to |
|---|---|---|---|
| src/index.css:68–73 (light) | `#ecfdf5 #046c4e #a7f3d0`, `#fef2f2 #b91c1c #fecaca`, `rgb(220 38 38/.28)` | status up/down chip + ring | `--c-success-tint/-fg/-border`, `--c-error-*` |
| src/index.css:75–80 | `#fffbeb #92400e #fde68a`, `#f1f5f9 #475569 #cbd5e1` | warn, unknown | `--c-warning-*`, `--c-neutral-*` |
| src/index.css:199–210 (dark) | `#6ee7b7 #fca5a5 rgb(248 113 113/.35) #fcd34d #cbd5e1` | dark status | dark of above |
| src/ui.ts:72–73 | `text-emerald-700 dark:text-emerald-300`, `text-red-700 dark:text-red-300` | stUp/stDown | `text-success` / `text-error` |
| src/components/Topology.tsx:48 | `HEALTH_COLOR ok #15803d, degraded #d97706, split/down #dc2626, unknown #868e96` | node health | `--c-success`, `--c-warning`, `--c-error`, `--c-neutral` |
| src/components/MapView.tsx:126 (dark) | `fill up #1d4a35 warn #5a4716 down #5e2b2b other #243556`; `line up #56c785 warn #e0b03c down #f97772 other #7b9fe8` | map health fill/line | `--c-map-health-*` (dark) |
| src/components/MapView.tsx:127 (light) | `fill up #b7e8c9 warn #fcd98f down #f6bcbc other #cfe0fb`; `line up #3f9b66 warn #c98a14 down #c93b3b other #6f9ae6` | map health | `--c-map-health-*` (light) |
| src/components/MapView.tsx:683–692 | `#dc2626` circle, `#ef4444` stroke, `#dc2626` down stroke | device DOWN marker | `--c-error` (note: `#dc2626` ≠ `--fw-error #c92f30`) |
| src/components/MapView.tsx:270 | `#e03131` impact, `#fab005` highlight | root-cause highlight | `--c-error`, `--c-warning` |
| src/components/MapView.tsx:602–655 | `#e03131 #f08c00 #1c7ed6 #e8590c #868e96 #d9480f #7048e8 #1971c2 #ffec99 #f1f3f5 #ffd8a8 #a5d8ff` (~25 use sites) | link kinds, selection, draft, stairs, rooms | `--c-link-*`, `--c-map-select`, `--c-map-stair-*` |
| src/components/Insights.tsx:306 | `#2b8a3e #82c91e #fcc419 …` RSSI legend | RSSI scale | `--c-chart-*` sequential ramp (not status) |
| src/components/MapView.tsx:544–547 | `#e03131 #868e96 #fff` compass | compass | `--c-error`, `--c-subtle`, `--c-bg` |
| src/components/DevicePanel.tsx:188–194, 353–357, 371, 537, 585–609 | `bg-red-600 bg-red-50 bg-amber-500 bg-emerald-500 bg-red-500 border-red-200 text-red-600` | counts, badge, bars | `bg-error`, `bg-error-tint`, `bg-warning`, `bg-success` |
| src/components/DeviceDetail.tsx:215–217 | `border-red-200 bg-red-50 text-red-700 hover:bg-red-100` | error banner | `--c-error-tint` + `--c-error-border` |
| src/pages/DigitalTwin.tsx:356, 425 | `bg-red-600 text-white` DOWN count | badge | `--c-error` on-color |
| src/components/EditorPanel.tsx:29 | `bg-emerald-500 shadow-[0_0_0_3px_rgb(16_185_129/0.2)]`, `bg-red-500`, `bg-slate-400` | sync dot, has glow | `--c-success`, `--c-error`, `--c-subtle`; glow = ban list |
| src/components/Topology.tsx:75 | `bg-red-600 shadow-[0_0_0_3px_rgb(220_38_38/0.25)]`, `bg-emerald-600`, `bg-slate-400` | node status dot | same; drop glow |

### A3. Device type colors (4 different palettes for the same 4 types)

| File:line | router | switch | ap | server |
|---|---|---|---|---|
| src/ui.ts:68 `DEV_DOT` | `bg-orange-600` | `bg-blue-600` | `bg-emerald-600` | `bg-violet-600` |
| src/components/Topology.tsx:28 `ACCENT` | `#d9480f` | `#1971c2` | `#2f9e44` | `#7048e8` |
| src/components/MapView.tsx:66 `deviceColor` | `#d9480f` | `#1971c2` | `#2f9e44` | `#7048e8` |
| src/report.ts:74 `DEV_COLOR` | `#d9480f` | `#1971c2` | `#2f9e44` | `#7048e8` |

Action: one `DEVICE_TOKENS` map → `--c-dev-*`. Also `ap` green collides with success. Topology.tsx:486 and ui.ts:68 use different orange/blue shades.

### A4. Map basemap / editor / ruler

| File:line | Value | Purpose | Map to |
|---|---|---|---|
| src/components/MapView.tsx:37 | `#eef1f5` light, `dark ? #090a0d` | map bg | `--c-map-bg` |
| src/components/MapView.tsx:61 | `hsl(35,6%,79%)` | building outline | `--c-map-building-outline` |
| src/components/MapView.tsx:126–127 | `text #e6e9ef/#1c2330, halo #0b0d11/#fff, link, hot, door #c9a27a/#8d5524, roomText #dbe4f3/#0b4a8f, voidBase, gridMinor, gridMajor, casing, focusLine` | map theme object | `--c-map-*` (already a dark/light object: lift to tokens) |
| src/components/MapView.tsx:527 | `#ffffff` / `#f8f4f0` | focus bg | `--c-map-bg-focus` |
| src/basemap.ts:45 | `#151820 #3b4352 #2b313c` | road casing/motorway/road | `--c-map-road-*`; file recolors all basemap via math (lines 23–53), keep |
| src/components/editor/consts.ts:4 | `#adb5bd #ffec99 #a5d8ff #f1f3f5` | DEF fill per kind | `--c-map-kind-*` |
| src/components/Ruler.tsx:45–48, 54–62 | dark `#1c1e22 #3d4045 #8a8c91 #e2e8f0`; light `#f1f3f5 #adb5bd #495057 #343a40`; `#868e96`, `#e8590c` | ruler | `--c-ruler-*` or `--c-border`, `--c-muted`, `--c-accent` |
| src/components/MapView.tsx:600–659, 669, 695 | `#f1f3f5 #ffd8a8 #a5d8ff #212529 #d0bfff #d9480f #7048e8 #e8590c #12b886 #ae3ec9 #fd7e14 #fcc419 #82c91e #2b8a3e #e03131` | editor draft, guides, snap, coverage RSSI | `--c-editor-*` (draft/guide/snap), `--c-rssi-*` |
| src/components/Topology.tsx:337 | minimap `#d0bfff #243556 #3a4f7a #9db8ea #090a0d99 #e8f0ff99` | xyflow minimap | `--c-map-mini-*` |
| src/components/Topology.tsx:30, 33 | `KIND_COLOR utp #64748b fiber #d97706 wireless #1c7ed6`, `RING_COLOR #7048e8` | link kind, ring | `--c-link-*`, `--c-ring` |
| src/components/Topology.tsx:71, 123, 473, 487 | `#1a63f5 #e03131 #f59f00 #b197fc #1c7ed6 #e03131` | selection/highlight/filter pill | `--c-accent`, `--c-error`, `--c-warning`, `--c-chart-*` |
| src/collab.ts:43 | 8-color presence palette `#e8590c #1c7ed6 #2f9e44 #ae3ec9 #d6336c #0c8599 #f08c00 #5f3dc4` | collaborator cursors | `--c-peer-1..8` (keep; check contrast vs `textOn`) |

### A5. Chart / series colors

| File:line | Value | Map to |
|---|---|---|
| src/index.css:49–51 (tokens) | `--color-chart-1 = accent`, `--color-chart-2 = fw-chart-2`, `chart-neutral` | `--c-chart-1..5` (only 2 defined; need 5) |
| src/formwork/AreaChart.tsx, BarChart.tsx | not counted in grep (no hex) → read via `var(--color-chart-*)` | ok |
| src/components/Insights.tsx:306 | RSSI sequential ramp | `--c-rssi-*` |

### A6. Chrome / misc (non-status)

| File:line | Value | Purpose | Map to |
|---|---|---|---|
| src/index.css:83 | `body bg-slate-50 text-slate-800` | page | `bg-bg text-fg` |
| src/index.css:85 | `::selection` `--color-primary-200`, `slate-950` | selection | `--c-accent-tint`, `--c-fg` |
| src/index.css:215, 217–218 | `.dark body #090a0d`, `.dark .text-white`, `oklch(0.42 0.12 262)` selection | dark overrides | delete hacks; use tokens |
| src/index.css:226–233 | MapLibre popup `#111316 #eff0f3 #282a2e #a2a5aa` | map popup | `--c-surface`, `--c-fg`, `--c-border`, `--c-muted` |
| src/ui.ts:15–23 | `border-slate-300 bg-white text-slate-700 hover:bg-slate-50 border-primary-600 bg-primary-600 border-red-300 border-transparent text-slate-600` | `btn()` variants | token variants |
| src/ui.ts:27–28 | `bg-white/95 backdrop-blur text-slate-700 shadow-md shadow-lg` | `mapBtn`, `floating` | `--c-surface` + `--shadow-float` (glass ban) |
| src/ui.ts:30–34 | `border-slate-300 bg-white text-slate-800 placeholder:text-slate-400 focus:border-primary-500` | `FIELD` | input tokens |
| src/ui.ts:38 | `border-slate-200 bg-white text-slate-800` | `panel` | `--c-surface`, `--c-border` |
| src/ui.ts:41–47 | `text-slate-500 text-slate-600 text-slate-900 text-red-600 text-slate-400 bg-slate-50 text-[11px]` | text roles | `--c-muted`, `--c-fg`, `--c-error` |
| src/ui.ts:56 | `bg-primary-50 text-primary-900 ring-primary-200`, `hover:bg-slate-100` | `item(sel)` | accent-tint, surface-2 |
| src/ui.ts:61 | `text-[13px] text-slate-700 hover:text-slate-900 before:text-slate-400` | `summary` | token |
| src/ui.ts:65 | chip `border-slate-200 bg-white … has-checked:border-primary-200` | `chip` | token |
| src/ui.ts:76–78 | `bg-emerald-700 dark:bg-emerald-600`, `bg-red-600`, `bg-primary-600`, `bg-white text-slate-700` | `segBtn` | token |
| src/ui.ts:84–89 | `border-orange-600 bg-white`, `bg-orange-200`, `border-white bg-primary-600`, `bg-emerald-600`, `bg-orange-600/55`, `bg-orange-600/20` | map handles | `--c-handle-*` |
| src/formwork/styles.ts:5–15 | `bg-(--color-fg) text-(--color-bg)`, `border-(--color-border)` … TONE_* maps | formwork buttons + tones | already tokenized; keep as canonical |
| src/components/ui/Toast.tsx, ErrorState.tsx, ConnectionStatus.tsx, StatusBadge.tsx | use `var(--status-*)` | status | merge into A2 |
| src/components/Toolbar.tsx, Hud.tsx, DigitalTwin.tsx:139 | `backdrop-blur` | glass | remove (ban) |
| src/components/FloorSwitcher.tsx, ReplayBar.tsx, Leaderboard.tsx, HistoryPanel.tsx, PortGrid.tsx, editor/*.tsx | slate/primary palette classes (see §4) | — | token migration |
| src/components/DevicePanel.tsx:30 | `bg-amber-100 text-slate-900` search `mark` | highlight | `--c-warning-tint` |
| src/components/inspectors.tsx:37 | `style borderColor #e03131` | invalid field | `--c-error` (use class not inline) |

---

## 4. Table B — Tailwind palette class counts per file (sizes migration)

Top files by palette classes (grep count):

| File | Count | Main families |
|---|---|---|
| src/components/DevicePanel.tsx | 68 | slate, red, emerald, amber |
| src/ui.ts | 61 | slate, primary, red, emerald, orange, violet |
| src/components/Insights.tsx | 56 | slate, emerald, amber |
| src/components/Topology.tsx | 40 | slate, violet, red, emerald |
| src/components/DeviceDetail.tsx | 38 | slate, red |
| src/pages/DigitalTwin.tsx | 28 | slate, red, amber |
| src/components/EditorPanel.tsx | 23 | slate, red, emerald |
| src/components/Toolbar.tsx | 19 | slate, primary |
| src/components/PortGrid.tsx | 16 | slate, emerald |
| src/components/ReplayBar.tsx | 8 | slate |
| src/components/MapView.tsx | 8 | slate (+ hex §2) |
| src/components/HistoryPanel.tsx | 7 | slate, red |
| src/components/editor/ListTab.tsx | 7 | slate |
| src/components/editor/CheckTab.tsx | 7 | slate, red |
| src/components/ui/EmptyState.tsx | 6 | slate |
| src/components/Hud.tsx | 6 | slate |
| src/components/Ruler.tsx | 5 | (hex only) |
| src/components/editor/SelectionInspector.tsx | 5 | slate |
| src/components/ui/ConfirmDialog.tsx | 4 | slate, red |
| src/components/editor/ToolsTab.tsx | 4 | slate |
| src/components/Leaderboard.tsx | 3 | slate |
| src/components/editor/StructureTab.tsx | 3 | slate |
| src/components/editor/DataPanel.tsx | 3 | slate |
| src/components/ui/Toast.tsx | 2 | slate, red |
| src/components/ui/Skeleton.tsx | 2 | slate |
| src/components/FloorSwitcher.tsx | 2 | slate |
| src/components/inspectors.tsx | 1 | red |
| src/components/editor/shared.tsx | 1 | slate |
| src/components/editor/BuildingSection.tsx | 1 | slate |
| src/formwork/ui.tsx | ~5 `bg-` tone classes | tokens already |
| src/pages/Overview.tsx, MapPanel.tsx, Alarms.tsx, Anomalies.tsx, Devices.tsx, DeviceDetail.tsx, Laporan.tsx, Access.tsx, Kiosk.tsx, Monitoring.tsx | not all counted here — run §9 grep for full list | — |
| src/shell/Shell.tsx | not in palette grep top list; 6 `rounded-*` uses | — |

Use §9 grep for the authoritative per-file count before sizing tickets.

---

## 5. Table C — inconsistent spacing / radius / type / shadow

### C1. Radius (7 names for one job)

| Value | Used by | Issue |
|---|---|---|
| `rounded` (0.25rem) 11 | — | unnamed default |
| `rounded-xs` 1, `rounded-sm` 6 | DevicePanel.tsx:30 (`rounded-xs`) | off-scale |
| `rounded-md` 18, `rounded-lg` 40 | ui.ts:15 `BTN_BASE` uses `rounded-lg`; formwork uses `rounded-ctl` | two button radii in one file |
| `rounded-xl` 17 | ui.ts:27–28 map controls | |
| `rounded-2xl` 6 | — | banned "everything rounded-2xl" risk; 6 uses only |
| `rounded-ctl` 16, `rounded-chip` 9, `rounded-card` 7, `rounded-note` 1 | formwork tokens (8/6/14/10 px) | custom tokens exist, unused by most pages |

Proposal: 4 radii only: `--r-sm 6`, `--r-md 8` (controls), `--r-lg 12` (cards), `--r-full`. Retire `rounded-md/xl/2xl` and `rounded-xs`.

### C2. Font sizes (3 scales running in parallel)

| Scale | Values | Issue |
|---|---|---|
| Tailwind | `text-xs` 99, `text-sm` 19, `text-base` 3, `text-lg` 1, `text-xl` 5, `text-2xl` 5, `text-3xl` 6, `text-4xl`/`5xl` 2 | 3xl–5xl in an app UI (Overview/KPI page) |
| Formwork | `text-micro` 9 (11px), `text-caption` 73 (12px), `text-body` 60 (13px), `text-title` 4 (15px), `text-value` 6 (26px) | good scale, underused |
| Arbitrary | `text-[11px]` 37, `text-[13px]` 22, `text-[10px]` 5, `text-[9px]` 4 (Topology.tsx:79, 344), `text-[1.5px]`… | 11px = `text-micro` but written arbitrary 37× |

Proposal: one scale = micro 11 / caption 12 / body 13 / title 15 / value 26. Kill `text-xs/sm` in favor of caption/body; kill arbitrary sizes. 9px (Topology) fails readability.

### C3. Spacing (no scale discipline)

- Values used: 0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 8. Odd steps `1.5`, `2.5`, `3.5`, `4.5` = 129+120+12+3 usage; these break a 4px grid.
- Arbitrary px in spacing/size: `size-6.5`, `size-4.5`, `border-3`, `min-w-4`, `min-h-7` (ui.ts:78), `h-auto`, `bottom-18` (DigitalTwin.tsx:170) — off the grid.
- Proposal: 4px base, allowed steps 0,1,2,3,4,6,8,12,16. Fold 1.5/2.5/3.5/4.5 into neighbors.

### C4. Shadows (6 levels, ad hoc)

`shadow-xs` 22, `shadow` 15 (default = no token), `shadow-sm` 10, `shadow-md` 8, `shadow-lg` 11, `shadow-2xl` 2, plus arbitrary `shadow-[0_0_0_3px_#1a63f5]` ring-glows (Topology.tsx:71, 75; EditorPanel.tsx:29, 44; ui.ts:82) and `shadow-primary` (not defined, 2 uses).
Proposal: `--shadow-1` (border-ish, xs), `--shadow-2` (popover), `--shadow-3` (modal). Focus rings via `outline`, not glow. Remove glow boxes (ban list: neon glows).

### C5. Breakpoints / widths (off-by-one)

- `max-[700px]:` in ui.ts:38 vs `701px` 11 uses and `700px` 21 uses in components. `[700px]` and `[701px]` are the same breakpoint split → layout gap at exactly 700/701.
- `[1280px]` 11, `[900px]` 8, `[760px]` 4, `[820px]` 1, `[780px]` 1, `[620px]` 1, `[560px]` 1, `[520px]` 2 → ~8 breakpoints. Proposal: 3 (`sm 640`, `md 900`, `lg 1280`).

### C6. Glass / blur (ban list)

- `--color-glass` + `.glass-bar` (tokens.css:34, 103–115), `backdrop-blur` in ui.ts:27–28, DigitalTwin:139, Toast, Toolbar, Hud. Remove for panels; keep only where map needs it (decide in design lens).

---

## 6. Table D — duplicated UI primitives

| Primitive | Variants / copies | Files | Action |
|---|---|---|---|
| **Button** | (1) `btn(v,size)` ui.ts:14–24, 5 variants × 3 sizes. (2) `solidBtn`, `outlineBtn`, `smallBtn`, `iconBtn`, `linkCls` formwork/styles.ts:5–10. (3) `mapBtn` ui.ts:27. (4) `segBtn` ui.ts:77. (5) raw `<button className="…">` in pages (e.g. DevicePanel.tsx:373, DeviceDetail.tsx:217, Topology.tsx:473) | 5 systems | Pick one `<Button variant size>` (ui/). Keep formwork names as aliases during migration. |
| **Badge / status pill** | `StatusBadge` ui/StatusBadge.tsx, `BadgeDot` formwork/ui.tsx:31, `Dot` formwork/ui.tsx:30, `dot()` ui.ts:69, `DEV_DOT`, `chip` ui.ts:65, `kbd` ui.ts:47, inline spans in DevicePanel.tsx:353–371, DigitalTwin.tsx:356/425, Topology.tsx:75/79 | 8+ | One `<Badge tone size>`; `<Dot>` for pure dot. |
| **EmptyState** | `src/components/ui/EmptyState.tsx:5` and `src/formwork/ui.tsx:118` (same name, different props) | 2 | Merge. Usages: App, Alarms, Anomalies, Access, Laporan, Shell. |
| **Card / panel** | `Card` formwork/ui.tsx:10; `panel` ui.ts:38; `floating` ui.ts:28; `mapBtn`; raw `rounded-xl border bg-white` in pages | 4 | One `<Surface>` with `elevation`. |
| **Confirm** | `ConfirmDialog.tsx`, `ConfirmHost`, `confirmDialog()`, `ConfirmOptions.tsx` (in list) | — | keep, tokenize. |
| **Toast / Error / Skeleton** | `Toast.tsx` (+ `ToastItem` in list), `ErrorState`, `ConnectionStatus`, `Skeleton`, `PanelSkeleton`, `DeviceHistorySkeleton`, `MonitoringSkeleton` (Skeleton.tsx:3–42) | — | keep, move skeletons to one file. |
| **Segmented** | `Segmented` formwork/ui.tsx:81 + `seg`/`segBtn` ui.ts:76–78 | 2 | Merge into formwork `Segmented`. |
| **Input** | `input`, `inputSm`, `select`, `check`, `range` ui.ts:30–35; `NumField` (components list); `inputs` in inspectors.tsx | 3+ | one `<Field>` set. |
| **Chip / filter pill** | `chip` ui.ts:65, Topology.tsx:473, DevicePanel.tsx:188 (inline) | 3 | one `<Chip>`. |
| **Status text** | `stUp`/`stDown` ui.ts:72–73, `err` ui.ts:42 | — | fold into Badge tone. |
| **DeviceDetail** | `components/DeviceDetail.tsx` (38 palette) and `pages/DeviceDetail.tsx` (route wrapper, 3 shadow/rounded) — two components same name | 2 | rename one, consolidate. |
| **Monitoring** | `src/pages/Monitoring.tsx:422` `MonitoringPage`, `src/pages/MonitoringPage.tsx` in list (possible second copy) | 2? | verify; likely duplicate page file (also `pages/Overview`). |
| **Topology vs DevicePanel tree rows** | DevicePanel list rows vs Topology node card both reinvent status dot + name + tone | 2 | shared `<DeviceRow>`. |
| **Map handles** | `handle` object ui.ts:83–90 (6 variants) | 1 | keep, token-ize. |

---

## 7. Hotspots for ticket sizing (ranked by work)

1. MapView.tsx — 104 hex + theme object 126–127 + 25 layer paints (600–695). Biggest; needs a map-theme module.
2. index.css + tokens.css — duplicate token blocks (≈107 hex). Collapse first; unblocks everything.
3. ui.ts — 61 palette + 5 primitive systems. Central rewrite of `btn`, `input`, `panel`, `chip`, `dot`.
4. DevicePanel.tsx — 68 palette, status logic mixed with color.
5. Insights.tsx — 56 palette + 5 hex inline legend.
6. Topology.tsx — 28 hex + 40 palette; xyflow + minimap colors.
7. report.ts — 18 hex; export only, keep separate `EXPORT_COLORS` (must stay light-theme).
8. Ruler.tsx, collab.ts, consts.ts, basemap.ts — small, map-palette track.
9. DeviceDetail.tsx, DigitalTwin.tsx, EditorPanel.tsx, Toolbar.tsx — 20–40 palette each.

---

## 8. Risks found during inventory (not design)

- `--color-primary-500` defined twice with different values: index.css:47 (oklch) vs index.css:223 (`#3b6cf6`). Whichever loads last wins in Tailwind v4 `@theme`. Verify in browser.
- `--color-white` set to `#111316` in dark (index.css:97) — components using `text-white` on colored bg get dark text in dark mode? `.dark .text-white` hack at index.css:217 patches it. Fragile.
- Two `EmptyState`, two `DeviceDetail`, possible two `Monitoring` pages: name collisions, risk of importing the wrong one.
- Inline style colors bypass dark mode: EditorPanel.tsx:44 (`background: p.user.color`), inspectors.tsx:37 (`#e03131`), Insights.tsx:306 (legend). Count of `style={{…color|background|border…}}` in tsx: 18.
- Emoji in UI: EditorPanel.tsx:44 `👁 ` prefix (ban: emoji icons).
- Glow shadows: EditorPanel.tsx:29, Topology.tsx:71/75, ui.ts:82 (ban: neon glows).
- Hardcoded contrast-sensitive pairs: `text-slate-400` on `bg-white` (placeholder, ui.ts:30) and `text-slate-400` (ui.ts:41 hint family) — likely < 4.5:1. Measure in design lens.

---

## 9. Reproduce counts (for migration tickets)

```
grep -rnoE '#[0-9a-fA-F]{3,8}\b' src | awk -F: '{print $1}' | sort | uniq -c | sort -rn
grep -rnoE '\b(bg|text|border|ring|from|to|via|fill|stroke|shadow|outline|divide|placeholder|accent)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|primary)-[0-9]{2,3}' src | awk -F: '{print $1}' | sort | uniq -c | sort -rn
grep -rhoE '\brounded(-[a-z0-9]+)?\b' src | sort | uniq -c | sort -rn
grep -rhoE '\btext-(xs|sm|base|lg|xl|[0-9]xl|micro|caption|body|title|value|\[[0-9.]+px\])\b' src | sort | uniq -c
```

Excluded: `node_modules/`, `dist/`, `.scratch/`.

---

## 10. Top 10 actions (inventory → migration order)

1. Collapse `--fw-*`, `--color-dash-*`, `--status-*` into one `--c-*` set (tokens.css). Delete index.css:13–26, 180–193, 221–223 duplicates.
2. Fix `--color-primary-500` double definition (index.css:47 vs 223) before any color work.
3. One DEVICE palette (`--c-dev-*`) replacing 4 copies (ui.ts:68, Topology.tsx:28, MapView.tsx:66, report.ts:74).
4. One STATUS palette (up/down/warn/unknown + tint/border/fg) replacing mixed emerald/red/amber/`#15803d`/`#dc2626`/`#c93b3b`/`#e03131` (≈9 hex families for 4 states).
5. Move MapView theme objects (126–127) and layer paints (600–695) into `src/map/theme.ts` reading tokens; ~80 hex out of components.
6. Replace `btn`/`solidBtn`/`mapBtn`/`segBtn` with one Button; merge `EmptyState` ×2, `Segmented` ×2, `Badge`/`BadgeDot`/`StatusBadge`.
7. Radius: 4 names (sm/md/lg/full). Type: 5 formwork sizes only, zero arbitrary `text-[Npx]`.
8. Spacing: 4px grid; remove 1.5/2.5/3.5/4.5 steps. Shadows: 3 levels; delete glow rings (ban).
9. Breakpoints: 3 (640/900/1280); fix 700 vs 701 split (ui.ts:38 + ~32 sites).
10. Delete `.glass-bar`, `backdrop-blur` on panels, `--color-glass`, the `👁` emoji (EditorPanel.tsx:44), and `.dark .text-white` override hack.

---

## 11. Open questions for owner

1. Keep map basemap theme as-is (dark road/grid colors in basemap.ts) or re-theme with the new palette?
2. Device-type colors: keep the 4 hues (router orange, switch blue, AP green, server violet), or derive from status? AP green currently equals success green.
3. Are `pages/Monitoring.tsx` and any second Monitoring page both live? Two `DeviceDetail` components: which one is canonical?
4. PDF/XLSX export (`report.ts`): keep light-only fixed palette, or follow theme?
5. Is `text-[9px]` in Topology node tags acceptable for a kiosk/wall display, or raise to 11px?
6. Confirm one font family: index.css:8 sets Plus Jakarta Sans; brief bans Inter by default; check no `font-inter` leftover (none found in grep).

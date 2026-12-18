# Campus NetMap — UI/UX & WebMCP Audit Report

> History note (December 2026): this audit describes the app before the Next.js 16 + Tailwind v4 migration. File paths, the build tool and the `dist/` output named here no longer exist. Current state: [architecture.md](architecture.md).

**Branch:** `feat/ui-redesign-webmcp` (branched from `development` @ `2274400`)  
**Target Audited:** `/opt/campus-netmap-redesign` & live `http://localhost:5174`  
**Date:** 2026-11-25  
**Scope:** Phase 1 Audit Only (no application code changes).

---

## 1. Executive Summary & Baseline Metrics

Campus NetMap already has strong functional coverage for campus network admins (instant `/` search, floor-aware indoor MapLibre map, live status polling, React Flow topology, and Monitoring dashboard). However, the UI has grown across three disconnected styling systems, suffers from critical contrast and touch-target gaps, lacks a unified status signal on map/topology markers, has mobile layout collisions at 360px/768px, and is not yet agent-ready (only 1 client-side `<form>` exists; 35+ controls are un-wrapped React inputs/buttons).

### Baseline Lighthouse (`http://localhost:5174/`, authenticated)
> Note: `localhost:5174` runs the old bundler's dev server, so unbundled module transforms inflate JS bootup/unused JS compared to `npm run build`. Post-redesign Lighthouse will be measured identically and against the bundler's preview server for apples-to-apples comparison.

| Category | Score | Key Metrics / Notes |
|---|---:|---|
| **Performance** | **43** | FCP `1.1s`, LCP `6.9s`, TBT `4,260ms`, CLS `0.029`, Speed Index `5.1s`, mainthread `8.8s`, bootup `7.7s` |
| **Accessibility** | **100** | Automated checks pass, but manual WCAG 2.1 AA audit found contrast failures, missing labels, suppressed focus rings, and modal focus-trap gaps |

### Baseline Production Bundle (`npm run build` — old bundler 8.3.4, 1.03s)
- `dist/assets/maplibre-BsxY99Je.js`: **1,075.40 kB** (gzip `289.32 kB`) + `maplibre-gl-worker`: **508.31 kB**
- `dist/assets/index-Bftrir2r.js`: **295.53 kB** (gzip `83.39 kB`)
- `dist/assets/react-BW1Hl-yX.js`: **222.89 kB** (gzip `69.62 kB`)
- `dist/assets/collab-Cj-f45w8.js`: **91.51 kB** (gzip `27.83 kB`, eagerly loaded in read-only mode)
- Lazy chunks: `Topology` (`196.31 kB`), `EditorPanel` (`81.90 kB`), `Monitoring` (`28.32 kB`), `Toolbar` (`17.97 kB`), `jspdf` (`393.21 kB`), `html2canvas` (`199.46 kB`)
- Fonts: 9 `.woff2` files totaling **128.01 kB** (`Plus Jakarta Sans Variable` + `Geist Mono Variable`)

---

## 2. Top 10 Prioritized Issues

| # | Severity | Area | Issue & `file:line` | Impact | Screenshot |
|---:|---|---|---|---|---|
| **1** | **Critical** | Visual / Status | **DOWN devices are hard to spot on Map & Topology**: Map markers (`src/components/MapView.tsx:651-653`) use a `2px` red stroke around type-colored circles (invisible on orange routers `#d9480f`); Topology nodes (`src/components/Topology.tsx:73`) use only a `10px` dot with no `DOWN` label. | Admins cannot spot DOWN devices within seconds on dense floors/graphs. | [visual-light.png](audit-screenshots/visual-light.png) |
| **2** | **Critical** | Responsive | **Top-center view tabs overlap top-right Home button at 360px**: `src/App.tsx:308` (`x:42..318`) collides with `src/components/MapView.tsx:501` (`x:308..348`). Also mobile bottom sheet `half` snap leaves only `~100px` list height (`src/App.tsx:94`, `src/components/DevicePanel.tsx:203-289`) and `Hud` overlaps MapLibre attribution (`src/components/Hud.tsx:37`). | Unusable top-right controls and cramped mobile list on 360px phones. | [resp-360.png](audit-screenshots/resp-360.png) |
| **3** | **High** | Accessibility | **WCAG 1.4.3 Contrast failures in Light & Dark modes**: `text-slate-400` on white (`3.63:1`) in `DeviceDetail.tsx:160,172,183,189`; `bg-emerald-600 text-white` (`3.65:1` light / `3.14:1` dark) in `ui.ts:70`; `bg-amber-500 text-white` (`~2.5:1`) in `DevicePanel.tsx:278`; `bg-red-600 text-white` (`3.70:1` dark) in `DevicePanel.tsx:276`; `KIND_COLOR.utp = '#495057'` on dark `#111316` (`2.1:1`) in `Topology.tsx:28`; `Ruler.tsx:47-56` ignores `.dark`. | Failed AA contrast on status pills, labels, and dark-mode topology/ruler. | [visual-dark.png](audit-screenshots/visual-dark.png) |
| **4** | **High** | Forms / WebMCP | **Zero WebMCP attributes & only 1 client `<form>`**: 35+ search, filter, floor, device edit, and layer controls are bare controlled inputs/buttons (`DevicePanel.tsx`, `inspectors.tsx`, `FloorSwitcher.tsx`, `Monitoring.tsx`, `Topology.tsx`). Editor inputs mutate Yjs immediately `onChange`/`onBlur`. | Agents cannot discover or invoke read/write tools via declarative WebMCP. | [forms-editor.png](audit-screenshots/forms-editor.png) |
| **5** | **High** | Visual / Tokens | **Three disconnected color/token systems + hardcoded hexes**: Tailwind `@theme` OKLCH (`src/index.css:28-61`), `dash-*` Figma hexes (`src/index.css:12-25` for `Monitoring.tsx`), and `server/auth.ts:84-85`, plus hardcoded hexes in `MapView.tsx`, `Topology.tsx`, `Ruler.tsx`, `EditorPanel.tsx`, `Insights.tsx`. | Theme drift, dark-mode bugs, and high maintenance cost. | [visual-dark.png](audit-screenshots/visual-dark.png) |
| **6** | **High** | UX Flows | **`Esc` fails to close `DeviceDetail` & Editor Help modal; no toast system**: `App.tsx:130-157` has no `Esc` handler for `DeviceDetail`; `editorShortcuts.ts:48` ignores `s.help` modal (`Toolbar.tsx:149-158`). Blocking `alert()`/`confirm()` used in `EditorPanel.tsx:216,227,257,318-319` and `Monitoring.tsx:202` swallows export errors silently. | Broken keyboard flow and jarring/silent feedback. | [ux-map-detail.png](audit-screenshots/ux-map-detail.png) |
| **7** | **High** | Accessibility | **Suppressed focus rings, unlabeled inputs, & missing modal focus trap**: `ui.ts:22` (`focus:outline-none focus:ring-2 focus:ring-primary-500/20`) and `Monitoring.tsx:283` (`outline-none`) fail WCAG 2.4.7; search (`DevicePanel.tsx:216`), floor/building inputs (`EditorPanel.tsx:178,536,573`), `/account` (`server/auth.ts:105`), and icon buttons (`Toolbar.tsx:152`) lack `<label>`/`aria-label`; Help modal lacks `role="dialog"` + focus trap. | Keyboard and screen-reader users lose track of focus and control names. | [a11y-focus.png](audit-screenshots/a11y-focus.png) |
| **8** | **High** | Performance | **500+ device render & store bottlenecks**: Unvirtualized device lists (`DevicePanel.tsx:357-383,463-474,537-548`), selector-less `useMapStore()` (`MapView.tsx:75`, `DevicePanel.tsx:62-67`) & `useLive()` (`Monitoring.tsx:120`), unmemoized BFS `impactOf()` & filters (`Monitoring.tsx:151-189`), `JSON.stringify` keys (`Topology.tsx:312,339`), `onMove` `setBearing` every frame (`MapView.tsx:533`), and eager `collab` chunk (`App.tsx:4`). | UI lag and frame drops at 500+ devices. | [perf-topology.png](audit-screenshots/perf-topology.png) |
| **9** | **Medium** | Responsive | **768px Editor Toolbar wraps to 4 rows (216px) & squished 256px floor row**: `Toolbar.tsx:103` wraps into `384×216px` covering the map at `768px`; `EditorPanel.tsx:534-548` squishes floor name input to `~12px` at `256px` sidebar; mobile mount overwrites persisted desktop sidebar width (`App.tsx:28,39,43`). | Obstructed map on tablets and unusable floor input in narrow sidebar. | [resp-768.png](audit-screenshots/resp-768.png) |
| **10** | **Medium** | UX / Loading | **Missing loading skeletons & layout shift; `Live` tab lacks full DOWN list**: Initial/lazy loads (`App.tsx:169,297,306-307`) show plain `<p>` text; `DeviceHistory` (`Insights.tsx:14-18`) returns `null` causing layout jump in `DeviceDetail.tsx:147`; `LiveTab` (`Insights.tsx:48-159`) shows a red DOWN badge (`DevicePanel.tsx:276`) but doesn't list all DOWN devices. | Jarring layout shifts and extra clicks when triaging outages. | [ux-map-detail.png](audit-screenshots/ux-map-detail.png) |

---

## 3. Detailed Findings by Area

### 3.1 Visual Design (`audit-visual`)
- **Screenshots:** [visual-light.png](audit-screenshots/visual-light.png), [visual-dark.png](audit-screenshots/visual-dark.png)
- **Typography:** Main app uses `Plus Jakarta Sans Variable` + `Geist Mono Variable` (`src/index.css:7,11`). `server/auth.ts:84,86` references `'Plus Jakarta Sans'` (non-variable name). Micro-text below 12px appears in `src/ui.ts:39` (11px), `DeviceDetail.tsx:135,151,219,231` (11px), `DevicePanel.tsx:263,276` (10–10.5px), `SidebarRail.tsx:52` & `Topology.tsx:76` (9px), `PortGrid.tsx:38` (8px VLAN badges).
- **Three Token Systems:** (1) OKLCH `@theme` in `src/index.css:28-61` inverted in `.dark` (`:77-161`); (2) `dash-*` Figma hexes in `src/index.css:12-25,162-175` for `Monitoring.tsx`; (3) inline vars in `server/auth.ts:84-85`. Hardcoded hexes bypass tokens in `MapView.tsx`, `Topology.tsx`, `Ruler.tsx`, `EditorPanel.tsx`, `inspectors.tsx`, `Insights.tsx`.
- **Dark Mode Breakages:** `Ruler.tsx:47-56` renders bright `#f1f3f5` in dark mode; `Topology.tsx:28` `utp: '#495057'` has `2.1:1` contrast on `#111316`; `EditorPanel.tsx:260` follow ring `#0f172a` blends into `#111316`; `MapView.tsx:34` `fallbackStyle` `#eef1f5` stays light.
- **Status Signals:** `Monitoring.tsx:18-20,301` has a 3-state model (`Online`, `Down`, `Tidak dipantau`), whereas `MapView.tsx:651-653` uses only a `2px` circle stroke and `Topology.tsx:73` uses a `10px` dot without text/shape redundancy.

### 3.2 UX Flows & Click Counts (`audit-ux`)
- **Screenshot:** [ux-map-detail.png](audit-screenshots/ux-map-detail.png)

| Flow | Optimal Path | Mouse-Only Path | Friction / Gaps |
|---|---|---|---|
| **1. Find device → status → detail** | `1 key + type + 1 key` (`/` → query → `Enter`) | `2 clicks + type` (Search → type → hit) or `3 clicks` (Building → Floor → Device) | `Esc` does not close `DeviceDetail` (`App.tsx:130-157`). |
| **2. Spot DOWN device → locate → inspect** | `2 clicks` (`DOWN` metric card `DevicePanel.tsx:435` → `overviewDownList` `:465`) | `2 clicks` (same) | `Live` tab (`Insights.tsx:48-159`) shows red DOWN count badge but no full DOWN list. |
| **3. Edit Map → add/edit device → save** | **Edit:** `1 click` (`DeviceDetail.tsx:112`) → edit → `1 click` (`Selesai` `EditorPanel.tsx:255`)<br>**Add:** `1 click` (`Edit peta`) + `1 key` (`1`-`4`) + `1 click` (map) + `1 click` (`Selesai`) | **Add:** `3 clicks` (`Edit peta` → `Toolbar.tsx:115` → map) + edit + `1 click` (`Selesai`) | Dual `Edit` buttons in `DeviceDetail` (`DeviceDetail.tsx:112` & `DevicePanel.tsx:563`); no unsynced warning on `Selesai`; blocking `confirm()`/`alert()`. |
| **4. Switch views & floors** | `1 click` (`Peta`/`Topologi`/`Monitoring` `App.tsx:308`; `FloorSwitcher.tsx:11`) | `1 click` | No keyboard shortcuts for views/floors. |

- **States & Shortcuts:** `Monitoring.tsx:202` swallows `exportXlsx` errors silently. `DeviceHistory` (`Insights.tsx:14-18`) returns `null` while loading (CLS jump). `editorShortcuts.ts:10` forgets `HTMLTextAreaElement`; `editorShortcuts.ts:48` fails to close Help modal on `Esc`.

### 3.3 Accessibility — WCAG 2.1 AA (`audit-a11y`)
- **Screenshot:** [a11y-focus.png](audit-screenshots/a11y-focus.png)
- **Landmarks & Headings:** `/login` (`server/auth.ts:93`) lacks `<main>`; main viewer (`App.tsx:232-312`, `DevicePanel.tsx:206`, `Monitoring.tsx:196`) has no `<h1>`; top view switcher (`App.tsx:308`) is a plain `<div>` instead of `<nav>` or `role="tablist"`; `EditorPanel.tsx:534` uses clickable `<li>` wrapping interactive controls.
- **Keyboard & Focus:** `ui.ts:22` (`ring-primary-500/20`) and `Monitoring.tsx:283` (`outline-none`) suppress focus visibility (WCAG 2.4.7). Help modal (`Toolbar.tsx:149-159`) lacks `role="dialog"`, `aria-modal`, focus trap, and `aria-label` on `×`. Sidebar resize grip (`App.tsx:300`) has no keyboard support. Tabpanels lack `role="tabpanel"` / Arrow key roving.
- **Labels & Touch Targets:** Missing `<label>`/`aria-label` on search (`DevicePanel.tsx:216`), building/floor inputs (`EditorPanel.tsx:178,536,573`), `ColorPick` (`:40-41`), `StairOptions` (`Toolbar.tsx:74,78`), `/account` (`server/auth.ts:105`), and icon buttons (`Toolbar.tsx:152`, `EditorPanel.tsx:198,539-547`). Touch targets `< 24×24px`: copy IP/MAC (`20×20px`, `DeviceDetail.tsx:164,175`), footer Theme/Logout (`22×22px`, `DevicePanel.tsx:578-579`), chip clear (`16×16px`, `DevicePanel.tsx:296,304,312`).
- **Reduced Motion:** Properly handled in `src/index.css:69-71` and `server/auth.ts:92`.

### 3.4 Responsive Layout (`audit-responsive`)
- **Screenshots:** [resp-360.png](audit-screenshots/resp-360.png), [resp-768.png](audit-screenshots/resp-768.png), [resp-1366.png](audit-screenshots/resp-1366.png), [resp-1920.png](audit-screenshots/resp-1920.png)
- **360×800:** Top-center tabs (`App.tsx:308`) overlap top-right Home button (`MapView.tsx:501`). Bottom sheet `half` snap leaves only `~109px` (`DevicePanel`) / `~97px` (`EditorPanel`) scroll area. Editor `Hud.tsx:37` overlaps wrapped 2-line MapLibre attribution. Monitoring tables (`Monitoring.tsx:287-288`, `min-w-[620px]`/`820px`) require >2× horizontal scroll.
- **768×1024:** Editor `Toolbar.tsx:103` wraps into 4 rows (`384×216px`), covering the map. At `<=700px`, `overflow-x-auto` clips `Tip` tooltips (`Toolbar.tsx:14`).
- **1366×768 & 1920×1080:** Clean overall; `Monitoring.tsx:195` (`pt-16 lg:pt-0`) is tight near `1024px`. `EditorPanel.tsx:534-548` squishes floor name input to `~12px` when sidebar is at `256px` min width. Mobile mount overwrites `localStorage` `side.w` (`App.tsx:28,39,43`).

### 3.5 Performance & 500+ Devices (`audit-perf`)
- **Screenshot:** [perf-topology.png](audit-screenshots/perf-topology.png)
- **500+ Device Bottlenecks:**
  - Unvirtualized lists: `DevicePanel.tsx:357-383,463-474,537-548`.
  - Selector-less store subscriptions: `MapView.tsx:75`, `DevicePanel.tsx:62-67` (`useMapStore()`), `Monitoring.tsx:120` (`useLive()`).
  - Unmemoized render work: `Monitoring.tsx:151-189,343` (BFS `impactOf` + filters + `where()` per row); `Topology.tsx:312,339` (`JSON.stringify` keys); `MapView.tsx:533` (`setBearing` on every `onMove` frame) & `:143-192` (cloning GeoJSON features/building rings).
  - Eager `collab` chunk (`App.tsx:4`, `91.51 kB`) loaded even in read-only mode.

### 3.6 Forms & WebMCP Readiness Inventory (`audit-forms`)
- **Screenshots:** [forms-login.png](audit-screenshots/forms-login.png), [forms-editor.png](audit-screenshots/forms-editor.png)
- **Summary:** Only **8 real `<form>` elements** exist (7 SSR forms in `server/auth.ts`, 1 React `<form>` in `EditorPanel.tsx:572` for add floor). **35+ client controls** are bare React inputs/selects/buttons with **0 WebMCP attributes**.

| Category | Count | Real `<form>` | Controlled Inputs Only | WebMCP Candidate Tools | `toolautosubmit` |
|---|---:|---:|---:|---|---|
| Auth & Admin (`server/auth.ts:93,105,117-129`) | 7 | 7 | 0 | `login`, `change_password`, `admin_add_user`, `admin_set_user_role`, `admin_reset_user_password`, `admin_toggle_user_status`, `admin_delete_user` | **No** (auth/write) |
| Read-only Search/Filter/Nav (`App.tsx`, `DevicePanel.tsx`, `FloorSwitcher.tsx`, `Monitoring.tsx`, `Topology.tsx`, `Insights.tsx`) | 17 | 0 | 17 | `search_device`, `filter_devices_by_status`, `filter_by_building`, `filter_devices_by_type`, `switch_floor`, `switch_view`, `switch_sidebar_tab`, `get_device_detail`, `filter_monitoring_devices`, `search_topology`, `analyze_network_path`, `analyze_failure_impact`, `set_map_layers`, `set_theme`, `export_report` | **Yes** (read-only) |
| Editor & Mutations (`EditorPanel.tsx`, `inspectors.tsx`, `PortGrid.tsx`, `StatusSwitch.tsx`, `Toolbar.tsx`, `PlanPanel.tsx`, `HistoryPanel.tsx`) | 18+ | 1 | 17+ | `add_device`, `edit_device`, `set_device_sim_status`, `add_link`, `edit_link`, `edit_device_port`, `delete_selected`, `edit_room`, `edit_door`, `edit_building`, `add_floor`, `edit_floor`, `edit_floor_plan`, `save_version`, `restore_version` | **No** (write/mutation) |

---

## 4. Redesign Proposal (Phase 2 & Phase 3)

### 4.1 Layout Sketch

**Desktop (`>= 1024px`):**
```text
+------------------------------------------------------------------------------+
| [Brand]  [ / Cari perangkat, IP, MAC, ruangan... ]   [Peta|Topologi|Monitor] |
|          [All][DOWN (11)][Router][Switch][AP][Srv]   [Theme] [Edit] [User v] |
+--------------------------+---------------------------------------------------+
| SIDEBAR (320px, min 280) | MAIN CANVAS (MapLibre / React Flow / Monitoring)  |
| [Jelajah] [Live 11] [Alat]                                                   |
|--------------------------|                                        +--------+ |
| Summary: 8 Gedung | 28   |                                        |  Home  | |
| [!] 11 DOWN (High-vis)   |   * Map markers: distinct ring +       | Compass| |
|--------------------------|     pulse/badge for DOWN devices       +--------+ |
| Building / Device List   |                                                   |
| (Virtualized / Memoized) |                                        +--------+ |
|  - LTT  [4 DOWN]  =====- |                                        | L2     | |
|  - LTB  [3 DOWN]  ==---- |                                        | L1 [!] | |
|  - SB   [4 DOWN]  =====- |                                        +--------+ |
+--------------------------+---------------------------------------------------+
```

**Mobile (`< 768px`, e.g. 360px):**
```text
+----------------------------------------+
| [Brand] [Peta | Topologi | Monitor]    |  <- Top bar: no overlap with Home
+----------------------------------------+
|                              [Home][L1]|  <- Right stack below top bar
|         MAP / VIEWPORT                 |
|                                        |
+----------------------------------------+
|  ===  [ / Cari perangkat... ]  [DOWN]  |  <- Bottom sheet (peek / 55% / 90%)
|  [Jelajah] [Live 11] [Alat]            |     scrollable list >= 220px at half
|  - LTT  [4 DOWN]                       |
+----------------------------------------+
```

### 4.2 Unified Design Token System (`src/styles/tokens.css`)
Consolidate the 3 current token sets into one CSS custom property system in `:root` (light) and `:root.dark` (dark), with `color-scheme: light dark`:
- **Surfaces & Text:** `--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--bg-subtle`, `--text-primary`, `--text-secondary` (AA `>= 4.5:1`), `--text-muted` (AA `>= 4.5:1` for labels), `--border-default`, `--border-strong`, `--focus-ring`.
- **Brand & Interactive:** `--accent-primary`, `--accent-primary-hover`, `--accent-primary-fg`.
- **Status Tokens (UP / DOWN / WARNING / UNKNOWN):**
  - `--status-up-bg`, `--status-up-fg` (`>= 4.5:1`), `--status-up-border`
  - `--status-down-bg`, `--status-down-fg` (`>= 4.5:1`), `--status-down-border`, `--status-down-pulse`
  - `--status-warn-bg`, `--status-warn-fg` (`>= 4.5:1`), `--status-warn-border`
  - `--status-unknown-bg`, `--status-unknown-fg`
- **Spacing, Radius, Typography:** `--space-1`..`--space-8` (4px scale), `--radius-sm` (6px), `--radius-md` (10px), `--radius-lg` (14px), `--radius-full`, `--font-sans` (`Plus Jakarta Sans Variable`), `--font-mono` (`Geist Mono Variable`), minimum readable body/meta size `12px` (`0.75rem`) except dense port-grid micro-badges.
- **WebMCP States:** `:tool-form-active` (2px `--accent-primary` outline + subtle tint) and `:tool-submit-active` (pressed/pulse indicator on submit button).

### 4.3 Component List
- **Shared UI Primitives (`src/components/ui/`):**
  - `StatusBadge`: Accessible UP / DOWN / WARNING / UNKNOWN pill with icon + text (never color-only).
  - `ToastProvider` + `useToast`: Non-blocking toast queue replacing `alert()` and silent catches.
  - `ConfirmDialog`: Accessible `<dialog>` (`showModal()`) replacing blocking `confirm()` calls.
  - `Skeleton`: Loading placeholders for initial load, `DeviceHistory` (eliminating CLS), and `Monitoring`.
  - `EmptyState` & `ErrorState`: Consistent dashed/card states with clear recovery CTAs.
  - `FormField`: Unified `<label>` + input + `:user-invalid` / `aria-invalid` error binding.
- **Refactored Feature Components:**
  - `App.tsx` (top-bar responsive layout, global `Esc` handler, `<nav>` view switcher, `<h1>`, preserve desktop `side.w` on mobile).
  - `DevicePanel.tsx` + `DeviceDetail.tsx` (real `<form>` wrappers for search/filters, full DOWN list in `LiveTab`, 44px/24px+ touch targets, memoized/windowed lists).
  - `MapView.tsx` (distinct DOWN marker ring/halo/icon, dark fallback style, `useMapStore` selectors, throttled bearing).
  - `Topology.tsx` (theme-aware link/ring tokens, explicit `DOWN` badge on nodes, memoized keys).
  - `Monitoring.tsx` (migrated from `dash-*` to unified tokens, memoized BFS/filters, `useLiveDevices`, responsive card-list fallback on mobile).
  - `EditorPanel.tsx`, `Toolbar.tsx`, `Hud.tsx`, `Ruler.tsx`, `inspectors.tsx` (dark-mode `Ruler`, responsive `Toolbar`, proper `<form>` for device add/edit, `Esc` closes Help `<dialog>`).

### 4.4 Phase 3 WebMCP Plan
- **Declarative `<form>` Tools (Implemented in Phase 3):**
  - **Read-only (`toolautosubmit` allowed):**
    - `search_device` (`DevicePanel` search form)
    - `filter_devices_by_status` (UP/DOWN/All filter form)
    - `filter_by_building` (building selector form)
    - `switch_floor` (floor switcher form)
    - `get_device_detail` (device selection/lookup form)
  - **Write / Mutations (`toolautosubmit` NEVER set; auth-gated to `editor`/`admin`):**
    - `add_device` (explicit add-device `<form>` with `onSubmit` + `preventDefault`)
    - `edit_device` (explicit device properties `<form>` in `inspectors.tsx` with `onSubmit` + `preventDefault`, preserving human UX)
    - `add_floor` (annotate existing `<form>` in `EditorPanel.tsx:572`)
    - Auth/admin forms in `server/auth.ts` (`login`, `change_password`, `admin_*` — role-gated server-side).
- **Proposed Imperative Tools (Report-Only — NOT implemented yet):**
  - `pan_zoom_map({ center, zoom, bearing, pitch })` — MapLibre camera control.
  - `focus_building_or_device({ id, fitBounds })` — Fly-to specific building/device on map.
  - `set_topology_view({ direction, layout, highlightPattern })` — React Flow topology camera/layout control.
  - `fit_topology_graph()` — Fit all topology nodes in viewport.
- **Safety & Compatibility:**
  - Role check: Read-only tools available to any authenticated user; write tools only rendered/registered when `user.role` is `editor` or `admin`.
  - Feature detection: Graceful no-op when `navigator.modelContext` is absent; standard `<form onSubmit>` works identically in all browsers.

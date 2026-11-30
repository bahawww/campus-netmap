# UI/UX Overhaul Plan — Information Architecture, Shell & Map Screens (`agy-bahar`)

**Scope:** App-screen full redesign (Hallmark v2.0.0 `--scope app` + `design-taste-frontend` + `anti-slop-formwork`).
**Signature object:** Live Interactive Indoor Campus Digital Twin (`/digital-twin`) — seamless campus → building → floor → room → port spatial workspace.
**Tone:** Utilitarian architectural cartography — warm limestone drafting paper (light) / deep basalt charcoal (dark), zero SaaS card-slop, zero violet, Indonesian UI copy preserved.

---

## 1. Forensic Audit — Current Findings (`file:line`)

### 1.1 Information Architecture & Route Sprawl
- **[P0] 4 overlapping dashboards with contradictory data sources:**
  - `src/pages/Overview.tsx:44,57,87,105,179,251` reads dummy `/api/metrics/*`, while `MapPanel` (`Overview.tsx:279`) reads live ping (`MapView.tsx:212-217`) and `Redundancy`/`Capacity` (`Overview.tsx:144,232`) read real map GeoJSON. The same page shows conflicting online counts and building health.
  - `src/pages/Monitoring.tsx:228-375` duplicates `Overview` (StatStrip, hourly chart, alarms, device table, building health, recent events, topology patterns) using a separate legacy token set (`--color-dash-*`, `src/index.css:13-26`). Clicking "Detail" in `Monitoring.tsx:159,309` opens `/digital-twin?node=...`, whereas `Overview.tsx:211` and `Devices.tsx:83` open `/perangkat/:id`.
  - Unique value in `Monitoring.tsx` is only: `/api/nms` 24h availability/RTT chart (`Monitoring.tsx:80-120`), LibreNMS alerts & device-matching (`Monitoring.tsx:377-409`), and event CSV export (`Monitoring.tsx:343`).
- **[P0] Three separate Device tables & missing Server filter:** `Overview.tsx:178-230`, `Devices.tsx:58-103`, `Monitoring.tsx:278-324` all render device tables with divergent columns and filters. `Devices.tsx:62` omits `Server` from its type `Segmented` filter (`router | switch | ap` only) despite `TYPE` declaring `server` at `Devices.tsx:15`.
- **[P1] Split incident triage across 3 places:** Operational down alarms + maintenance windows live at `/alarm` (`Alarms.tsx`), AI anomalies live on a thin 77-line dummy-only page `/anomali` (`Anomalies.tsx:15-77`, zero actions), and LibreNMS alerts are buried at the bottom of `/pemantauan` (`Monitoring.tsx:379-394`).
- **[P1] Two colliding `DeviceDetail` views:** Clicking a device pin on `/digital-twin` opens a popup (`MapView.tsx:739-748`) with two nearly identical links: `"Lihat detail →"` (opens left drawer `src/components/DeviceDetail.tsx`) and `"Buka detail perangkat >"` (navigates to `src/pages/DeviceDetail.tsx`). Inside `src/components/DeviceDetail.tsx:97-252`, there is no link to `/perangkat/:id`.
- **[P1] Unlinked route & permission dead-end:** `/dinding` (`App.tsx:44`, `Kiosk.tsx`) has zero link anywhere in `Shell.tsx`. Conversely, `/akses` (`Shell.tsx:23`) is visible to viewers and editors who hit a dead-end `"Hanya admin"` card (`Access.tsx:50`), while actual user management jumps out to server-rendered `/admin` (`Shell.tsx:91`, `Access.tsx:60`).
- **[P1] Scattered exports:** SLA CSV/Print on `/laporan` (`Laporan.tsx:55-56`), PDF floorplan on `Overview.tsx:32-41` and `Insights.tsx:338`, Excel inventory on `Monitoring.tsx:211` and `Insights.tsx:339`, QR labels buried in `Insights.tsx:340`, Event CSV in `Monitoring.tsx:343`, raw JSON/CSV in `DataPanel.tsx:30-43`.
- **[P1] Broken bento trailing row on Overview:** `Overview.tsx:278-286` places `Capacity` (`lg:col-span-4` at L285) alone on row 4, leaving 8/12 columns blank; row 1 stacks 3 cards (`Anomalies` + `Buildings` + `Redundancy`, L280) taller than `MapPanel` (L279), creating dead vertical whitespace.

### 1.2 Shell, Header & Accessibility
- **[P0] Nested `<main>` landmark violation:** `Shell.tsx:175` renders `<main>`, and `DigitalTwin.tsx:418` renders a second `<main key="main">` inside it. `DevicePanel.tsx:201` and `EditorPanel.tsx:23` render unlabeled `<aside>` landmarks alongside `Shell.tsx:136`.
- **[P0] Mobile header overflow on `/digital-twin`:** `DigitalTwin.tsx:194` puts `<ReplaySwitch /><SimSwitch /><ViewSwitch />` into both `actions` and `mobileActions`. Combined with `Menu` + `Brand` + `Live` badge + `ThemeToggle` (`Shell.tsx:150-173`), 7 controls crowd a single 56px bar at 375px–430px.
- **[P0] Three conflicting connection/sync indicators:** `SyncNote` (`Shell.tsx:60-70`, eats 72px rail height), header `BadgeDot` + `Data dummy` (`Shell.tsx:168-169`), and floating `ConnectionStatus` (`DigitalTwin.tsx:419`, `ConnectionStatus.tsx:18`). Header can read `"Live"` while Yjs collab WebSocket is offline.
- **[P1] Missing global command/search & 5 siloed search inputs:** No global search in `Shell.tsx:148-174`. Search is fragmented across `DevicePanel.tsx:222`, `Topology.tsx:455`, `ListTab.tsx:8`, `Overview.tsx:192`, `Devices.tsx:66`, `Monitoring.tsx:287`.
- **[P1] Missing skip link, missing `<h1>`, and `overflow-x: clip`:** No skip-to-content link in `Shell.tsx:135`. `Overview`, `Devices`, `Monitoring`, `Alarms`, `Anomalies`, `Laporan`, `Access` render zero `<h1>` (jump straight to `<h2>` inside `<Card>`). `src/index.css:82-83` omits `overflow-x: clip` on `html, body` (Hallmark Floor #4).
- **[P1] Sub-44px touch targets & brand naming drift:** `DigitalTwin.tsx:139,152` (`h-7`), `DigitalTwin.tsx:176-177` (`h-6`), `ReplayBar.tsx:72,76` (`h-6`), `Alarms.tsx:66,75-76` (`h-6`), `EditorPanel.tsx:33` (`size-7`), `Toolbar.tsx:12` (`h-9` lacks `pointer-coarse:min-h-11`), `Shell.tsx:45,86` (`min-h-10` / `size-7` avatar lacks coarse-pointer sizing). Product name drifts across `index.html:12` (`Campus Netmap`), `Shell.tsx:75-76` (`NetTwin Kampus` / English `"Network monitoring"`), and breadcrumbs (`Jaringan kampus`). `index.html:8` hardcodes `#1a63f5`.

### 1.3 Map Screens, Overlays, Editor & Topology
- **[P0] Severe floating-overlay collisions (desktop 1280px–1440px):**
  - `Toolbar.tsx:109` (`left-1/2 -translate-x-1/2 z-3`) centers on full container width, ignoring `padLeft` (`DigitalTwin.tsx:416`), so it slides **under** `z-6` `EditorPanel` (`DigitalTwin.tsx:345`) on the left and collides with `Home`/`Compass` (`MapView.tsx:538-541`) on the right.
  - `Toolbar.tsx:150` hardcodes stair sub-bar at `top-[84px]`/`top-[106px]`; when the main toolbar wraps onto 2 rows, they collide.
  - `Hud.tsx:38` (`left-3 right-3 bottom-7 z-3`) starts behind `z-6` `EditorPanel`, clipping the first ~324px of hint text.
  - `Ruler.tsx:51-65` (`left-0 z-1`) places the vertical meter ruler completely behind `z-6` `EditorPanel`.
  - `SimPanel` (`DigitalTwin.tsx:170`), `ReplayBar` (`ReplayBar.tsx:67`), and Follow banner (`DigitalTwin.tsx:430`) all hardcode `bottom-18 left-1/2 -translate-x-1/2 z-6`, ignoring `padLeft` (overlapping `DevicePanel`) and colliding with each other when Follow + Sim/Replay co-occur.
  - `ConnectionStatus.tsx:18` (`top-3 right-16 z-8`) collides with Editor `Toolbar`.
- **[P0] Broken dark mode on Map screens & 3-way token fracture:**
  - `src/formwork/tokens.css` (`--fw-*`), `src/index.css:13-26` (`--color-dash-*`), and `src/index.css:29-211` (inverted Tailwind `slate-*`/`primary-*`/`white` hack) conflict.
  - `ReplayBar.tsx:67,85` uses `bg-sky-50 text-sky-950`, which has **no `.dark` override** in `src/index.css:95-211` → blinding pale-blue box in dark mode.
  - `DigitalTwin.tsx:170` uses `bg-amber-50 text-amber-950`, where `amber-950` has **no `.dark` override** (`index.css:149` stops at `amber-900`) → dark-on-dark unreadable text (~1.4:1) in dark mode.
  - `MapView.tsx:527` hardcodes Focus mode canvas background to `#ffffff` even in dark mode.
  - `MapView.tsx:66,125-127,270,544-547,600-696`, `Topology.tsx:28-48,71,123,337,473,487,497`, `Ruler.tsx:45-48`, `Insights.tsx:306`, `SelectionInspector.tsx:83` hardcode literal hexes instead of CSS tokens.
- **[P0] `Topology.tsx` layout bugs (both full map & `MapPanel` preview):**
  - `Topology.tsx:497` keeps legacy `pt-13` (52px blank strip from pre-Shell floating header).
  - Inside `MapPanel.tsx:88-93`, toggling `Logis` mounts the full `Topology` toolbar + `pt-13` + legend directly underneath `MapPanel`'s own `Fisik|Logis` controls, causing overlap.
  - On `/digital-twin`, `Topology.tsx:455` renders a second search box beside `DevicePanel.tsx:222`, and clicking a node spawns a third floating card (`Topology.tsx:341`) instead of using the shared inspector.
- **[P1] Missing/duplicated map controls & buried layers/edit CTA:**
  - Full map (`MapView.tsx:537-550`) lacks Zoom `+`/`−` buttons and map legend, whereas `MapPanel.tsx:32-41,95-99` has both (but lacks Home).
  - Floor picker is duplicated: `FloorSwitcher.tsx:23` (right edge, numbers only, no down badge) AND `DevicePanel.tsx:602-613` (inside left panel).
  - Map layers (`Kabel`, `Label`, `Coverage WiFi`) are buried 2 clicks deep in `DevicePanel` → `Alat` (`Insights.tsx:287-291`).
  - `"Edit peta"` sits at the bottom of `DevicePanel.tsx:654-660` and disappears completely when the left panel is collapsed (`DigitalTwin.tsx:422-427`).
- **[P1] Jarring Editor UX & dangerous button placement:**
  - `EditorPanel.tsx:38-43` puts destructive `"Batal edit"` (`undoAll`) immediately next to `"Selesai"`, while `Undo`/`Redo` sit far away on the top floating `Toolbar.tsx:144-145`.
  - Selecting an element in Edit mode replaces the entire `EditorPanel` body (`EditorPanel.tsx:79-91`), hiding all 4 tabs (`Struktur | Alat | Cari | Periksa`) and forcing `← Tab` / `Properti →` ping-pong.
  - `EditorPanel.tsx:113-121` duplicates the user's avatar from `Shell.tsx:86` and hides `"Data & riwayat"` in the footer.
- **[P1] Hallmark Floor & Anti-Slop violations:**
  - **Emoji icons:** `DigitalTwin.tsx:430` (`👁`), `EditorPanel.tsx:44` (`👁`), `BuildingSection.tsx:34-35` (`🍩`), `CheckTab.tsx:10` (`👍`), `ListTab.tsx:73` (`🔒`), `SelectionInspector.tsx:66,81,83` (`🔒`, `⚠`), `Devices.tsx:24` (`⚠`), `Hud.tsx:40` (`⌨`).
  - **Violet/purple usage** (`design-taste-frontend` § 6 ban): `MapView.tsx:66,614-615,636,643`, `Topology.tsx:28,33,78,93-95,337,473-478`, `ui.ts:68`.
  - **Tracked all-caps labels:** `DigitalTwin.tsx:171` (`MODE SIMULASI`), `ReplayBar.tsx:69` (`PUTAR ULANG`), `StatusBadge.tsx:36` (`tracking-wide`), `Kiosk.tsx:27` (`DATA BASI`).
  - **Card-in-card nesting:** `DeviceDetail.tsx:128,163`, `Insights.tsx:91,293`, `DevicePanel.tsx:526,582`, `CheckTab.tsx:17`, `ToolsTab.tsx:106`, `MapPanel.tsx:74-84`.
  - **Middle-dot meta strings & glued arrows:** `DevicePanel.tsx:449,483,486,565,634`, `DigitalTwin.tsx:173,336,338`, `Hud.tsx:11-23,43-44`, `MapView.tsx:741` (`Lihat detail →`), `EditorPanel.tsx:98` (`Properti →`), `Insights.tsx:187`, `Monitoring.tsx:380,414`.
  - **Sub-12px unreadable text & `rounded-2xl` modals:** `Topology.tsx:71,77,79` (`9px`/`11px`), `EditorPanel.tsx:61` (`9px`), `Toolbar.tsx:156` & `ConfirmDialog.tsx:25` (`rounded-2xl shadow-2xl`).
  - **Native `confirm()`:** `Alarms.tsx:158` uses blocking browser `confirm()` instead of `confirmDialog`.

---

## 2. Proposed Information Architecture & Navigation Model

### 2.1 Page Hierarchy — Merge & Remove (8 Flat Routes → 5 Core Workspaces + 2 Utilities)

| New Route | Indonesian Label | Replaces / Merges | Why | Priority |
|---|---|---|---|---|
| `/` | **Ringkasan** | `Overview.tsx` + `/api/nms` availability/RTT from `Monitoring.tsx` | Single operational home. Replace dummy-vs-live split with one explicit data-source contract; fix 12-col grid so every row sums to 12 (no orphan `Capacity` card). | **P0** |
| `/digital-twin` | **Peta & Topologi** | `DigitalTwin.tsx` + `Topology.tsx` (query `?view=peta\|topologi&mode=edit\|sim\|replay&b=...&floor=...&node=...`) | Primary spatial workspace & app signature. URL holds view/building/floor/node state (`Hallmark` App Screens rule). | **P0** |
| `/alarm` | **Insiden** | `Alarms.tsx` + **merges `/anomali` (`Anomalies.tsx`)** + **merges LibreNMS Alerts (`Monitoring.tsx:379-394`)** | One triage desk with URL-synced tabs: `Alarm aktif` \| `Anomali AI` \| `Maintenance` \| `LibreNMS` *(shown only when enabled)*. Redirect `/anomali` → `/alarm?tab=anomali`. | **P0** |
| `/perangkat` | **Perangkat** | `Devices.tsx` + **merges device table & LibreNMS matching from `Monitoring.tsx:278-324,395-408`** | Single authoritative inventory table (add missing `Server` type filter, add building & LibreNMS match columns, URL-synced filters). Keep `/perangkat/:id` (`DeviceDetail.tsx`) as deep technical profile. | **P0** |
| `/laporan` | **Laporan** | `Laporan.tsx` + **consolidates exports from `Overview.tsx`, `Monitoring.tsx`, `Insights.tsx`** | Two tabs: `SLA & Uptime` \| `Pusat Ekspor` (PDF denah per gedung/semua, Excel inventaris, Label QR, CSV kejadian). Keep 1-click contextual export in device/building menus. | **P1** |
| `/akses` *(admin only)* | **Akses & Audit** | `Access.tsx` + direct button to `/admin` user CRUD | Hide from sidebar when `role !== 'admin'` (prevents dead-end). Add clear header CTA `"Kelola akun (/admin)"`. | **P1** |
| `/dinding` *(utility link)* | **Layar dinding** | `Kiosk.tsx` (unchanged full-bleed dark NOC view) | Expose via a rail footer / header icon link (`MonitorPlay`, opens in same or new tab) so operators can discover Kiosk mode without typing URLs. | **P2** |
| **REMOVE `/pemantauan`** | *(301/replace redirect → `/` or `/perangkat`)* | Delete `src/pages/Monitoring.tsx` after migrating `/api/nms` chart → `Overview` and LibreNMS cards → `Insiden` + `Perangkat` | Eliminates 430 lines of duplicate dashboard & deletes the entire legacy `--color-dash-*` token system (`src/index.css:13-26,180-193`). | **P0** |

### 2.2 Shell & Navigation Model (`src/shell/Shell.tsx`)
- **Desktop (`>= 1024px`):** Collapsible left rail (`216px` expanded / `56px` icon-only) with 2 light groups separated by a hairline (no uppercase eyebrows — plain 12px sentence-case muted group labels when expanded, hairline divider when collapsed):
  - **Operasi:** `Ringkasan`, `Peta & Topologi`, `Insiden` *(open-alarm count pill)*
  - **Data:** `Perangkat`, `Laporan`
  - **Rail footer (pinned bottom):** `Akses` *(admin only)*, `Layar dinding` (`/dinding`), divider, compact `UserBlock` (avatar + name → `/account`, `Keluar` icon). **Delete `SyncNote`** (`Shell.tsx:60-70`) from the rail.
  - On `/digital-twin` (`bleed`), rail defaults to `56px` icon-only (remembered independently via `fw.rail.map`) so map canvas gets maximum width.
- **Top Header Bar (`52px`, clean 1px bottom border, flat `--color-bg` on standard pages; subtle `.glass-bar` ONLY when content scrolls under):**
  - Left: Mobile menu button (`< 1024px`), Skip link (`sr-only focus:not-sr-only`), single-line Breadcrumb (`NetTwin` → Page → Device; root label unified with Brand: **NetTwin Kampus** + subtitle `"Pemantauan jaringan"` in Indonesian, update `index.html:12` `<title>`).
  - Center/Right:
    1. **Global Command/Search button** (`Cari perangkat, gedung, halaman…` + `Ctrl K` kbd chip; icon-only on `< 768px`).
    2. **Unified Status Popover Pill** (replaces `BadgeDot` + `Data dummy` + `SyncNote` + `ConnectionStatus.tsx`!): shows one live state (`Live`, `Offline`, `Data basi`, or `Data dummy` tag). Clicking opens a lightweight popover listing: Ping probe source & age, Metrics poll age, Yjs collaboration socket status, and Manual refresh.
    3. **Page-level primary action slot** (only 1–2 global page actions, e.g. `Rentang waktu` on Ringkasan — **NEVER map canvas tools** like Simulasi/Putar ulang!).
    4. **ThemeToggle** (`Sistem / Terang / Gelap`, `44px` hit target on coarse pointers).
- **Mobile (`< 1024px`):** `<dialog>` slide-over drawer (existing pattern in `Shell.tsx:99-115`, tokenized) + ultra-lean 4-item header (`[ ☰ ] [ Page Title ] [ 🔍 ] [ Status dot ]`). Zero horizontal overflow at `320px`–`390px`.
- **Landmark & Heading Contract:** Exactly ONE `<main id="main-content">` in `Shell.tsx:175` (change `DigitalTwin.tsx:418` from `<main>` to `<div className="relative min-w-0 flex-1">`). Every page renders one visible `<h1>` (or cleanly styled `<h1>` in page header bar; `sr-only` only on full-bleed map view).

---

## 3. Command & Search Pattern (Unified Across App + Map + Topology)

Replace the 5 disconnected search inputs (`DevicePanel.tsx:222`, `Topology.tsx:455`, `ListTab.tsx:8`, `Overview.tsx:192`, `Devices.tsx:66`, `Monitoring.tsx:287`) with a **2-tier search system**:

1. **Global Command Palette (`Ctrl+K` / `Cmd+K` anywhere, new `src/components/CommandPalette.tsx`):**
   - Native `<dialog>` modal (`max-w-[560px]`, `rounded-card`, hairline border, focus trap, keyboard `↑`/`↓`/`Enter`/`Esc`).
   - Searches across 5 grouped scopes in one pass:
     1. **Perangkat** (hostname, IP, MAC, model, status badge) → `Enter` jumps to `/digital-twin?node=<id>` (or selects on map/topology if already there); `Shift+Enter` opens `/perangkat/<id>`.
     2. **Gedung & Ruangan** (building name, room code/name/use) → jumps to `/digital-twin?b=<bid>&floor=<lv>`.
     3. **Alarm aktif** (open/ack alarms) → jumps to `/alarm` or highlights impact on map.
     4. **Halaman** (`Ringkasan`, `Peta & Topologi`, `Insiden`, `Perangkat`, `Laporan`, `Layar dinding`, `Akses`).
     5. **Aksi cepat** (`Masuk mode edit peta`, `Aktifkan simulasi`, `Putar ulang status`, `Ganti tema`, `Ekspor PDF denah`).
   - Preserves existing WebMCP declarative search form (`DevicePanel.tsx:215-226`) so browser-agent hooks stay 100% intact.
2. **In-Canvas Quick Filter (`/` on `/digital-twin`):**
   - Pressing `/` focuses the compact filter input at top of the Left Explorer panel (`DevicePanel` in View mode, `Daftar` tab in Edit mode) and filters BOTH **Peta** AND **Topologi** simultaneously (removes duplicate search input in `Topology.tsx:455`).
   - Table pages (`Perangkat`, `Insiden`) retain a simple local inline table filter synced to URL `?q=`.

---

## 4. Map Screens — Floating Panel Architecture, View vs Editor Mode & Topology

### 4.1 Safe-Canvas Overlay Geometry (Eliminates Every Overlap!)
Instead of placing overlays at arbitrary `left-3` / `left-1/2` / `bottom-18` coordinates relative to the full map container, split `DigitalTwin.tsx` into **3 explicit z-index layers**:

```
z-0   Canvas Layer      : <MapView /> (full bleed) + <Topology /> (when view === 'topologi')
z-10  Safe Overlay Grid : pointer-events-none absolute inset-0
                          style={{ paddingLeft: padLeft, paddingRight: padRight, paddingTop: topBarH }}
                          ↳ All centered bars (Mode Bar, Sim Banner, Replay Bar, Follow Banner,
                            Editor CAD Dock) and corner rails (FloorSwitcher, MapControls, HUD Pill,
                            Focus Ruler) position INSIDE this safe box → mathematically impossible
                            to collide with Left Panel or Right Inspector at any viewport width!
z-20  Floating Panels   : Left Explorer/Structure Card (288px, resizable 256–420px, collapsible)
                          Right Inspector Drawer (304px, contextual — mounts ONLY on selection)
                          Top Editor Context Bar (48px, Edit mode only, full map-area width)
z-30  Popovers/Dialogs  : Layer Popover, Command Palette, Shortcuts Help, ConfirmDialog, Toaster
```

- **Camera padding sync:** `MapView` receives `{ left: padLeft, right: padRight, top: topBarH, bottom: bottomBarH }` in `easeTo({ padding })` (`MapView.tsx:139`) so flying to a building or device always centers in the unobstructed map viewport.
- **No card-inside-card:** Inside floating Left/Right panels (`bg-(--color-surface)` with 1px `border-(--color-border)` and subtle `--shadow-md`), internal sections use **1px hairline dividers** (`border-t border-(--color-border)`), NEVER nested bordered `rounded-xl` cards.

### 4.2 View Mode vs Editor Mode — Clean Behavioral Separation

| Surface / Control | **View Mode (`editing === false`)** | **Editor Mode (`editing === true`)** |
|---|---|---|
| **Shell Header** | Calm global chrome: Breadcrumb, `Ctrl+K`, Unified Status Pill, ThemeToggle. Zero map buttons here. | Same calm global chrome (or condensed 44px), never mutates unpredictably. |
| **Top of Map Canvas** | Floating compact **Mode Pill** centered in safe canvas: `[ Peta \| Topologi ]` · `[ Simulasi ]` · `[ Putar ulang ]` · `[ Edit peta ]` *(editor/admin only, always visible even when Left Panel is collapsed!)*. | Full-width **48px Editor Context Bar** (`bg-(--color-surface)` + 2px bottom accent hairline `border-(--color-accent)`): Left = `Editor` badge + `[ Ruangan \| Gedung ]` + Building dropdown; Center = `Undo` / `Redo` + Collaborator avatar pills *(Lucide `Eye` when following)* + Sync indicator; Right = `Data & versi` + `?` + primary solid `Selesai` + `⋮` overflow (`Urungkan semua perubahan sesi`). |
| **Left Floating Panel (`288px`, `[` / `Ctrl+\`)** | **2 focused tabs** (down from 3):<br>1. **Jelajah** — quick filter (`/`), status/type filter pills (incl. `DOWN`), campus summary strip (3 hairline stats, no card border), building list OR floor device list.<br>2. **Analisis** — live ping summary + down list + backbone/risers + shortest path + impact + SPOF.<br>*(Layers moved to Canvas Layer Popover; Exports moved to `/laporan` + quick menu.)* | **3 focused tabs** (down from 4):<br>1. **Struktur** — building & floor hierarchy, floor height, underlay plan.<br>2. **Daftar** — filter/search + floor rooms, devices, cables, doors + quick `+ Tambah perangkat` button.<br>3. **Periksa** — denah lint issues (error/warn badge).<br>*(Never wiped out when an object is selected!)* |
| **Right Floating Inspector (`304px`, `Esc` closes)** | Mounts **only when a device is selected** (from Peta OR Topologi). Shows upgraded `components/DeviceDetail.tsx` (status, 24h/7d uptime+RTT, IP/MAC copy, PortGrid, neighbors, Jalur/Dampak, StatusSwitch for editors) + **1 primary link `"Buka halaman perangkat"` (`/perangkat/:id`)** + `"Edit di peta"`. Map popup becomes a lightweight name/status hover or minimal anchor — eliminates dual conflicting detail links (`MapView.tsx:739-748`). | Mounts **only when 1+ objects are selected** (`SelectionInspector.tsx`: Room / Stair / Door / Device / Link / Multi-select). Keeps Left Panel (`Struktur`/`Daftar`/`Periksa`) visible simultaneously! |
| **Bottom of Safe Canvas** | Clean canvas by default. When active, **one** docked bar centers in safe canvas (`bottom-3`): `Simulasi` bar (warning surface token) OR `Putar ulang` scrubber (accent surface token) OR `Menonton <user>` pill (with Lucide `Eye`, no emoji). | **Bottom-center CAD Tool Dock** (Figma/tldraw style, single-row grouped icon buttons with 44px coarse hit targets): `Pilih, Ukur \| Kotak, Poligon, Tangga, Void, Pintu \| Router, Switch, AP, Server, Kabel \| Snap, Ortho, Magnet, Grid \| Fokus, Pas`. Active tool options (Stair shape/target/ramp, Door width, Link kind) float cleanly 8px **above** the dock. Compact 1-line **Coord/Snap Pill** anchors at bottom-left of safe canvas (replaces overlapping `Hud.tsx`). |
| **Right Edge of Safe Canvas** | Single vertical **Canvas Control Rail** (auto-shifts left of Right Inspector via `padRight`): **Floor Switcher** (shows floor number + down-alarm indicator dot + hover tooltip with floor name; removes duplicate floor pills from `DevicePanel.tsx:602-613`), **Zoom `+`/`−`**, **Compass**, **Home**, and **Layer Popover** (`Kabel`, `Label`, `Coverage WiFi` + wall dB slider, `Legenda`). | Same vertical **Floor Switcher** + **Zoom `+`/`−` / Compass / Fit** + **Layer Popover** (`Kabel`, `Label`, `Ukuran ruangan`). Focus Mode `Ruler` offsets to `padLeft` and uses semantic surface tokens (no dark-mode white flash!). |
| **Topology (`view === 'topologi'`)** | Shares Left Panel filter/search and Right Inspector Drawer; removes `pt-13` (`Topology.tsx:497`), removes duplicate search input (`Topology.tsx:455`), moves compact layout controls (`↓/→`, `Per gedung`, `Tampilkan AP`, `Label kabel`, `Pola topologi` chips) into a slim single-row bar inside the safe canvas. Adds `preview` prop for `MapPanel.tsx:88` (hides toolbar/search/legend inside Overview's preview card). | Automatically switches to `Peta` (existing `DigitalTwin.tsx:222`). |

### 4.3 Mobile Map Layout (`<= 768px`)
- Shell header: 4 items only (`☰`, `Peta`, `🔍`, unified status dot).
- Top of map canvas: `[ Peta | Topologi ]` segmented pill + `[ ⋯ ]` menu (`Simulasi`, `Putar ulang`, `Lapisan`, `Edit peta`).
- Right edge: compact `FloorSwitcher` (44×44px touch targets) + `Home`.
- Bottom sheet (3-snap `64px peek` / `52% half` / `88% full` with explicit accessible chevron button): holds Explorer or Selected Device Inspector; in Edit mode, a horizontally scrollable bottom tool strip sits above the sheet peek bar.

---

## 5. ASCII Wireframes

### 5.1 Application Shell (Desktop `1440×900` & Mobile `390×844`)

```text
DESKTOP SHELL (1440px) — Standard Page (/ , /alarm , /perangkat , /laporan)
+--------------------+--------------------------------------------------------------------+
| [NetTwin Kampus] < | NetTwin > Ringkasan          [Q Cari... Ctrl K] [o Live] [Sun/Moon]| 52px
| Pemantauan jaringan+--------------------------------------------------------------------+
|                    |  <main id="main-content" class="max-w-[1280px] mx-auto">           |
| Operasi            |  <h1>Ringkasan jaringan</h1>            [ 1 jam | 24 jam | 7 hari ] |
|  [*] Ringkasan     |  +----------------+----------------+----------------+-------------+  |
|  [ ] Peta & Topo   |  | Online 46/48   | Avail 24j 99.4%| Latensi 14 ms  | Insiden  2  |  |
|  [ ] Insiden   [2] |  +----------------+----------------+----------------+-------------+  |
|                    |  +----------------------------------------+----------------------+  |
| Data               |  | MapPanel Preview (8 cols)              | Insiden aktif (4 col)|  |
|  [ ] Perangkat     |  |  [Fisik|Logis] [Lt 1 v] [+|-|N] [Full] |  - SW-B2 down   2j   |  |
|  [ ] Laporan       |  |  (clean preview Topology when Logis)   |  - AP-A1 anom  0.91  |  |
|                    |  |  [Legenda]                             +----------------------+  |
|                    |  |                                        | Status gedung (4 col)|  |
|                    |  +----------------------------------------+----------------------+  |
|                    |  +----------------------------------------+----------------------+  |
|                    |  | Avail / Throughput 24j (/api/nms) 8col | Kapasitas & SPOF 4col|  |
| ------------------ |  +----------------------------------------+----------------------+  |
|  [ ] Akses  (adm)  |                                                                    |
|  [ ] Layar dinding |  (Note: every row = 8 + 4 = 12 cols; zero orphan cards)            |
| ------------------ |                                                                    |
|  (B) Bahar   [Out] |                                                                    |
+--------------------+--------------------------------------------------------------------+
  216px (or 56px)

MOBILE SHELL (390px) — Standard & Map Header
+---------------------------------------+
| [=]  Peta & Topologi       [Q]  [o]   | 52px (4 items max — zero overflow)
+---------------------------------------+
|  ... page content or full-bleed map   |
+---------------------------------------+
```

### 5.2 Map Screen — View Mode (Desktop `1440×900`)

```text
+----+------------------------------------------------------------------------------------+
| NT | NetTwin > Peta & Topologi            [Q Cari... Ctrl K] [o Live v] [TV] [Theme]    | 52px
+----+------------------------------------------------------------------------------------+
|    | +-------------------+   [ Peta | Topologi ] [Simulasi] [Putar ulang] [Edit peta]   |
| [] | | [Q Filter...  /] <|                                                      +---+   |
|    | | [Jelajah|Analisis]|                                                      | 3 |   |
| [] | +-------------------+                   UNOBSTRUCTED                       | 2.|   |
|    | | Gedung A       v  |                    MAP CANVAS                        |*1 |   |
| [] | | [DOWN 2] [R][S][A]|                 (camera centered                     +---+   |
|    | |                   |                  between padLeft                     +---+   |
| [] | | o SW-A1-CORE      |                  and padRight)                       | + |   |
|    | |   10.10.1.2       |                                                      | - |   |
| [] | | o AP-A1-R204 [DN] |                           (o) <-- selected pin       | N |   |
|    | |   10.10.1.45      |                                                      | H |   |
|    | | o SW-A1-LAB2      |                                                      +---+   |
|    | |   10.10.1.8       |                                                      |Lyr|   |
|    | |                   |                                                      +---+   |
|    | |                   |     (optional bottom-center in safe canvas ONLY when         |
| -- | |                   |      Simulasi OR Putar ulang OR Follow is active)            |
| [] | |                   |   +-------------------------------------------------+        |
| (B)| +-------------------+   | Simulasi: 1 mati, 4 terdampak  [Reset] [Keluar] |        |
+----+------------------------------------------------------------------------------------+
 56px   288px Left Explorer       Safe Overlay Zone (padLeft..padRight)          Right Rail

WHEN A DEVICE IS SELECTED (View Mode — Right Inspector mounts at 304px; Right Rail shifts left):
+----+-------------------+---------------------------------+----+------------------------+
| 56 | Left Explorer     |  [Peta|Topo][Sim][Replay][Edit] | 3  | SW-A1-CORE        [X]  |
| px | (288px, or        |                                 | 2  | Switch · Gd A · Lt 1   |
|    |  collapsed to     |        MAP CANVAS               |*1  | [o Online] 1.8 ms      |
|    |  top-left pill)   |        (re-padded!)             |    | Uptime 24j 99.8% | 7h  |
|    |                   |                                 | +  | ---------------------- |
|    |                   |                                 | -  | IP  10.10.1.2   [Copy] |
|    |                   |                                 | N  | MAC aa:bb:...   [Copy] |
|    |                   |                                 | H  | PortGrid (24 ports)    |
|    |                   |                                 |Lyr | Tersambung (4)         |
|    |                   |                                 |    | [Jalur] [Dampak mati]  |
|    |                   |                                 |    | ---------------------- |
|    |                   |                                 |    | [Buka halaman perangkat]|
|    |                   |                                 |    | [Edit di peta]   [QR]  |
+----+-------------------+---------------------------------+----+------------------------+
```

### 5.3 Map Screen — Editor Mode (Desktop `1440×900`)

```text
+----+------------------------------------------------------------------------------------+
| NT | NetTwin > Peta & Topologi             [Q Cari... Ctrl K] [o Live v] [Theme]        | 52px
+----+------------------------------------------------------------------------------------+
| 56 | [Editor] [Ruangan|Gedung] [Gedung A v] | [Undo][Redo] (A)(B) [o Tersimpan] | [Data] [?] [Selesai] [:] | 48px
| px +------------------------------------------------------------------------------------+
|    | +-----------------+                                         +---+ +--------------+ |
|    | | [Struk|Daf|Cek2]|        Ruler (if Focus mode:            | 3 | | Ruang B.201  | |
|    | +-----------------+         offset past padLeft!)           | 2 | | [Nama  ][Clr]| |
|    | | Lantai (3)      |                                         |*1 | | [Rg|Kr|Tg|Vd]| |
|    | |  Lantai 3  6r   |           MAP / CAD CANVAS              +---+ | + Tambah:    | |
|    | | *Lantai 2  8r   |        (safe overlay bounds)            | + | | [P][AP][S][R]| |
|    | |  Lantai 1  5r   |                                         | - | | Kode | Kap   | |
|    | | [+ Tambah lt]   |                                         | N | | L 6.0 | P 8.0| |
|    | |                 |                                         |Lyr| | Putar & Balik| |
|    | | Denah latar     |      [Tangga: Lurus v | Ke Lt 3 v | Landai] | | [ ] Kunci    | |
|    | | [Unggah denah]  |   +---------------------------------------+ | | [Hapus ruang]| |
|    | |                 |   | [V][M] | [B][P][T][O][D] | [1][2][3][4][K] | [Snp][Ort][Grd] | [X][F] |
|    | |                 |   +---------------------------------------+ | | (only when   | |
|    | +-----------------+   [x 12.4m, y 4.2m · Snap: Sudut]           | |  selected!)  | |
+----+------------------------------------------------------------------------------------+
 56px  288px Left Panel       Safe Canvas + Bottom-Center CAD Dock     Rail 304px Right Insp
```

---

## 6. Alternative Palette Proposal — **"Vellum & Petrol"**

Designed specifically to break away from the obvious generic SaaS blue/indigo (`#4766ca` / `#1a63f5`) and cyber-neon dark themes, while respecting zero-violet (`design-taste-frontend` § 6), zero pure `#000000`, and architectural cartography ergonomics for long NOC shifts.

- **Light ground:** Warm limestone drafting vellum (`#F8F7F3` / `#EFECE5` / `#E4E0D6`) — reduces harsh glare on floorplan drawings and makes muted cartographic basemaps feel intentional and calm.
- **Dark ground:** Deep basalt charcoal (`#121312` / `#1A1C1A` / `#252825`) — warm-neutral obsidian with zero cold-blue cast.
- **Primary CTA fill:** `--color-fg` (`#181917` light / `#F0EFE9` dark) per `anti-slop-formwork`; **Accent:** Maritime Petrol (`#0D5C75` light / `#58B9D6` dark) for active selection, focus rings, active map handles, and primary chart series.

### 6.1 Exact Token Table (Hex — Light & Dark)

| Semantic Token | Light Hex | Dark Hex | Usage |
|---|---|---|---|
| `--color-bg` | `#F8F7F3` | `#121312` | Page canvas, cards, base ground |
| `--color-surface` | `#EFECE5` | `#1A1C1A` | Sidebar rail, floating map panels, inspector |
| `--color-surface-2` | `#E4E0D6` | `#252825` | Active nav pill, segmented track, hover fill |
| `--color-fg` | `#181917` | `#F0EFE9` | Primary ink, solid CTA background, headings |
| `--color-muted` | `#50534C` | `#A6A8A0` | Secondary labels, table headers, subtitles |
| `--color-subtle` | `#60635B` | `#8E9188` | Timestamps, axis ticks, tertiary captions |
| `--color-border` | `#D5D0C5` | `#2E312D` | 1px hairlines, card/panel borders, table dividers |
| `--color-border-strong` | `#8B867A` | `#646860` | Input borders, interactive control outlines (`>= 3:1` UI contrast) |
| `--color-accent` | `#0D5C75` | `#58B9D6` | Focus ring, active tool/selection, links, chart-1 |
| `--color-surface-accent` | `#E1E8E6` | `#1D2E31` | Selected row tint, Replay bar surface, active badge tint |
| `--color-success` | `#0B6E5C` | `#3ECBA9` | UP / Online / Healthy / Synced (blue-leaning jade for CVD) |
| `--color-surface-success` | `#E0E9E4` | `#19302A` | Online badge & healthy banner tint |
| `--color-warning` | `#915400` | `#EAB84B` | Degraded / Partial down / Simulasi / Ack / Maintenance |
| `--color-surface-warning` | `#EEE7DB` | `#352D1B` | Warning badge, Simulasi bar surface, below-SLA row tint |
| `--color-error` | `#B8232C` | `#F26B63` | DOWN / Critical / Open alarm / Port overflow |
| `--color-surface-error` | `#F2E2DF` | `#36211F` | Down badge, critical alert surface, impact callout |
| `--color-chart-1` | `#0D5C75` | `#58B9D6` | Series 1 — Maritime Petrol (solid) |
| `--color-chart-2` | `#B0441A` | `#E8845A` | Series 2 — Burnt Terracotta (dashed `6 3`) |
| `--color-chart-3` | `#0B6E5C` | `#3ECBA9` | Series 3 — Deep Jade (dotted `2 3`) |
| `--color-chart-4` | `#915400` | `#EAB84B` | Series 4 — Warm Ochre (dash-dot `8 3 2 3`) |
| `--color-chart-5` | `#5E564E` | `#A89F94` | Series 5 — Pewter Bronze (long dash `10 4`) |

### 6.2 Verified WCAG 2.1 Contrast Ratios (AA >= 4.5:1 text, >= 3.0:1 UI borders)

| Token | Light on `bg` (`#F8F7F3`) | Light on `surface` (`#EFECE5`) | Light on own tint | Dark on `bg` (`#121312`) | Dark on `surface` (`#1A1C1A`) | Dark on own tint |
|---|---|---|---|---|---|---|
| `fg` | **16.46:1** (AAA) | **14.95:1** (AAA) | — | **16.17:1** (AAA) | **14.88:1** (AAA) | — |
| `muted` | **7.30:1** (AAA) | **6.63:1** (AA+) | — | **7.74:1** (AAA) | **7.13:1** (AAA) | — |
| `subtle` | **5.71:1** (AA) | **5.18:1** (AA) | — | **5.81:1** (AA) | **5.35:1** (AA) | — |
| `accent` | **6.98:1** (AA+) | **6.35:1** (AA) | **6.02:1** | **8.27:1** (AAA) | **7.61:1** (AAA) | **6.27:1** |
| `success` | **5.76:1** (AA) | **5.24:1** (AA) | **4.99:1** | **9.15:1** (AAA) | **8.42:1** (AAA) | **6.89:1** |
| `warning` | **5.64:1** (AA) | **5.13:1** (AA) | **4.92:1** | **10.16:1** (AAA) | **9.35:1** (AAA) | **7.43:1** |
| `error` | **5.91:1** (AA) | **5.37:1** (AA) | **5.04:1** | **6.26:1** (AA) | **5.76:1** (AA) | **5.06:1** |
| `border-strong` | **3.38:1** (UI AA) | **3.07:1** (UI AA) | — | **3.27:1** (UI AA) | **3.01:1** (UI AA) | — |

### 6.3 Color-Blind (CVD) & Map Legibility Strategy
- **Chromatic + luminance separation:** `success` shifts toward cool blue-jade (`#0B6E5C` / `#3ECBA9`) rather than yellow-green, maximizing blue–yellow axis separation from `warning` (`#915400` / `#EAB84B`) and `error` (`#B8232C` / `#F26B63`) under Deuteranopia and Protanopia (Machado-simulated RGB distance `d(ok, warn) = 98–103`, `d(ok, err) = 66–106`, `d(ok, err) = 249–296` under Tritanopia).
- **Redundant non-color encoding (mandatory on Map, Topology & Tables):**
  - **UP:** solid circle + jade fill.
  - **Warning / Degraded:** triangle glyph + ochre fill + dashed halo ring (`[3, 2]`) on map buildings/pins.
  - **DOWN / Critical:** X / cross glyph + vermilion fill + double concentric halo ring on map pins + bold label badge.
  - **Unmonitored:** hollow ring (stroke only, `subtle` tone).
  - **Maintenance:** Lucide `Wrench` badge in `--color-fg` chip.
- **Zero-Violet Device Type Palette (Map & Topology):**
  - **Router:** Burnt Terracotta (`#B0441A` light / `#E8845A` dark) — diamond/core badge
  - **Switch:** Maritime Petrol (`#0D5C75` light / `#58B9D6` dark) — square badge
  - **Access Point:** Deep Jade (`#0B6E5C` light / `#3ECBA9` dark) — circle badge
  - **Server:** Pewter Bronze (`#5E564E` light / `#A89F94` dark) — tall-rect badge *(replaces violet `#7048e8`)*
  - **Topology Rings:** Petrol-accent dashed frame (`--color-accent` + `--color-surface-accent`) *(replaces violet `#7048e8`/`bg-violet-50`)*
  - **Down Stairs (`MapView.tsx:614-615,636`):** Cool Slate-Petrol tint (`#DCE6EA` / `#0D5C75`) vs Up Stairs Warm Ochre tint (`#F2E4CE` / `#915400`) *(replaces violet `#d0bfff`/`#7048e8`)*
- **Basemap Harmonization (`src/basemap.ts`):** Replace cool-blue light tint (`COOL = [214, 228, 255]`, `basemap.ts:6`) with warm stone-vellum (`[239, 236, 229]`) and dark hue `222` (`basemap.ts:41`) with warm basalt hue `110` at saturation `0.06` so vector tiles sit seamlessly beneath the vellum/basalt UI chrome, and read map paint colors from `getComputedStyle(document.documentElement)` tokens (including Focus mode background `#F8F7F3` / `#121312` instead of hardcoded `#ffffff` at `MapView.tsx:527`).

---

## 7. Concrete Change Plan (Ranked P0 / P1 / P2)

### P0 — Structural & Functional Blockers
1. **Unify Tokens & Kill 3-Way Color Fracture** (`src/formwork/tokens.css`, `src/index.css`, `src/ui.ts`, `src/basemap.ts`):
   - Replace `--fw-*` with the "Vellum & Petrol" tokens; delete `--color-dash-*` (`index.css:13-26,180-193`) and the inverted Tailwind `slate-*`/`white` `.dark` hack (`index.css:97-179`); migrate `src/ui.ts`, `DevicePanel`, `EditorPanel`, `Toolbar`, `Hud`, `ReplayBar`, `Topology`, `MapView` to semantic `--color-*` tokens. Fixes broken dark mode on `ReplayBar`, `SimPanel`, and Focus Mode (`MapView.tsx:527`). Add `overflow-x: clip` on `html, body` (`index.css:82-83`) and update `index.html:8,12`.
2. **Fix Safe-Canvas Overlay Geometry & Landmarks on `/digital-twin`** (`src/pages/DigitalTwin.tsx`, `src/components/Toolbar.tsx`, `src/components/Hud.tsx`, `src/components/Ruler.tsx`, `src/components/ReplayBar.tsx`, `src/components/MapView.tsx`):
   - Replace nested `<main>` (`DigitalTwin.tsx:418`) with `<div>`; add `aria-label` on panel `<aside>` elements.
   - Introduce the `z-10` safe overlay container padded by `{ padLeft, padRight, topBarH }` and pass symmetric padding to `MapView` (`easeTo({ padding })`). Move Editor `Toolbar` to bottom-center CAD Dock inside safe canvas; replace full-width `Hud` with bottom-left Coordinate/Snap pill; offset `Ruler` to `padLeft`; mutually exclude `SimPanel` / `ReplayBar` / Follow banner inside safe canvas bottom-center.
3. **Consolidate Routes & Delete `/pemantauan`** (`src/App.tsx`, `src/shell/Shell.tsx`, `src/pages/Monitoring.tsx`, `src/pages/Overview.tsx`, `src/pages/Alarms.tsx`, `src/pages/Anomalies.tsx`, `src/pages/Devices.tsx`):
   - Migrate `/api/nms` hourly availability/RTT chart into `Overview.tsx`; migrate LibreNMS alerts into `/alarm?tab=librenms` and `/anomali` into `/alarm?tab=anomali` (redirect `/anomali` → `/alarm?tab=anomali`); migrate LibreNMS device-matching into `/perangkat` + add missing `Server` type filter (`Devices.tsx:62`); fix `Overview.tsx:278-286` 12-col grid balance; remove `Monitoring.tsx` (redirect `/pemantauan` → `/`).
4. **Fix Mobile Header Overflow & Decouple Map Modes from Shell Header** (`src/shell/Shell.tsx`, `src/pages/DigitalTwin.tsx`):
   - Remove `ReplaySwitch`, `SimSwitch`, `ViewSwitch` from `Shell` `actions`/`mobileActions` (`DigitalTwin.tsx:194`); mount them in the top-center floating Map Mode Pill inside the safe canvas (plus `"Edit peta"` CTA). Collapse `SyncNote` + `BadgeDot` + `Data dummy` + `ConnectionStatus` into one unified Header Status Popover Pill.
5. **Fix `Topology.tsx` Preview Collision & Legacy Top Strip** (`src/components/Topology.tsx`, `src/pages/MapPanel.tsx`):
   - Remove `pt-13` (`Topology.tsx:497`), add `preview?: boolean` prop used by `MapPanel.tsx:88` to suppress toolbar/search/legend inside the Overview card, remove duplicate search input (`Topology.tsx:455`), and route node clicks to the shared Right Inspector instead of `selDev` (`Topology.tsx:341`).

### P1 — High-Impact UX & Anti-Slop Polish
6. **Split Left Explorer/Structure vs Contextual Right Inspector Drawer** (`src/pages/DigitalTwin.tsx`, `src/components/DevicePanel.tsx`, `src/components/DeviceDetail.tsx`, `src/components/EditorPanel.tsx`, `src/components/MapView.tsx`):
   - View mode: Left panel shrinks to 2 tabs (`Jelajah | Analisis`), Right Inspector (`304px`) opens on device selection with one clear `"Buka halaman perangkat"` link (`/perangkat/:id`) and `"Edit di peta"`; simplify map popup (`MapView.tsx:729-749`) to avoid duplicate links.
   - Edit mode: Add 48px **Editor Context Bar** (Mode switch, Building picker, `Undo`/`Redo`, Collaborators, Sync, `Data & versi`, `?`, `Selesai`, `⋮` overflow containing destructive `Urungkan semua`); Left panel keeps 3 tabs (`Struktur | Daftar | Periksa`); Right Inspector hosts `SelectionInspector` without wiping Left tabs.
7. **Build Unified Canvas Control Rail & Layer Popover** (`src/components/MapView.tsx`, `src/components/FloorSwitcher.tsx`, `src/components/Insights.tsx`, `src/components/DevicePanel.tsx`):
   - Unify right-edge controls on `/digital-twin`: `FloorSwitcher` (with down-alarm badge + floor name tooltip — delete duplicate floor row in `DevicePanel.tsx:602-613`), Zoom `+`/`−`, Compass, Home, and Layer Popover (`Kabel`, `Label`, `Coverage WiFi` + wall dB slider, `Legenda`).
8. **Add Global Command Palette (`Ctrl+K`) & Unified `/` Filter** (`src/components/CommandPalette.tsx`, `src/shell/Shell.tsx`, `src/components/DevicePanel.tsx`):
   - Wire header trigger + `Ctrl+K`/`Cmd+K` across pages, devices, rooms, buildings, active alarms, and map actions; sync `/` filter to both Peta and Topologi.
9. **Consolidate Laporan Hub & Admin-Only Akses** (`src/pages/Laporan.tsx`, `src/shell/Shell.tsx`, `src/pages/Access.tsx`):
   - Add `Pusat Ekspor` tab to `/laporan` (PDF denah, Excel inventaris, Label QR, CSV kejadian); hide `/akses` in Shell rail for non-admins; add direct `/admin` CTA in `Access.tsx` header.
10. **Sweep All Hallmark Floor & A11y Violations** (across all touched files):
    - Replace all emojis (`👁`, `🍩`, `👍`, `🔒`, `⚠`, `⌨`) with Lucide SVG icons; strip violet tokens; remove tracked-caps labels (`MODE SIMULASI`, `PUTAR ULANG`, `DATA BASI`, `StatusBadge` tracking); flatten nested card-in-card panels to hairline dividers; remove `·`-joined meta strings and glued `→`/`↗` arrows; raise `<= 11px` labels to `>= 12px`; enforce `>= 44px` coarse-pointer hit targets; replace `window.confirm` (`Alarms.tsx:158`) with `confirmDialog`; add visible `<h1>` per page + Shell skip link.

### P2 — Discoverability & Finishing Craft
11. **Expose `/dinding` (Layar dinding) in Shell** (`src/shell/Shell.tsx`, `src/pages/Kiosk.tsx`): Add a clean rail utility link + command palette action for Kiosk mode; fix `DATA BASI` tracked caps in `Kiosk.tsx:27`.
12. **URL State Synchronization for Map & Tables** (`src/pages/DigitalTwin.tsx`, `src/pages/Devices.tsx`, `src/pages/Alarms.tsx`): Persist `?view=`, `?b=`, `?floor=`, `?node=`, `?tab=`, `?q=` cleanly via `history.replaceState` so reload/share preserves exact screen state.

---

## 8. Top 10 Actions in Execution Order

1. **Rewrite design tokens & basemap tinting** (`src/formwork/tokens.css`, `src/index.css`, `src/basemap.ts`, `index.html`) to the unified **"Vellum & Petrol"** light+dark system; delete `--color-dash-*` and the `.dark` Tailwind inversion hack.
2. **Refactor `src/shell/Shell.tsx`** to the 5-destination grouped rail (hide `/akses` for non-admins, remove `SyncNote`, add `/dinding` utility link, add skip link, unify Brand + header into Breadcrumb + `Ctrl+K` trigger + Unified Status Popover Pill + ThemeToggle).
3. **Add `src/components/CommandPalette.tsx`** (`Ctrl+K` / `Cmd+K`) indexing routes, devices, buildings/rooms, active alarms, and map actions.
4. **Re-architect `src/pages/DigitalTwin.tsx` overlay geometry**: remove nested `<main>`, introduce the `padLeft`/`padRight`/`topBarH` safe overlay container, move `ViewSwitch`/`SimSwitch`/`ReplaySwitch`/`Edit peta` onto the canvas top-center pill, and move `SimPanel`/`ReplayBar`/Follow into a single mutually exclusive bottom-center slot.
5. **Build the Dual-Dock Spatial Pattern (Left Explorer/Structure + Contextual Right Inspector)** across `DevicePanel.tsx`, `components/DeviceDetail.tsx`, `EditorPanel.tsx`, and `MapView.tsx` (simplify popup, add single `/perangkat/:id` link, add 48px Editor Context Bar separating `Selesai` from `Batal edit`).
6. **Move Editor `Toolbar` to Bottom-Center CAD Dock & shrink `Hud` + fix `Ruler` offset** (`Toolbar.tsx`, `Hud.tsx`, `Ruler.tsx`, `MapView.tsx`), fixing every left/right/top collision and dark-mode Focus canvas.
7. **Unify Canvas Control Rail & Layer Popover** (`MapView.tsx`, `FloorSwitcher.tsx`, `Insights.tsx`) — add `+`/`−` zoom + Layer Popover + down-alarm floor dots on full map, delete duplicate floor row in `DevicePanel.tsx`.
8. **Fix `Topology.tsx` & `MapPanel.tsx`** — remove `pt-13`, add `preview` mode for `MapPanel`, remove duplicate topology search box and floating `selDev` dialog, replace all violet styling with Petrol/Bronze tokens.
9. **Consolidate Pages (`/pemantauan`, `/anomali`, `/perangkat`, `/laporan`, `/`)** — merge `/api/nms` chart into `Overview.tsx` and balance its 12-col grid; merge `/anomali` + LibreNMS alerts into `/alarm` tabs; add `Server` filter + LibreNMS matching to `/perangkat`; add `Pusat Ekspor` tab to `/laporan`; retire `Monitoring.tsx`.
10. **Final Anti-Slop & A11y Pass** — purge all emoji icons, tracked-caps labels, card-in-card nesting, `·` meta strings, glued arrows, `< 12px` fonts, `window.confirm`, and `< 44px` touch targets; verify light + dark + 390px + 1280px + 1440px in browser.

---

## 9. Open Questions for the Owner

1. **Data-source honesty on Ringkasan (`/`):** Should Ringkasan switch KPIs, building health, and charts to **real `/api/status` + `/api/nms`** by default (keeping AI Anomalies & Throughput clearly gated/labeled only when `METRICS_SOURCE=dummy` or SNMP is configured), or must dummy prototype charts stay primary for thesis/demo presentations?
2. **Retiring `/pemantauan` & `/anomali` as top-level nav items:** Confirm redirecting `/pemantauan` → `/` and `/anomali` → `/alarm?tab=anomali` is acceptable (no thesis screenshots or bookmarks depend on `/pemantauan` staying a separate sidebar entry).
3. **Palette direction:** Confirm **"Vellum & Petrol"** (warm limestone paper + basalt dark + maritime petrol `#0D5C75`/`#58B9D6`, zero violet) fits Polines / NetTwin's desired identity, or if the owner prefers a cooler architectural grey ground with the same Petrol accent.
4. **Right Inspector vs Map Popup on click:** In View Mode, should clicking a map pin open **only** the Right Inspector Drawer (cleanest, zero clutter over the floorplan), or keep a minimal 1-line name+status callout pin on the map alongside the Right Inspector?
5. **User management (`/admin` vs `/akses`):** Is server-rendered `/admin` staying separate for security/simplicity, or should CRUD user forms move into `/akses` inside the SPA in a later phase?

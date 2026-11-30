# UI Overhaul Plan — Independent Art Direction (Second Opinion)

- **Planner ID:** `agy-bahar-neon-blind`
- **Lens:** Independent Art Direction (Hallmark custom direction + Formwork/dashboard discipline)
- **Target:** `/opt/campus-netmap-formwork` (`feat/formwork-dashboard`)
- **Mode:** Planning only. No source edited.

---

## 1. Visual Direction — **"Kartografi & Instrumen" (Mineral Stone + Oxide Teal)**

### Hallmark Picks (Custom Direction)
- **Idea:** Treat NetTwin Kampus not as a generic cool-blue SaaS dashboard, but as a **cartographic network instrument** — architectural floor-plan precision meets Swiss NOC telemetry.
- **Look:**
  - **Light ground:** Warm-neutral mineral limestone (`#F6F6F3` canvas, `#EFEFEA` rail/surface, `#E4E4DD` recessed control well) — eliminates sterile blue-white glare without falling into banned "beige/cream editorial paper".
  - **Dark ground:** Deep graphite-slate (`#111413` canvas, `#181C1B` elevated surface, `#222726` control well) with a +3% lightness elevation ladder (`paper-2` lighter than `paper`) and **zero drop shadows** on dark cards.
  - **Anchor hue:** **Oxide Teal (`OKLCH hue ~196°`)** — `#0D6874` (light) / `#4ABCC9` (dark). Replaces the default AI-SaaS cobalt blue (`#4766ca` / `#1a63f5`). Evokes fiber-optic glass and survey instruments, separates cleanly from red/ochre/emerald status markers, and stays legible over MapLibre building polygons.
  - **60-30-10 budget:** 60% neutral stone/graphite canvas, 30% structural hairlines + secondary surface, 10% semantic status & single Oxide Teal active signal. Solid primary CTAs stay high-contrast ink (`--fw-fg` bg + `--fw-bg` text), reserving `--fw-accent` for focus rings, active nav icons, links, and primary chart series.
- **Posture:** `light+dark` dual-mode parity (no `.dark` color-inversion hacks).
- **Signature:** The **live campus floor-plan twin** (`MapPanel` / `DigitalTwin`) framed cleanly inside 1px architectural hairlines, paired with tabular telemetry strips where status is always dual-encoded (color + geometric shape/icon) for color-blind operators and NOC wall screens.
- **Copy:** Keep 100% Indonesian, sentence case, zero all-caps tracked eyebrows, zero emoji icons, zero em-dash filler.

---

## 2. Complete Palette Mapped to `--fw-*` (`src/formwork/tokens.css`)

All legacy `--color-dash-*` (`src/index.css:13-26, 180-193`), `--color-slate-*` inversion (`src/index.css:98-108`), `--color-primary-*` (`src/index.css:42-52`), and `--status-*` (`src/index.css:68-80, 198-210`) must be **deleted** and unified onto `--fw-*` exposed via `@theme inline`.

### Core & Semantic Token Map

| Token (`src/formwork/tokens.css`) | Light Hex | Dark Hex | Role |
|---|---|---|---|
| `--fw-bg` | `#F6F6F3` | `#111413` | Primary page & card canvas |
| `--fw-surface` | `#EFEFEA` | `#181C1B` | Sidebar rail, subtle wells, table hover |
| `--fw-surface-2` | `#E4E4DD` | `#222726` | Segmented tracks, active nav pill, meter track |
| `--fw-glass` | `#F6F6F3D9` | `#111413D9` | Sticky header `.glass-bar` (only frosted layer) |
| `--fw-fg` | `#161817` | `#ECEEEB` | Primary text, figures, solid CTA fill |
| `--fw-muted` | `#4D524F` | `#A6ADA9` | Secondary labels, subtitles, table headers |
| `--fw-subtle` | `#606662` | `#8A928E` | Axis ticks, timestamps, tertiary notes |
| `--fw-neutral` | `#7A807C` | `#6A726E` | Unmonitored dots, neutral meter fill |
| `--fw-border` | `#D4D5CE` | `#2B312F` | 1px structural hairlines & table dividers |
| `--fw-border-strong` | `#AEB1A9` | `#434B48` | Input hover, crosshairs, dashed badges |
| `--fw-accent` | `#0D6874` | `#4ABCC9` | Links, focus ring, active icon, chart series 1 |
| `--fw-accent-fg` *(new)* | `#FFFFFF` | `#0E1413` | Text on solid `--fw-accent` fill |
| `--fw-success` | `#0E7546` | `#4DC48A` | Online / UP / SLA met |
| `--fw-warning` | `#945300` | `#E3A43B` | Degraded / warning / anomaly >= 0.80 / port tight |
| `--fw-error` | `#C0262C` | `#F2726E` | Down / critical / SPOF / port overflow |
| `--fw-error-fg` *(new)* | `#FFFFFF` | `#140C0C` | Text on solid `--fw-error` fill (alarm badge, Kiosk) |
| `--fw-surface-accent` | `#0D68741C` | `#4ABCC928` | Accent chip/row tint (comp `#DCE6E5` / `#1A2F30`) |
| `--fw-surface-success` | `#0E75461C` | `#4DC48A28` | Success badge tint (comp `#DCE8E0` / `#1B3026`) |
| `--fw-surface-warning` | `#9453001A` | `#E3A43B28` | Warning badge/SLA row tint (comp `#ECE6DA` / `#332B19`) |
| `--fw-surface-error` | `#C0262C1C` | `#F2726E28` | Error badge/alert tint (comp `#F0DFDD` / `#352322`) |

### Chart Series 1–5 & Device-Type Tokens (Color-Blind Safe)

| Token | Light Hex | Dark Hex | Dash / Shape Pairing | Usage |
|---|---|---|---|---|
| `--fw-chart-1` | `#0D6874` | `#4ABCC9` | Solid `none` / Circle | Inbound throughput, primary metric, **Switch** |
| `--fw-chart-2` | `#B34D24` | `#E8855D` | Dashed `4 3` / Diamond | Outbound throughput, **Router**, Fiber cable |
| `--fw-chart-3` | `#564799` | `#A395E6` | Dotted `2 3` / Square | **Server**, Ring topology highlight |
| `--fw-chart-4` | `#4D6E1E` | `#9BC25B` | Dash-dot `6 2 2 2` / Triangle | **Access Point**, secondary series |
| `--fw-chart-5` | `#56606B` | `#96A1AC` | Thin `1px` solid | Baseline reference, UTP cable |

### Verified WCAG 2.1 Contrast Ratios (Exact Math)

| Foreground Token | Light on `bg` (`#F6F6F3`) | Light on `surface` (`#EFEFEA`) | Light on own tint | Dark on `bg` (`#111413`) | Dark on `surface` (`#181C1B`) | Dark on own tint |
|---|---|---|---|---|---|---|
| `--fw-fg` | **16.48:1** (AAA) | **15.47:1** (AAA) | — | **15.88:1** (AAA) | **14.74:1** (AAA) | — |
| `--fw-muted` | **7.36:1** (AAA) | **6.91:1** (AA+) | — | **8.09:1** (AAA) | **7.51:1** (AAA) | — |
| `--fw-subtle` | **5.43:1** (AA) | **5.09:1** (AA) | — | **5.81:1** (AA) | **5.39:1** (AA) | — |
| `--fw-accent` | **5.97:1** (AA) | **5.60:1** (AA) | **5.08:1** (AA) | **8.23:1** (AAA) | **7.64:1** (AAA) | **6.25:1** (AA) |
| `--fw-success` | **5.31:1** (AA) | **4.99:1** (AA) | **4.56:1** (AA) | **8.45:1** (AAA) | **7.85:1** (AAA) | **6.40:1** (AA) |
| `--fw-warning` | **5.51:1** (AA) | **5.17:1** (AA) | **4.78:1** (AA) | **8.51:1** (AAA) | **7.90:1** (AAA) | **6.42:1** (AA) |
| `--fw-error` | **5.46:1** (AA) | **5.12:1** (AA) | **4.59:1** (AA) | **6.54:1** (AA) | **6.07:1** (AA) | **5.24:1** (AA) |
| `--fw-accent-fg` on `accent` | **6.46:1** (AA) | — | — | **8.23:1** (AAA) | — | — |
| `--fw-error-fg` on `error` | **5.86:1** (AA) | — | — | **6.54:1** (AA) | — | — |

### Color-Blind & Map Legibility Rules
1. **Deuteranopia / Protanopia safety:** Success (`#0E7546` cool pine) vs Warning (`#945300` burnt ochre) vs Error (`#C0262C` vermilion) are separated in both lightness and blue-yellow axis, and **never** rely on hue alone:
   - Map/Topology: `UP` = solid fill, `WARNING` = amber halo + triangle/diagonal badge, `DOWN` = double outer crimson ring + `X` / `DOWN` text pill.
   - `Dot` in `src/formwork/ui.tsx:30`: upgrade from identical 8px circles to shape-coded status (`rounded-full` for success, `rotate-45 rounded-[1px]` diamond for warning, `rounded-[2px]` square or ring for error, hollow ring for neutral).
2. **Router vs Error separation on MapLibre:** Current `MapView.tsx:66` uses `#d9480f` (red-orange) for routers while DOWN halo is red (`#dc2626`) — visually ambiguous. New Router token (`#B34D24` / `#E8855D` terracotta) pairs with a distinct geometric marker (hexagon/square) while DOWN adds a pulsing-free high-contrast double halo (`#C0262C` / `#F2726E` with `#F6F6F3`/`#111413` cutout ring).

---

## 3. Typography Pairing

Current setup uses `Plus Jakarta Sans Variable` (`src/index.css:8`, `src/main.tsx:4`) for everything — a soft, wide consumer-fintech geometric sans that feels mushy in dense NOC tables and indistinguishable from generic templates.

### Proposed Self-Hosted Pairing (`@fontsource-variable/*`, offline-safe, full `latin-ext`)
| Role | Package & Family | Token | Weight & Tracking |
|---|---|---|---|
| **Display, Page Titles, KPI Figures** | `@fontsource-variable/instrument-sans` (`"Instrument Sans Variable"`) | `--font-display` | `600` (titles, `-0.015em`), `700` (figures `26px/32px`, `-0.025em`, `tabular-nums`) |
| **UI Body, Nav, Tables, Forms** | `@fontsource-variable/ibm-plex-sans` (`"IBM Plex Sans Variable"`) | `--font-sans` | Light: `450` body / `500` labels; Dark: `400` body / `450` labels (optical anti-bloom per Hallmark `dark-mode.md`) |
| **IP, MAC, VLAN, Timestamps, Ports** | `@fontsource-variable/geist-mono` (keep installed, zero bundle delta) or `@fontsource/ibm-plex-mono` | `--font-mono` | `400`–`500`, `tabular-nums`, `0.01em` |

**Concrete adjustments:**
- Bump `--text-body` from `13px/20px` (`src/formwork/tokens.css:16-17`) to `13.5px/20px` (or `14px/20px` for prose/empty states, `13px/18px` inside dense tables) so Indonesian multi-word labels stay airy without wrapping awkwardly.
- Add `font-variant-numeric: tabular-nums` globally on `table`, `time`, and `.text-value`.
- Enforce `overflow-x: clip` on `html, body` (`src/index.css:82`) per Hallmark Floor #4.

---

## 4. Critique: Top 10 Slop & Taste Problems (with `file:line`)

### 1. [P0] Three Competing Color Systems + `.dark` Inversion Hack
- **Where:** `src/formwork/tokens.css:54-101` (`--fw-*`), `src/index.css:13-26, 180-193` (`--color-dash-*`), `src/index.css:29-52, 95-211` (`--color-slate-*`, `--color-primary-*`, `--status-*`, plus `--color-white: #111316` at line 97), and `src/ui.ts:16-78` (raw `bg-white`, `border-slate-300`, `bg-primary-600`).
- **Why it breaks UI/taste:** Navigating from Ringkasan (`--fw-*`) to Pemantauan (`bg-dash-*`) to Digital Twin (`bg-white` + `slate-*` + `primary-*`) shifts surface tones, border contrast, button heights, and focus rings mid-session. The `.dark { --color-white: #111316 }` inversion hack (`src/index.css:97`) requires brittle `.dark .text-white` and `.dark .on-ink` escape hatches (`src/index.css:217-224`).
- **Fix:** Delete `--color-dash-*`, `--status-*`, and the `.dark` Tailwind palette inversion block in `src/index.css`. Migrate `Monitoring.tsx`, `ui.ts`, `StatusBadge.tsx`, `Toast.tsx`, `DigitalTwin.tsx`, and `DevicePanel.tsx` to `--color-*` mapped 1:1 from `--fw-*`.

### 2. [P0] Broken Dark-Mode Contrast on Solid Status Badges & Hardcoded Light-Only Banners
- **Where:** `src/shell/Shell.tsx:52` (`bg-(--color-error) ... text-white`), `src/pages/Kiosk.tsx:27` (`bg-(--color-error) ... text-white`), `src/pages/DigitalTwin.tsx:139,152,170` (`bg-amber-50 text-amber-950`, `bg-sky-50 text-sky-900`), `src/components/ReplayBar.tsx:67` (`border-sky-600 bg-sky-50 text-sky-950`).
- **Why it breaks UI/taste:** In `.dark`, `--fw-error` is `#f97772` — putting `text-white` on it yields **2.6:1 contrast (WCAG FAIL)** on the nav alarm counter and Kiosk `DATA BASI` alert! Meanwhile, `SimPanel` and `ReplayBar` use raw `amber-50`/`sky-50` (`sky-*` is not even inverted in `src/index.css:95-211`!), blinding dark-mode operators with bright pastel bars over a dark map.
- **Fix:** Introduce `--fw-error-fg` and `--fw-accent-fg` for solid badges. Restyle `SimPanel` (`DigitalTwin.tsx:170`) and `ReplayBar` (`ReplayBar.tsx:67`) with `--color-surface-warning` / `--color-surface-accent` + `--color-bg` backing and `--color-fg` text.

### 3. [P0] Hardcoded Legacy Hex & Un-tokenized Map/Topology Chrome
- **Where:** `src/components/Topology.tsx:28,30,33,48,71,90-96` (`#d9480f`, `#1971c2`, `#7048e8`, `#1a63f5`, `#e03131`, `#f59f00`, `bg-violet-50/40`), `src/components/MapView.tsx:37,66` (`#090a0d`, `#d9480f`, `#1971c2`, `#2f9e44`, `#7048e8`), `src/components/editor/SelectionInspector.tsx:83` (`style={{ color: '#e03131' }}`), `index.html:8` (`#1a63f5`).
- **Why it breaks UI/taste:** Violates Hallmark Floor #1 (no literal colors past the token block). Topology selection rings (`#1a63f5`) and ring frames (`violet-300`/`violet-50`) clash with the Formwork palette and break dark-mode harmony.
- **Fix:** Export a small `readTokens()` helper reading `getComputedStyle(document.documentElement)` on theme change for MapLibre/ReactFlow canvas layers, sourced from `--fw-chart-1..5`, `--fw-accent`, `--fw-error`, `--fw-warning`, `--fw-success`.

### 4. [P0] Massive Component Duplication in `Monitoring.tsx` (Drift from Formwork)
- **Where:** `src/pages/Monitoring.tsx:36-120, 228-360` — reimplements `Card`, `CardHead`, `Spark`, `Stat`, `HourChart`, `btnOutline`, and segmented toggle using `dash-*` tokens instead of `src/formwork/ui.tsx` and `AreaChart.tsx`.
- **Why it breaks UI/taste:** `Monitoring.tsx` has different padding, different sparkline stroke (`1.5px` accent vs `1.2px` fg), mouse-only chart hover (no keyboard focus on `HourChart` `rect`s at line 109 — a11y regression vs `AreaChart.tsx:79`), and `rounded-full` status pills (`line 210`) vs `rounded-chip` everywhere else.
- **Fix:** Replace `Monitoring.tsx` local primitives with `Card`, `StatStrip`, `Segmented`, `BadgeDot`, `AreaChart` (add optional null-gap support to `AreaChart.tsx`), and `outlineBtn`. Cuts ~150 lines of duplicate UI code.

### 5. [P1] Emoji & Unicode Glyphs Used as UI Icons
- **Where:** `src/pages/DigitalTwin.tsx:430` (`👁 Menonton`), `src/pages/Devices.tsx:24` (`⚠`), `src/components/inspectors.tsx:180` (`⚠`), `src/components/PortGrid.tsx:30` (`⚠`), `src/components/editor/SelectionInspector.tsx:81,83` (`⚠`), `src/pages/Monitoring.tsx:380,414` (`semua ↗`, `Buka LibreNMS ↗` — arrows glued to link text).
- **Why it breaks UI/taste:** Explicit ban in `BRIEF.md` and Hallmark Floor #10 & #11. Emoji render inconsistently across Linux/Windows/macOS NOC displays and look amateurish beside `lucide-react` strokes.
- **Fix:** Replace `👁` with `<Eye className="size-3.5" aria-hidden />`, `⚠` with `<AlertTriangle className="size-3.5" aria-hidden />`, and `↗` with `<ArrowUpRight className="size-3.5" aria-hidden />`.

### 6. [P1] Glassmorphism & Heavy Shadows Overused on Non-Header Floating Chrome
- **Where:** `src/ui.ts:27-28` (`mapBtn` and `floating` with `bg-white/95 shadow-lg backdrop-blur`), `src/components/Hud.tsx:38` (`bg-ink/90 shadow-lg backdrop-blur`), `src/components/ui/Toast.tsx:62` (`shadow-lg backdrop-blur`), `src/pages/DigitalTwin.tsx:345,430` (`shadow-lg`, `backdrop-blur`), `src/components/Toolbar.tsx:156` (`rounded-2xl ... shadow-2xl backdrop:backdrop-blur-sm`).
- **Why it breaks UI/taste:** Heavy `shadow-lg`/`shadow-2xl` + stacked `backdrop-blur` over WebGL MapLibre tiles causes compositor jank, muddy contrast in dark mode (drop shadows on dark read as glow), and violates the Formwork rule restricting `.glass-bar` to the sticky header.
- **Fix:** Keep blur strictly on `.glass-bar` (`Shell.tsx:148`). On floating map panels/toasts/dialogs, use solid `bg-(--color-bg)` + `border-(--color-border-strong)` + light-only subtle `shadow-sm` (and `0` drop shadow in `.dark`, using a 1px inset hairline).

### 7. [P1] Inconsistent Radius Ladder & Banned `rounded-2xl` / `rounded-full` Mix
- **Where:** `src/pages/Kiosk.tsx:55,144` (`rounded-2xl`), `src/components/Topology.tsx:90,93` (`rounded-2xl`), `src/components/Toolbar.tsx:156` (`rounded-2xl`), `src/components/ui/StatusBadge.tsx:36` (`rounded-full`), `src/pages/DigitalTwin.tsx:356,425` (`rounded-full` DOWN badge vs `rounded-chip` in `Shell.tsx:52`), `src/pages/Overview.tsx:279` (`MapPanel` uses `rounded-chip` 6px inside `rounded-card` 14px with `p-5` 20px — concentric formula `max(4, 14 - 20)` = `4px`, fine, but `DigitalTwin.tsx:345` nests `rounded-card` inside `rounded-card`!).
- **Why it breaks UI/taste:** Breaks visual discipline — every page feels stitched from a different library.
- **Fix:** Enforce one strict concentric radius ladder across all pages: `rounded-chip` (6px) for badges/tags, `rounded-ctl` (8px) for buttons/inputs/segmented, `rounded-card` (12px — tighten from 14px for sharper instrument feel) for panels/cards/modals, `rounded-frame` (16px) only for outer Kiosk wall tiles. Zero `rounded-2xl`; reserve `rounded-full` strictly for avatars and circular status dots.

### 8. [P1] All-Caps Tracked Badges, Middle-Dot Meta Strings, and Raw Font Weights
- **Where:** `src/pages/DigitalTwin.tsx:171,173` (`MODE SIMULASI` with `tracking-wide`, plus `·` joined meta string), `src/pages/DigitalTwin.tsx:336,338` (`Editor peta · ...`), `src/components/ui/StatusBadge.tsx:7-10,36` (`UP`/`DOWN`/`WARN` with `tracking-wide`), `src/pages/Alarms.tsx:153` (`· {name(w)}`), `src/components/Topology.tsx:77,79,94-95` (`DOWN`, `⟳ Ring · 4`), `src/pages/Kiosk.tsx:27,29,56,75,83,131` (raw `font-bold`).
- **Why it breaks UI/taste:** Violates Hallmark Floor #9 & #10 and `anti-slop-formwork` Pillar 6 (no tracked caps, no middle-dot strings, no raw `font-bold` / `<b>` outside weight tokens).
- **Fix:** Convert status labels to crisp Indonesian sentence case (`Aktif`, `Mati`, `Peringatan`, `Mode simulasi`) without tracking. Replace `·` separators with clean flex gap (`gap-2`) or commas. Use `font-title` / `font-figure` tokens everywhere.

### 9. [P2] Dense Filter Overload & Unbalanced Bottom Row on `Overview` and `Devices`
- **Where:** `src/pages/Overview.tsx:278-286` (7 cards in a 12-col grid ending with a lonely `Capacity` `lg:col-span-4` orphan on the last row leaving 8 empty columns!), `src/pages/Devices.tsx:60-68` (3 separate `Segmented` controls + search input crammed into one wrapping flex row inside an 8-col card, causing awkward multi-line wrap on 1280px desktops).
- **Why it breaks UI/taste:** Orphaned grid cell on `Overview` makes the bottom of the primary landing page look unfinished; 3 segmented controls in `Devices` create visual noise and push the table below the fold.
- **Fix:**
  - `Overview.tsx:278-286`: Pair `Capacity` with `Links` in the right 4-col stack beside `ThroughputCard` (or put `Events` + `Capacity` in a clean 6/6 row) so every 12-col row closes flush.
  - `Devices.tsx:60-68`: Keep status filter as `Segmented`, convert device-type and port-capacity filters to compact inline `<select>` or toggle chips on a single 32px toolbar row.

### 10. [P2] Weak Focus/Empty/Loading Consistency & Native `confirm()`
- **Where:** `src/pages/Alarms.tsx:158` (uses browser-native `confirm(...)` instead of existing `ConfirmHost`!), `src/pages/Overview.tsx:190` & `src/pages/Devices.tsx:64` (search inputs use `outline-none` inside `focus-within:outline-2`, whereas `Monitoring.tsx:285` uses `focus-within:ring-2 ring-primary-500/30`), `src/pages/DeviceDetail.tsx:147` (raw `h-40 animate-pulse` box instead of structured skeleton), `src/shell/Shell.tsx:135` (`font-body` weight applied at root `div` makes every paragraph default to `500` medium weight instead of readable `400/450`).
- **Why it breaks UI/taste:** Native `confirm()` jars out of dark mode and ignores the app's own `ConfirmDialog` (`src/components/ui/ConfirmDialog.tsx`); root `font-body` (500) flattens typographic hierarchy between body text (500) and titles (600) — only 100 weight delta!
- **Fix:** Wire `Alarms.tsx:158` to `ConfirmDialog` (mount `ConfirmHost` in `Shell` or `App`), standardize all inputs on one `.field` primitive using `--color-accent` focus ring, and drop `--font-weight-body` to `400` (light) / `400` (dark) with `--font-weight-title: 600` for clear hierarchy.

---

## 5. Top 10 Actions in Execution Order

1. **[P0] Replace palette & tokens in `src/formwork/tokens.css`** — implement the Mineral Stone + Oxide Teal light/dark `--fw-*` tokens, add `--fw-accent-fg`, `--fw-error-fg`, `--fw-chart-3..5`, tighten `--radius-card: 12px`, and set `--font-weight-body: 400` (light) / `400` (dark, `font-weight` optical step).
2. **[P0] Purge legacy token systems in `src/index.css` & `index.html`** — delete `--color-dash-*`, `--status-*`, and the `.dark` Tailwind color-inversion block (`src/index.css:95-211`); add `overflow-x: clip` on `html, body`; update `<meta name="theme-color">` in `index.html:8` to `#0D6874`.
3. **[P0] Install & wire `Instrument Sans Variable` + `IBM Plex Sans Variable`** — add `@fontsource-variable/instrument-sans` and `@fontsource-variable/ibm-plex-sans` in `package.json` and `src/main.tsx`; bind `--font-display`, `--font-sans`, `--font-mono` in `src/index.css` and `src/formwork/tokens.css`.
4. **[P0] Fix dark-mode contrast failures on solid badges & map overlays** — update `Shell.tsx:52`, `Kiosk.tsx:27`, `DigitalTwin.tsx:139,152,170`, and `ReplayBar.tsx:67` to use `--color-error-fg`, `--color-surface-warning`, and `--color-surface-accent`.
5. **[P0] Consolidate `src/ui.ts`, `StatusBadge.tsx`, and `Toast.tsx` onto `--color-*` tokens** — remove all `bg-white`, `slate-*`, `primary-*`, `backdrop-blur`, and `shadow-lg` from shared primitives; add shape-coded `Dot` in `src/formwork/ui.tsx:30`.
6. **[P0] Refactor `src/pages/Monitoring.tsx` onto Formwork components** — remove local `Stat`, `Spark`, `CardHead`, `HourChart`, and `dash-*` classes; extend `src/formwork/AreaChart.tsx` to support null-gap series and reuse it.
7. **[P1] Tokenize MapLibre & ReactFlow colors** — create a small token reader (`src/formwork/canvasTokens.ts`) feeding `MapView.tsx` and `Topology.tsx` from `--fw-chart-1..5` and semantic status tokens; separate Router color/shape from Error red.
8. **[P1] Strip all emoji icons, glued arrows, `rounded-2xl`, and tracked all-caps** — clean `DigitalTwin.tsx`, `Devices.tsx`, `PortGrid.tsx`, `inspectors.tsx`, `SelectionInspector.tsx`, `Topology.tsx`, `Toolbar.tsx`, and `Kiosk.tsx`.
9. **[P2] Fix layout balance on `Overview.tsx` and filter bar on `Devices.tsx`** — eliminate the 4-col orphan `Capacity` card at `Overview.tsx:285` and collapse the 3-segmented filter pile at `Devices.tsx:60-68` into one clean toolbar row.
10. **[P2] Unify `ConfirmDialog` & input focus rings** — replace native `confirm()` in `Alarms.tsx:158` with `ConfirmDialog`, mount `ConfirmHost` at app shell level, and standardize all search/form fields.

---

## 6. Open Questions for the Owner

1. **Accent direction:** Are you happy moving away from cobalt blue (`#4766ca`) to **Oxide Teal (`#0D6874` / `#4ABCC9`)**, or do you have a Polines institutional anchor color you want to lock?
2. **Font bundle budget:** Adding `@fontsource-variable/instrument-sans` + `@fontsource-variable/ibm-plex-sans` (and removing `plus-jakarta-sans`) adds ~120 KB gzipped to self-hosted assets. Confirm this is fine for offline/LAN deployment (or if you prefer a single-family `IBM Plex Sans` + `IBM Plex Mono` pairing to stay leaner).
3. **Kiosk wall display (`/dinding`):** Should `/dinding` keep its forced-dark high-contrast wall typography at `3xl–5xl`, or also support an optional light mode for sunlit rooms?
4. **Data source overlap (`Overview` vs `Monitoring`):** Both pages show KPIs, device tables, building status, and recent events using different APIs (`/api/metrics` vs `/api/status` + `/api/nms`). During the overhaul, should their visual structure stay distinct or should we align them as a unified two-level workflow?

# UI/UX Overhaul Plan — NetTwin Kampus (`agy-bahar-hydrogen-blind`)

**Lens:** Independent Art Direction (Second Opinion) · **Target:** `feat/formwork-dashboard` (`/opt/campus-netmap-formwork`)  
**Scope:** Planning only. Zero source edits, zero builds, Indonesian UI copy preserved.

---

## 1. Visual Direction: "Surveyor's Bench" (Meja Ukur Kartografi)

NetTwin Kampus is not a generic B2B SaaS analytics tool; it is a **physical campus telemetry & cartographic instrument** (MapLibre floorplans + LibreNMS/probe health + @xyflow logical topology). The current UI borrows generic SaaS indigo (`#4766ca` / `--color-primary-*`) and stitches together three incompatible styling systems.

**Art Direction Thesis:**
- **Reference World:** Architectural drafting tables, Fluke/Tektronix field instruments, and Swiss topographic maps.
- **Light Mode ("Drafting Vellum"):** Warm alabaster paper (`#F6F5F1`) and stone-tinted surfaces (`#ECEAE3`, `#E2DFD6`) instead of sterile hospital-blue `#f9fafc`. Crisp charcoal ink (`#16191D`) with hairline `1px` rules (`#D3CFC5`) instead of soft drop shadows.
- **Dark Mode ("Instrument Chassis"):** Deep slate-obsidian (`#0C0F12`) and machined graphite (`#14181D`, `#1E242B`)—never `#000000`—calibrated for NOC wall displays (`/dinding`) and low-light engineering work without neon bleed.
- **Single Primary Accent ("Prussian Telemetry Teal"):** `#0D5C75` (light) / `#4DB6D6` (dark). Replaces generic SaaS indigo (`#4766ca`), `#1a63f5`, and `#1f5eff` everywhere. Completely decoupled from status hues (red/amber/green) so interactive focus, active routes, and primary data series never collide with alarm states.
- **Restrained Surfaces & Shape:** Kill `rounded-2xl` bloat, `backdrop-blur` on non-floating panels, and `shadow-lg` on static cards. Concentric cornering (`6px` chip → `8px` control → `10px` note → `14px` card) with hairline borders as the primary structural separator.

---

## 2. Type Pairing

**Primary Recommendation (Art Direction Upgrade):**
- **UI & Headings:** `IBM Plex Sans` (weights `500` body, `600` title, `700` figure) — engineered for technical instruments and dense telemetry tables; crisp vertical proportions, unambiguous `1`/`l`/`I` and `0`/`O` glyphs, and full Indonesian diacritic support.
- **Telemetry, IP, MAC, Timestamps:** `IBM Plex Mono` (or retain `Geist Mono Variable` already in `package.json:17`) with `font-variant-numeric: tabular-nums` enforced on all KPI values, latencies, percentages, and table columns.

**Zero-Bundle Fallback (If keeping existing `@fontsource-variable` packages):**
- Retain `Plus Jakarta Sans Variable` (`package.json:18`) + `Geist Mono Variable` (`package.json:17`), **but** ban ad-hoc `text-[15px]`/`text-xs` overrides (`src/pages/Monitoring.tsx:38-40`) and enforce the Formwork type scale (`--text-micro` 11px, `--text-caption` 12px, `--text-body` 13px, `--text-title` 15px, `--text-value` 26px) across every page.

---

## 3. Complete Palette & `--fw-*` Token Mapping (`src/formwork/tokens.css`)

### 3.1 Token Values (Light `:root` & Dark `.dark`)

| Token (`src/formwork/tokens.css`) | Role | Light (`:root`) | Dark (`.dark`) |
| --- | --- | --- | --- |
| `--fw-bg` | Primary canvas / card ground | `#F6F5F1` | `#0C0F12` |
| `--fw-surface` | Sidebar rail, secondary panels | `#ECEAE3` | `#14181D` |
| `--fw-surface-2` | Hover, segmented track, nested row | `#E2DFD6` | `#1E242B` |
| `--fw-glass` | Sticky `.glass-bar` (82% alpha) | `#F6F5F1D1` | `#0C0F12D1` |
| `--fw-fg` | Primary ink, solid CTA fill | `#16191D` | `#EEF0F2` |
| `--fw-muted` | Secondary labels, table headers | `#525860` | `#9DA5B0` |
| `--fw-subtle` | Axis ticks, timestamps, hints | `#646A73` | `#828B96` |
| `--fw-neutral` | Unmonitored / inactive / baseline | `#7E848C` | `#636C77` |
| `--fw-border` | Hairline `1px` dividers & card edges | `#D3CFC5` | `#262C34` |
| `--fw-border-strong` | Input borders, active hover edges | `#B8B3A7` | `#3A424D` |
| `--fw-accent` | Prussian Teal (focus, links, series 1) | `#0D5C75` | `#4DB6D6` |
| `--fw-surface-accent` | Tinted accent surface (12% / 16%) | `#0D5C751F` | `#4DB6D629` |
| `--fw-success` | Pine Emerald (UP / Normal) | `#146C43` | `#47C486` |
| `--fw-surface-success` | Tinted success badge/row | `#146C431C` | `#47C48624` |
| `--fw-warning` | Ochre Amber (Degraded / Sim / Warn) | `#945200` | `#E6A23C` |
| `--fw-surface-warning` | Tinted warning badge/row | `#9452001F` | `#E6A23C24` |
| `--fw-error` | Crimson Brick (DOWN / Critical) | `#B42318` | `#F06A60` |
| `--fw-surface-error` | Tinted error badge/banner | `#B423181C` | `#F06A6024` |
| `--fw-chart-1` *(alias `--fw-accent`)* | Series 1 (Inbound / Primary) | `#0D5C75` | `#4DB6D6` |
| `--fw-chart-2` | Series 2 (Outbound / Copper) | `#A64317` | `#E8885A` |
| `--fw-chart-3` | Series 3 (Pine Emerald) | `#146C43` | `#47C486` |
| `--fw-chart-4` | Series 4 (Ochre Gold) | `#945200` | `#E6A23C` |
| `--fw-chart-5` | Series 5 (Muted Slate Plum) | `#614E7A` | `#A792C4` |

> **Migration note:** Expose `--color-chart-3`, `--color-chart-4`, `--color-chart-5` in `@theme inline` (`src/formwork/tokens.css:30-52`) and delete the redundant `--color-dash-*` block in `src/index.css:13-26, 180-193`.

### 3.2 WCAG AA Contrast Ratios (Computed)

| Foreground Token | Light on `--fw-bg` (`#F6F5F1`) | Light on `--fw-surface` (`#ECEAE3`) | Dark on `--fw-bg` (`#0C0F12`) | Dark on `--fw-surface` (`#14181D`) | WCAG AA (`>= 4.5:1`) |
| --- | --- | --- | --- | --- | --- |
| `--fw-fg` | **16.16:1** | **14.65:1** | **16.82:1** | **15.60:1** | Pass (AAA) |
| `--fw-muted` | **6.58:1** | **5.97:1** | **7.73:1** | **7.17:1** | Pass |
| `--fw-subtle` | **5.00:1** | **4.53:1** | **5.57:1** | **5.16:1** | Pass |
| `--fw-accent` | **6.86:1** | **6.22:1** | **8.22:1** | **7.62:1** | Pass |
| `--fw-success` | **5.91:1** | **5.36:1** | **8.70:1** | **8.07:1** | Pass |
| `--fw-warning` | **5.55:1** | **5.03:1** | **8.78:1** | **8.15:1** | Pass |
| `--fw-error` | **6.03:1** | **5.46:1** | **6.35:1** | **5.89:1** | Pass |

### 3.3 Color-Blind & Map Legibility Strategy
- **Deuteranopia / Protanopia Safety:** `--fw-success` (`#146C43` / `#47C486`) leans cool pine-teal; `--fw-warning` (`#945200` / `#E6A23C`) sits at high yellow-ochre luminance; `--fw-error` (`#B42318` / `#F06A60`) sits at deep crimson. Never rely on hue alone: pair status with shape (`Dot square` vs `circle`, `StatusBadge` icons, dashed vs solid strokes in `AreaChart.tsx:7`, and `Topology.tsx` edge labels).
- **MapLibre (`src/components/MapView.tsx:126-127`):** Update building fill/line expressions to harmonize with the vellum/obsidian palette and reserve high-chroma crimson (`#B42318` / `#F06A60`) strictly for `down` alerts so faulted buildings pop off the muted basemap immediately.

---

## 4. Critique: Top 10 Slop & Taste Problems in Current UI

1. **[P0] Three Incompatible Styling Systems in One App**  
   `src/formwork/tokens.css:54-101` defines `--fw-*` / `--color-*`; `src/index.css:13-26, 180-193` defines a duplicate `--color-dash-*` palette; `src/ui.ts:14-89` and `src/index.css:29-80` use raw `--color-slate-*`, `--color-primary-*`, and `--status-*`. Result: `Monitoring.tsx` looks and behaves differently from `Overview.tsx`, and dark mode requires brittle CSS overrides (`src/index.css:215-224`).

2. **[P0] Hardcoded `bg-white` & `slate-*` Breaking Dark Mode Parity**  
   `src/pages/DigitalTwin.tsx:290, 345, 349, 360, 421`, `src/components/Topology.tsx:94, 132, 337, 473, 497`, `src/components/DeviceDetail.tsx:134, 163`, and `src/ui.ts:17-38` hardcode `bg-white` and `slate-*`. In dark mode, `src/index.css:97` hacks `--color-white: #111316` globally, which then forces `.dark .on-ink` (`src/index.css:220-224`) to re-override `--color-white: #fff`.

3. **[P0] Raw Hex Literals Scattered Across Map, Topology, and Forms**  
   `src/components/MapView.tsx:66, 126-127, 270, 527, 544-546`, `src/components/Topology.tsx:28, 30, 33, 48, 123, 337, 487`, `src/components/inspectors.tsx:37`, `src/collab.ts:43`, and `index.html:8` (`#1a63f5`) bypass tokens completely. Changing the palette today leaves dozens of mismatched blues, oranges, and violets.

4. **[P1] Generic SaaS Indigo + Purple/Violet Glows**  
   `src/formwork/tokens.css:65` (`#4766ca`), `src/index.css:42-52` (hue `262` primary), `src/components/Topology.tsx:33` (`#7048e8`), and `src/components/Topology.tsx:473` (`shadow-[0_0_0_2px_#b197fc]`) use stereotypical AI-generated purple-blue accents and neon ring glows.

5. **[P1] `Monitoring.tsx` Reinvents Every Formwork Primitive Inline**  
   `src/pages/Monitoring.tsx:37-77, 80-119, 243-247` reimplements `Card`, `StatStrip`, `Segmented`, `Sparkline`, and `AreaChart` with hardcoded `rounded-[14px]`, `text-[15px]`, `shadow-md`, and `dash-*` classes instead of importing `src/formwork/ui.tsx` and `src/formwork/AreaChart.tsx`. Notice also `Monitoring.tsx:109` lacks keyboard focusability on chart hover targets, unlike `AreaChart.tsx:79`.

6. **[P1] Unicode Symbols & Emoji Used as UI Icons**  
   `src/pages/DigitalTwin.tsx:430` uses `👁` (`Menonton ...`); `src/pages/Devices.tsx:24` and `src/components/inspectors.tsx:180` use `⚠`; `src/pages/Alarms.tsx:53` uses `▾`/`▸`; `src/components/Topology.tsx:484` uses `▾`/`▸`; `src/ui.ts:61` uses `before:content-["▶"]`. Replace all with `lucide-react` icons (`Eye`, `AlertTriangle`, `ChevronDown`, `ChevronRight`).

7. **[P1] Over-Rounded `rounded-2xl` & `backdrop-blur` on Non-Floating Surfaces**  
   `src/pages/Kiosk.tsx:55, 144` uses `rounded-2xl` on wall cards; `src/components/Toolbar.tsx:156` uses `rounded-2xl shadow-2xl backdrop:backdrop-blur-sm`; `src/ui.ts:27-28` and `src/components/Hud.tsx:38` apply `backdrop-blur` + `shadow-lg` + `rounded-xl` without `@media (prefers-reduced-transparency: reduce)` (only `.glass-bar` in `tokens.css:109` respects it).

8. **[P1] Ad-Hoc Tailwind Color Overrides for Modes (`amber-50`, `sky-50`, `red-600`)**  
   `src/pages/DigitalTwin.tsx:139, 152, 170, 356, 425` hardcodes `border-amber-500 bg-amber-50 text-amber-950`, `border-sky-600 bg-sky-50`, and `bg-red-600` instead of semantic `--color-surface-warning`, `--color-surface-accent`, and `--color-error`. In dark mode, `bg-amber-50 text-amber-950` becomes jarring bright yellow or breaks contrast.

9. **[P2] Native `confirm()` and Unstyled Form Controls in Operational Flows**  
   `src/pages/Alarms.tsx:158` calls browser `confirm(...)` for deleting a maintenance window even though `ConfirmHost` (`src/components/ui/ConfirmDialog.tsx`) already exists in the codebase. Meanwhile `Alarms.tsx:89` and `Monitoring.tsx:282` style `<select>`/`<input>` differently from `src/ui.ts:30-33`.

10. **[P2] Unify `StatusBadge` and `BadgeDot` + Remove `tracking-wide` on Badges**  
    `src/components/ui/StatusBadge.tsx:13-18, 36` uses custom `--status-*` variables, `rounded-full`, and `tracking-wide`, whereas `src/formwork/ui.tsx:31-33` (`BadgeDot`) uses `rounded-chip` (`6px`) and `--color-surface-*` tokens. Two different badge geometries and color sets appear in the same product.

---

## 5. Concrete Overhaul Proposals (Ranked P0 → P2)

### P0 — Foundation & Token Unification
- **P0.1 Replace `--fw-*` Palette in `src/formwork/tokens.css`:** Apply the "Surveyor's Bench" light & dark hex table (§3.1), add `--fw-chart-3..5` and `--color-chart-3..5` in `@theme inline`, and update `index.html:8` `<meta name="theme-color">` to `#0D5C75`.
- **P0.2 Eliminate `--color-dash-*` & `--color-primary-*` Split (`src/index.css`):** Remove lines `13-26`, `42-52`, `109-119`, `180-193` from `src/index.css`. Map `:focus-visible` (`src/index.css:84`) and WebMCP states (`src/index.css:238-246`) to `var(--color-accent)`.
- **P0.3 Semanticize `src/ui.ts`:** Replace all `bg-white`, `slate-*`, `primary-*`, `red-*`, `emerald-*` in `src/ui.ts:17-89` with `bg-(--color-bg)`, `bg-(--color-surface)`, `border-(--color-border)`, `text-(--color-fg)`, `text-(--color-muted)`, and `var(--color-accent)` so `DigitalTwin`, `DevicePanel`, and `EditorPanel` follow the same token system natively without `.dark` CSS hacks.

### P1 — Component, Chart, Map & Copy Hygiene
- **P1.1 Refactor `src/pages/Monitoring.tsx` to Formwork Primitives:** Replace inline `card`, `Stat`, `HourChart`, and `Segmented` (`Monitoring.tsx:37-119, 243-247`) with `Card`, `StatStrip`, `AreaChart`, and `Segmented` from `src/formwork/ui.tsx` & `AreaChart.tsx`. Keeps all LibreNMS/SQLite wiring intact while gaining keyboard-accessible charts and consistent styling.
- **P1.2 Tokenize `MapView.tsx` & `Topology.tsx`:** Drive `MapView.tsx:126-127` and `Topology.tsx:28-33, 48` from a shared theme-aware token reader (`getComputedStyle(document.documentElement)`) or matching palette constants, removing `#7048e8` violet rings and `#b197fc` glow (`Topology.tsx:473`).
- **P1.3 Purge Emoji & Unicode Icons:** Replace `👁` (`DigitalTwin.tsx:430`), `⚠` (`Devices.tsx:24`, `inspectors.tsx:180`), `▾`/`▸` (`Alarms.tsx:53`, `Topology.tsx:484`), and `▶` (`ui.ts:61`) with `lucide-react` components.
- **P1.4 Fix `DigitalTwin.tsx` Mode Banners & `Kiosk.tsx` Radii:** Replace `amber-50`/`sky-50`/`red-600` in `DigitalTwin.tsx:139, 152, 170, 356, 425` with `--color-surface-warning`, `--color-surface-accent`, and `--color-error`. Downgrade `rounded-2xl` in `Kiosk.tsx:55, 144` and `Toolbar.tsx:156` to `rounded-card` (`14px`) / `rounded-frame` (`20px`).

### P2 — Polish & Interaction Consistency
- **P2.1 Unify `StatusBadge` (`StatusBadge.tsx`) with `BadgeDot` (`formwork/ui.tsx`):** Use `--color-surface-{success,warning,error}` and `rounded-chip` (`6px`), dropping `tracking-wide` and duplicate `--status-*` CSS variables (`src/index.css:68-80, 198-210`).
- **P2.2 Replace `confirm()` in `Alarms.tsx:158`:** Route maintenance window deletion through `ConfirmDialog` (`src/components/ui/ConfirmDialog.tsx`) so all destructive actions share one accessible dialog.
- **P2.3 Typeface Upgrade:** Install `@fontsource-variable/ibm-plex-sans` (or configure `IBM Plex Sans` + `Geist Mono Variable`) in `src/index.css:8-12` and enforce `font-body` / `font-title` / `font-figure` tokens everywhere.

---

## 6. Top 10 Actions in Order

1. Update `src/formwork/tokens.css` with the "Surveyor's Bench" light/dark `--fw-*` palette and `--color-chart-3..5`.
2. Update `index.html:8` `theme-color` and `src/index.css` (remove `--color-dash-*`, `--color-primary-*`, and `--status-*` duplicates; point `:focus-visible` to `--color-accent`).
3. Migrate `src/ui.ts` from `bg-white`/`slate-*`/`primary-*` to `--color-*` semantic tokens.
4. Migrate `src/pages/DigitalTwin.tsx` and `src/components/DeviceDetail.tsx` off `bg-white` and `amber-50`/`sky-50`/`red-600` literals.
5. Refactor `src/pages/Monitoring.tsx` to use `Card`, `StatStrip`, `Segmented`, and `AreaChart` from `src/formwork/`.
6. Sync `src/components/MapView.tsx` and `src/components/Topology.tsx` colors to the new palette (remove `#7048e8`, `#b197fc`, `#1f5eff`).
7. Replace all emoji/unicode glyphs (`👁`, `⚠`, `▾`, `▸`, `▶`) with `lucide-react` icons across `DigitalTwin.tsx`, `Devices.tsx`, `Alarms.tsx`, `Topology.tsx`, `inspectors.tsx`, and `ui.ts`.
8. Unify `src/components/ui/StatusBadge.tsx` with `BadgeDot` tokens and `rounded-chip`.
9. Replace `rounded-2xl` and unguarded `backdrop-blur` in `Kiosk.tsx`, `Toolbar.tsx`, `Hud.tsx`, and `ui.ts` with concentric Formwork radii and `.glass-bar` rules.
10. Replace `confirm()` in `Alarms.tsx:158` with `ConfirmDialog` and swap `--font-sans` to `IBM Plex Sans` (if approved).

---

## 7. Open Questions for the Owner

1. **Typeface:** Do you want to add `@fontsource-variable/ibm-plex-sans` (stronger instrument/cartographic character) or keep the already-bundled `Plus Jakarta Sans Variable` + `Geist Mono Variable`?
2. **Primary Accent Hue:** Does **Prussian Teal (`#0D5C75` / `#4DB6D6`)** fit Politeknik Negeri Semarang's campus identity, or do you want a specific institution anchor color?
3. **Kiosk (`/dinding`) Contrast:** Should `/dinding` keep the `0.5px–1px` hairline card borders from Formwork, or use slightly higher-contrast `--fw-border-strong` (`#3A424D`) for readability from 5+ meters away on a NOC TV?

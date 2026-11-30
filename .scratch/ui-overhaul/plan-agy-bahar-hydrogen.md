# UI/UX Overhaul Plan — Map Canvas Visuals (`agy-bahar-hydrogen`)

Scope: MapLibre canvas, basemap, building/floor/room/stair/void/door layers, device markers, links/risers, selection/hover/editor handles, labels/zoom density, and map-attached chrome (`FloorSwitcher`, compass/home, popup).
Skills applied: `hallmark` (token discipline, no glassmorphism/neon slop, reduced-motion, focus-visible), `design-taste-frontend` (high-density technical precision, crisp hairline borders, restrained palette).

---

## 1. Current Audit & Findings (`file:line`)

### Basemap & Focus Mode
- **`src/basemap.ts:3-6, 47-54`** — Light mode `mute()` shifts all colors 20% toward `COOL [214,228,255]`, leaving parks/water/roads low-contrast and slightly washed-out rather than clean architectural paper.
- **`src/basemap.ts:36-45, 58-65`** — Dark mode `darken()` maps luminance via `0.055 + (1 - l) * 0.4` and hardcodes `roadColor` (`#151820`, `#3b4352`, `#2b313c`), which does not align with `--fw-bg` (`#090a0d`) or `--fw-surface` (`#111316`).
- **`src/components/MapView.tsx:61`** — Hardcodes `'fill-outline-color': 'hsl(35,6%,79%)'` (warm beige) on basemap `building` layer before muting.
- **`src/components/MapView.tsx:44, 60`** — `KEEP_LABELS = []` strips *all* basemap symbol layers, removing campus street/landmark orientation at overview zoom (`14–17`).
- **`src/components/MapView.tsx:527`** — Focus mode hardcodes `background-color: focusOn ? '#ffffff' : ...` even when `dark === true`, creating a glaring white canvas behind `#161a1f` `focusMask`.

### Buildings, Floors, Rooms, Corridors, Stairs, Voids, Doors
- **`src/components/MapView.tsx:121-123`** — `D()` dark-mode mixer (`0.3 * c + [18, 21, 27]`) crushes saturation and contrast on all room/floor colors (`#f1f3f5` corridor -> `#40444b`, `#a5d8ff` room -> `#30404d`), making room vs corridor vs floor slab hard to separate.
- **`src/components/MapView.tsx:605`** — `floor-fill` defaults to `#ffec99` (bright canary yellow), competing visually with warning states, fiber links, and room fills.
- **`src/components/MapView.tsx:126-127, 594, 604`** — `T.fill` / `T.line` use saturated pastels in light mode (`#b7e8c9`, `#fcd98f`, `#f6bcbc`, `#cfe0fb`), and `bld-fill` (`maxzoom={17.5}`) vs `bld-fill-near` (`minzoom={17.5}`) pop abruptly when `floor-fill` (`opacity: 1`) snaps in at `FLOOR_ZOOM`.
- **`src/components/MapView.tsx:614-615`** — `rooms-fill` (`#a5d8ff` at `0.92` opacity) and `rooms-line` (`#1971c2`) use raw OpenColor hexes that clash with Formwork accent (`#4766ca` / `#82a0f6`). Stairs (`#ffd8a8` / `#d0bfff`) and corridors (`#f1f3f5`) lack theme-native dark tokens.
- **`src/components/MapView.tsx:126-127, 670-676`** — Door wood tone (`#8d5524` light / `#c9a27a` dark) is readable, but `door-arc` (`0.12` opacity) is barely visible on darker rooms.

### Device Markers (Color-Only & Status Collision)
- **`src/components/MapView.tsx:66, 688-693` & `src/ui.ts:68-69` & `src/pages/MapPanel.tsx:64, 96-97`** — All 4 device types (`router`, `switch`, `ap`, `server`) render as identical `circle` primitives differentiated **only by hue**:
  - `ap` (`#2f9e44`) collides with `up` / `success` (`#00863f`).
  - `router` (`#d9480f`) collides with `fiber` (`#f08c00`), `stair` (`#d9480f`), and `selection` (`#e8590c`).
  - Fails color-blind accessibility (deuteranopia/protanopia cannot separate `ap`, `router`, and `down` `#dc2626`).
- **`src/components/MapView.tsx:178, 681-693`** — `up` and `none` (unmonitored) devices look identical on the canvas (both get `#ffffff` 2px stroke). `down` only adds a red stroke + static halo (`#dc2626` / `#ef4444`), with no shape/badge indicator.
- **`src/components/MapView.tsx:699-703`** — Maintenance badge (`Wrench`) is a DOM `<Marker>` with `bg-slate-700 ring-2 ring-white`, disconnected from the status token system.

### Links & Risers
- **`src/components/MapView.tsx:652-655`** — When `down === true`, `links-bb`, `links-wired`, and `links-wireless` all turn `#e03131`, erasing the visual distinction between `fiber`, `utp`, and `wireless` (except wireless dash).
- **`src/components/MapView.tsx:654`** — Intra-floor `links-wired` (`utp`) has no casing, so `T.outline` (`#495057` / `#9aa3b2`) blends into corridor/room strokes.
- **`src/components/MapView.tsx:270, 650, 694`** — Highlight color (`hlColor`) is hardcoded (`#e03131` impact, `#fab005` analysis) outside tokens.

### Selection, Hover & Editor Handles
- **`src/components/MapView.tsx:617-618, 641-646, 651, 669, 695`, `src/ui.ts:83-90`, `src/components/Ruler.tsx:56, 62, 65`** — Selection/editing uses three conflicting accent hues: `#e8590c` (orange: `rooms-sel`, `rooms-hover`, `links-sel`, `doors-sel`, `devices-sel`, `draft-line`, `guide-align`, `Ruler` crosshair, `handle.vertex/move/dev`), `primary-600` (`Marquee.tsx:15`, `handle.resize`), and `T.focusLine` `#1f5eff`/`#82a0f6` (`edit-ring`).
- **`src/components/MapView.tsx:451-455, 617`** — Hover state (`rooms-hover`) is gated to `editing && tool === 'select'`. In view mode, hovering buildings, rooms, or devices gives no canvas highlight.
- **`src/components/LinkLayer.tsx:30, 45` & `src/components/EditorLayer.tsx:52, 59, 90, 162, 168, 182, 196`** — Edit handles are DOM `<Marker>`s styled with `bg-white` / `bg-orange-200` (`src/ui.ts:84-89`), lacking crisp dark-mode contrast rings.

### Labels & Zoom-Dependent Density
- **`src/components/MapView.tsx:68, 609, 619-620, 656, 660, 696`** —
  - `rooms-label` (`minzoom={17.5}`) has **no `text-halo-color` / `text-halo-width`**, causing low legibility over floor plans, dark rooms, and cables.
  - `devices-label`, `links-label`, and `riser-label` all turn on simultaneously at `minzoom={18.5}` with identical `text-size: 10` and no `symbol-sort-key` hierarchy.

### Map-Attached Chrome (`FloorSwitcher`, Buttons, Popup)
- **`src/components/FloorSwitcher.tsx:23, 45-48`** — Uses `floating` (`bg-white/95 backdrop-blur`, `src/ui.ts:28`, glassmorphism) without a border, and `text-slate-600 hover:bg-slate-100` instead of Formwork tokens (`floatBox` pattern in `src/pages/MapPanel.tsx:19`).
- **`src/components/MapView.tsx:538-549`** — Home & Compass buttons use `mapBtn` (`bg-white/95 backdrop-blur`, `src/ui.ts:27`) and Compass SVG hardcodes `#e03131`, `#868e96`, `#fff` (`stroke="#fff"` on `N` label).
- **`src/components/MapView.tsx:729-749` & `src/index.css:226-234`** — MapLibre `Popup` mixes Tailwind `slate-*`/`primary-*` with separate `.dark .maplibregl-popup-*` CSS overrides instead of `--color-bg` / `--color-fg` / `--color-border` / `--color-accent`.

---

## 2. Proposed Map Visual System (Exact Hex Per Layer)

All map colors anchor to Formwork tokens (`src/formwork/tokens.css`):
- **Light**: `bg #f9fafc`, `surface #f3f4f7`, `surface-2 #e8eaef`, `fg #15171b`, `muted #585b5f`, `border #d7d9dd`, `accent #4766ca`, `success #00863f`, `warning #ad7300`, `error #c92f30`, `teal #008986`.
- **Dark**: `bg #090a0d`, `surface #111316`, `surface-2 #1c1e22`, `fg #eff0f3`, `muted #a2a5aa`, `border #282a2e`, `accent #82a0f6`, `success #5dc47e`, `warning #ddab46`, `error #f97772`, `teal #28c2be`.

### A. Basemap Treatment (`src/basemap.ts` & `MapView.tsx:30-64, 527`) — **P0**
Replace ad-hoc RGB/HSL math with explicit architectural cartography rules per mode:
- **Light Basemap ("Drafting Paper")**:
  - Background / Land: `#f2f4f8` (subtle cool-neutral step below `--fw-bg #f9fafc`)
  - Water: `#dce7f5`
  - Parks / Green: `#e4ede7` (desaturated sage, never competing with `success`)
  - Basemap Buildings (non-campus): `#e6e9ef` fill, `#d4d8e0` outline (replaces warm `hsl(35,6%,79%)` at `MapView.tsx:61`)
  - Roads (fill / casing): minor `#ffffff` / `#dde1e8`, major `#fafbfd` / `#cfd5df`
- **Dark Basemap ("Night Blueprint")**:
  - Background / Land: `#090a0d` (matches `--fw-bg`)
  - Water: `#0f1722`
  - Parks / Green: `#0f1916`
  - Basemap Buildings (non-campus): `#13161c` fill, `#1f242d` outline
  - Roads (fill / casing): minor `#1c2028` / `#0e1015`, major `#272d38` / `#0e1015`
- **Fallback Raster Style (`MapView.tsx:37-38`)**:
  - Light bg `#f2f4f8`, raster opacity `0.28`; Dark bg `#090a0d`, raster opacity `0.18`.
- **Focus Mode (`MapView.tsx:527, 585, 588-589`)**:
  - Fix `background-color` when `focusOn`: Light `#f9fafc`, Dark `#090a0d` (never `#ffffff` in dark mode).
  - `focus-mask-fill`: Light `#e8eaef`, Dark `#111316`.
  - `focus-grid-minor` / `major`: Light `#d7d9dd` / `#bcbfc5`, Dark `#1c1e22` / `#2c3038`.
- **Road Labels (`MapView.tsx:44`)**:
  - Keep `highway-name-major` and `place-other` at `zoom <= 17` (`maxzoom: 17.5`) with muted text (`#6a6c70` light / `#66696e` dark) so campus context is readable at overview zoom without cluttering floor plans.

### B. Building, Floor, Room, Corridor, Stair, Void & Door Layers (`MapView.tsx:121-127, 593-621, 635-638, 667-677`) — **P0**
Eliminate `D()` (`0.3 * c + [18,21,27]`) for default layers; use explicit Light + Dark tables (`T`), and apply `D()` only when a user sets a custom `b.color`, `f.color`, or `room.color` (using `0.38 * c + #111316` so custom tints stay legible).

| Layer / State | Light Hex | Dark Hex | Stroke / Opacity / Notes |
|---|---|---|---|
| `bld-fill` / `bld-fill-near` (`health: none`) | `#e4e9f2` | `#171c26` | `fill-opacity`: `0.85` overview, fades `0.85 -> 0.25` (`z17–18.5`) |
| `bld-fill` (`health: up`) | `#d5eee0` | `#12291e` | Soft sage-mint; never neon |
| `bld-fill` (`health: warn`) | `#f7e7c4` | `#2e2410` | Warm ochre tint |
| `bld-fill` (`health: down`) | `#f8d4d4` | `#331719` | Muted coral tint |
| `bld-line` (`none` / `up` / `warn` / `down`) | `#898c92` / `#00863f` / `#ad7300` / `#c92f30` | `#52565e` / `#5dc47e` / `#ddab46` / `#f97772` | `1.25px` inactive, `2px` active; `focus` uses `#4766ca` / `#82a0f6` |
| `floor-fill` (default slab, replaces `#ffec99`) | `#f4f5f8` | `#161920` | Neutral architectural slab; `fill-opacity: 1` |
| `rooms-fill` (`kind: room`) | `#e6edf9` | `#1b2436` | `fill-opacity: 0.92` (`0.55` for `ghostOf`) |
| `rooms-line` (`kind: room`) | `#7a93c9` | `#4a618f` | `1.2px` crisp architectural wall |
| `rooms-fill` (`kind: corridor`) | `#eceef2` | `#1d2026` | Clearly neutral vs `#e6edf9` / `#1b2436` rooms |
| `rooms-line` (`kind: corridor`) | `#adb2bc` | `#3d414a` | `1px` |
| `rooms-fill` (`kind: stair`, up / down) | `#f6ead4` / `#eae5f7` | `#2b2316` / `#221d33` | Directional distinction preserved |
| `rooms-line` & `stairs-steps` (up / down) | `#ad7300` / `#6d48c7` | `#ddab46` / `#a78bfa` | `1.2px` |
| `rooms-fill` (`kind: void`) & `void-base-fill` | `#15171b` (`0.10`) / `#cfd4dc` | `#000000` (`0.35`) / `#0d0f13` | `void-x` cross-lines: `#898c92` / `#4a4e57` |
| `below-fill` / `below-line` (floor below void) | `#eaedf2` / `#bcbfc5` | `#12151b` / `#2e323b` | `fill-opacity: 0.55`, `line-opacity: 0.5` |
| `rooms-lock` | `#6a6c70` | `#66696e` | `2px`, `dasharray: [2, 2]` |
| `doors-line` / `door-leaf` / `door-arc` | `#8c5828` | `#cfa378` | `door-arc` opacity `0.18` (up from `0.12`), dashed `[2,2]` |

### C. Device Marker Design (Shape + Color + Status Separation) (`MapView.tsx:66, 679-703`, `src/ui.ts:68-69`) — **P0**
Decouple **Device Type** (shape + categorical hue) from **Operational Status** (ring + badge + halo). Render via MapLibre SDF/2x canvas icons (`map.addImage` on `onLoad`) in a `symbol` layer over a `circle` backing/status layer:

| Device Type | Shape (24×24 @2x SVG→Image) | Light Fill | Dark Fill | Why (No Status Collision) |
|---|---|---|---|---|
| `router` | **Diamond (`◆`)** with 4-way node dot | `#4766ca` | `#82a0f6` | Matches accent; distinct from `down` red & `fiber` amber |
| `switch` | **Rounded Square (`■`)** with port bars | `#008986` | `#28c2be` | Uses Formwork `chart-2` teal; distinct from `up` green |
| `ap` | **Triangle / Beacon (`▲`)** with arc | `#0369a1` | `#38bdf8` | Sky blue replaces `#2f9e44` green (eliminates `ap` vs `up` collision) |
| `server` | **Vertical Stack (`▮`)** (2 rack bars) | `#6d28d9` | `#a78bfa` | Deep violet; distinct silhouette |

**Status Encoding (Independent of Type)**:
- `up`: `1.5px` backing ring `#00863f` (light) / `#5dc47e` (dark) around `#ffffff` / `#111316` inner collar; `icon-opacity: 1`.
- `down`: `2.5px` ring `#c92f30` / `#f97772` + outer halo (`radius: 16`, `#c92f30` at `0.24` light / `#f97772` at `0.28` dark) + small high-contrast `!` badge at top-right (`#c92f30` fill, `#ffffff` text) so `down` is unmistakable without color.
- `none` (unmonitored): `1.5px` muted ring `#898c92` / `#66696e`, `icon-opacity: 0.72`.
- `maint`: `2px` ring `#ad7300` / `#ddab46` + wrench badge (`bg #15171b` / `#eff0f3` collar) replacing `bg-slate-700 ring-white`.
- `sim` (simulated override): subtle dashed outer ring `#ad7300` / `#ddab46` + `(sim)` tag in popup.
- Update `src/ui.ts:68-69` (`DEV_DOT`) and `src/pages/MapPanel.tsx:96-97` legend to render matching mini SVG shapes (`◆`, `■`, `▲`, `▮`) + new hexes instead of plain colored dots.

### D. Link & Riser Styling by State (`MapView.tsx:270, 648-661`) — **P1**
Preserve link `kind` identity even when `down`, using **dash pattern + width + casing** for kind and **color/glow** for state:

| Link / State | Light Hex | Dark Hex | Width / Pattern / Casing |
|---|---|---|---|
| `utp` (intra-floor) | `#49505a` | `#949aa6` | `2px` solid + `4px` casing (`#f9fafc` light / `#111316` dark) so it reads over rooms |
| `fiber` (intra-floor) | `#b86b00` | `#e5a93c` | `2.5px` solid + `4.5px` casing |
| `wireless` | `#0369a1` | `#38bdf8` | `2px` dashed `[3, 3]`, no casing |
| `backbone` (`bb: true`) | Same as kind (`#49505a` / `#b86b00` / `#0369a1`) | Same as kind (`#949aa6` / `#e5a93c` / `#38bdf8`) | `4.5px` core + `8px` casing (`#f9fafc` / `#111316` at `0.9` opacity) |
| `down` (any kind) | `#c92f30` | `#f97772` | Keeps kind's width & dash (`[3,3]` for wireless), adds `8px` soft error halo (`0.22` opacity) |
| `hl` (`impact` / `analysis`) | `#c92f30` / `#ad7300` | `#f97772` / `#ddab46` | `9px` under-glow at `0.35` opacity |
| `riser-dot` (up / down) | `#b86b00` / `#c92f30` | `#e5a93c` / `#f97772` | `radius: 10`, fill `#f9fafc` / `#111316` (`0.9` opacity, not invisible `0`!) + `2px` stroke |

### E. Selection, Hover & Editor Handles (`MapView.tsx:451-455, 617-618, 641-646, 651, 669, 695`, `src/ui.ts:83-90`, `EditorLayer.tsx`, `LinkLayer.tsx`, `Ruler.tsx`) — **P1**
Unify all selection/editing/hover chrome around `--color-accent` (`#4766ca` light / `#82a0f6` dark) and reserve `#c92f30` / `#ad7300` strictly for errors/warnings:
- **View-mode Hover (`MapView.tsx:451-455, 617`)**: Enable hover tracking in view mode too (`bld-fill`, `rooms-fill`, `devices`). Render `rooms-hover` (`#4766ca` / `#82a0f6`, `1.75px`, `opacity: 0.75`) and `devices-hover` (`radius: 13`, `stroke: #4766ca` / `#82a0f6`, `opacity: 0.6`).
- **Selection (`rooms-sel`, `links-sel`, `doors-sel`, `devices-sel`)**: `#4766ca` (light) / `#82a0f6` (dark), `2.5px`–`3px` crisp stroke (+ `0.08` fill tint on `rooms-sel`).
- **Drafting & Guides (`MapView.tsx:641-646`)**:
  - `draft-line` & `draft-pt`: `#4766ca` / `#82a0f6`
  - `guide-align`: `#d97706` / `#fbbf24` (amber dashed `[4,3]`)
  - `guide-size`: `#7c3aed` / `#a78bfa` (violet `2.5px`)
  - `snap-mark`: `#00863f` / `#5dc47e` (`opacity: 0.18` fill, `2px` stroke)
- **Editor Handles (`src/ui.ts:83-90`)**: Replace `orange-600` / `orange-200` with token-backed accent (`border-(--color-accent) bg-(--color-bg)` for `vertex`, `bg-(--color-accent)/25` for `mid`, `bg-(--color-accent)` for `resize`, `bg-(--color-success)` for `rotate`, `bg-(--color-accent)/70` for `move`/`dev`).
- **Ruler (`src/components/Ruler.tsx:45-48, 56, 62, 64-65`)**: Align `bg` (`#f3f4f7` / `#111316`), `bd` (`#d7d9dd` / `#282a2e`), `tk` (`#6a6c70` / `#8a8c91`), `tx` (`#15171b` / `#eff0f3`), corner `m` box (`bg-(--color-surface-2) border-(--color-border)`), and crosshair (`#4766ca` / `#82a0f6` at `0.55` opacity).

### F. Labels & Zoom-Dependent Density (`MapView.tsx:609, 619-620, 656, 660, 696`) — **P1**
Progressive disclosure by zoom tier + collision priority (`symbol-sort-key`, lower = higher priority):
1. **Zoom `14.0 – 17.49` (Campus Overview)**:
   - `bld-label`: `13px` (`['interpolate', ['linear'], ['zoom'], 14, 11, 17, 14]`), `Noto Sans Bold`, `text-color: #15171b` / `#eff0f3`, `text-halo-color: #f9fafc` / `#090a0d`, `text-halo-width: 1.75`.
   - `KEEP_LABELS` major road names at `10px`, muted `#6a6c70` / `#66696e`, `maxzoom: 17.5`.
   - Hide all indoor rooms, links, and device labels.
2. **Zoom `17.5 – 18.49` (Floor Structure)**:
   - `rooms-label`: `10.5px`, add `text-halo-color: #f4f5f8` / `#161920`, `text-halo-width: 1.5`, `text-max-width: 8`, `symbol-sort-key: 2`.
   - Devices show **icons only** (no text labels yet) so room names remain uncluttered.
   - Links show lines only (no `links-label`).
3. **Zoom `18.5 – 19.49` (Network Detail)**:
   - `devices-label`: `10.5px`, `text-offset: [0, 1.5]`, `symbol-sort-key: 1` (wins over room & link labels), `text-halo-width: 1.75`.
   - `riser-label`: `10px`, `symbol-sort-key: 1`, `text-color: #b86b00` / `#e5a93c`.
   - `links-label`: `minzoom: 19.0` (pushed from `18.5` to `19.0` to cut mid-zoom overlap), `9.5px`, `symbol-sort-key: 3`.
4. **Zoom `>= 19.5` (CAD / Edit Precision)**:
   - `rooms-label`: appends `dim` (`w × h m · area m²`) at `0.8` font-scale when `editing && showDims`.

### G. Map-Attached Chrome (`FloorSwitcher.tsx`, `MapView.tsx:538-549, 729-749`, `src/ui.ts:27-28`) — **P2**
Remove glassmorphism (`floating` / `mapBtn` `backdrop-blur`) in favor of crisp Formwork surfaces matching `MapPanel.tsx:19` (`rounded-ctl border border-(--color-border) bg-(--color-bg) shadow-sm`):
- **`FloorSwitcher.tsx:23, 45-48`**: Replace `floating` with `rounded-ctl border border-(--color-border) bg-(--color-bg) shadow-sm`. Active button: `bg-(--color-accent) text-white` (dark: `text-[#090a0d]` or `#ffffff` on `#3b5bdb` — note: `#82a0f6` with `#090a0d` text gives `8.1:1` contrast vs `2.5:1` with white text!). Inactive: `text-(--color-muted) hover:bg-(--color-surface) hover:text-(--color-fg)`. Add `focus-visible:outline-2 focus-visible:outline-(--color-accent)`.
- **`MapView.tsx:538-549` (Home & Compass)**: Replace `mapBtn` with `rounded-ctl border border-(--color-border) bg-(--color-bg) text-(--color-fg) shadow-sm hover:bg-(--color-surface)`. Compass SVG: North needle `#c92f30` / `#f97772`, South needle `#898c92` / `#66696e`, `N` text `fill="currentColor"` with `stroke="var(--color-bg)"`.
- **`MapView.tsx:729-749` & `src/index.css:226-234` (Popup)**: Use `--color-bg`, `--color-fg`, `--color-border`, `--color-muted`, `--color-accent` on `.maplibregl-popup-content` and its tip/close button so light and dark share one CSS rule set.

---

## 3. Top 10 Actions in Order

1. **P0 — Fix `D()` & theme token table `T` in `src/components/MapView.tsx:121-127`**: Replace pastel/canary defaults (`#ffec99`, `#a5d8ff`, `#f1f3f5`) and `0.3` dark crush with the explicit Light/Dark layer hex table above.
2. **P0 — Overhaul `src/basemap.ts` & `MapView.tsx:30-64, 527`**: Implement crisp Drafting Paper (light) and Night Blueprint (dark) basemap transforms, fix `building` outline beige, fix dark-mode `focusOn` `#ffffff` flash, and keep `highway-name-major` at `zoom < 17.5`.
3. **P0 — Implement shape+color device markers in `MapView.tsx:66, 679-703`**: Generate 4 distinct 2x canvas/SVG icons (`router` diamond, `switch` square, `ap` sky-blue triangle, `server` stack) via `map.addImage`, and separate status (`up` ring, `down` ring+halo+`!` badge, `none` muted, `maint` wrench).
4. **P0 — Sync device legend & dots in `src/ui.ts:68-69` & `src/pages/MapPanel.tsx:96-97`**: Update `DEV_DOT` / `MapPanel` legend / `Popup` indicator to use the same shapes and non-colliding hues.
5. **P1 — Upgrade link & riser styling in `MapView.tsx:648-661`**: Add casing to intra-floor `utp`/`fiber`, preserve kind dash/width when `down`, fill `riser-dot` background, and route `hlColor` through tokens.
6. **P1 — Unify selection, hover & editor handles (`MapView.tsx:451-455, 617-618, 641-646, 651, 669, 695`, `src/ui.ts:83-90`, `Ruler.tsx:45-65`)**: Switch all `#e8590c` selection/handle accents to `--color-accent`, enable view-mode hover highlight, and align `Ruler` to Formwork tokens.
7. **P1 — Add label halos & zoom-tiered `symbol-sort-key` in `MapView.tsx:609, 619-620, 656, 660, 696`**: Add `text-halo-width` to `rooms-label`, prioritize `devices-label` > `rooms-label` > `links-label`, and push `links-label` to `minzoom: 19.0`.
8. **P1 — Smooth overview-to-floor transition (`MapView.tsx:594, 604-605`)**: Align `bld-fill` / `bld-fill-near` fade (`z17–18.5`) with `floor-fill` entry so zoom crossing `FLOOR_ZOOM` (`17.5`) does not pop.
9. **P2 — Restyle `FloorSwitcher.tsx` & `MapView.tsx:538-549` buttons**: Remove `backdrop-blur` glassmorphism, add `1px` `--color-border`, fix dark-mode active button text contrast, and theme Compass SVG.
10. **P2 — Tokenize MapLibre `Popup` & attribution (`MapView.tsx:729-749`, `src/index.css:226-234`)**: Drive popup surface, tip, border, and CTA link from `--color-*` tokens.

---

## 4. Open Questions for the Owner

1. **Basemap street labels (`KEEP_LABELS` at `MapView.tsx:44`)**: Should major campus perimeter road names (e.g. Jl. Prof. Soedarto) be visible at overview zoom (`14–17.4`), or keep the basemap 100% label-free?
2. **Default floor slab vs custom `floor.color` (`MapView.tsx:605`)**: Existing saved floors that have an explicit `floor.color` (e.g. `#ffec99` stored in JSON) will still override the new neutral slab (`#f4f5f8` / `#161920`). Should we migrate/clear old `#ffec99` defaults in data, or only change the fallback?
3. **Device shape icons in Topology view**: Do you want the same 4 geometric shapes (`◆` Router, `■` Switch, `▲` AP, `▮` Server) mirrored in `@xyflow` (`Topology.tsx`) for 1:1 visual parity between Map and Topology?

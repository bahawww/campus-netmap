# plan-opus: art direction + design system

Lens: ART DIRECTION + DESIGN SYSTEM. Planning only, no source edited.
Skills applied: `hallmark` (redesign verb, Floor rules 1, 2, 6, 7, 9, 10, 11), `taste-skill:design-taste-frontend` (app-screens.md section 9: type, colour, surfaces, density).
Contrast figures were computed with the WCAG relative-luminance formula (scripts in the session scratchpad, not in the repo).
Colour-blind checks used Machado 2009 matrices (deutan, protan, tritan).

---

## 0. What is there now (findings, with file:line)

**F1. P0. Four colour systems run in parallel.** Each has its own light and dark definitions:
- `--fw-*`: `src/formwork/tokens.css:54-79` (light) and `:81-101` (dark).
- `--color-dash-*`: `src/index.css:13-26` and its dark copy at `index.css:180-193`. It has 73 uses in tsx and duplicates `--fw-*` with drifted values (`dash-success #007a38` against `fw-success #00863f`).
- A remapped Tailwind palette (slate/primary/red/emerald/amber/orange/violet/blue): `index.css:29-52` light, `index.css:97-179` dark. Dark mode inverts each scale by hand. About 30 tsx files use `slate-*`/`primary-*`.
- `--status-*`: `index.css:68-80` and `index.css:198-210`. Used by `src/components/ui/StatusBadge.tsx:13-18`.

Swapping only `--fw-*` would recolour about half the app.

**F2. P0. Dark-mode hacks hardcode old colours.**
- `index.css:97` sets `.dark { --color-white: #111316 }`.
- `index.css:215` sets `.dark body { #090a0d }`.
- `index.css:217` holds the `.dark .text-white` override.
- `index.css:220-224` holds the `.on-ink` reset.
- `index.css:226-234` holds the MapLibre popup and attribution overrides.

All of these break or clash once the ground changes.

They also hold dark mode together today:
- Every `bg-white` (`ui.ts` BTN_VAR/FIELD/mapBtn/panel, `ConfirmDialog.tsx:25`, Topology nodes) depends on the `--color-white` remap.
- Ink text depends on `.on-ink`.

So they are **repointed** in step 1 and deleted only after the codemod.

**F2b. P0. A shim cannot tell a fill use from a text use of the same step.**
- 13 call sites pair `bg-(primary|red|emerald|amber)-[5-7]00` with `text-white`. Examples: the primary button in `ui.ts:16-23`, `Topology.tsx:77`, and the nav badge at `Shell.tsx:52` (`bg-(--color-error) text-white`).
- If 600 maps to the dark text tokens, white on `#86a5f4` is 2.41:1 and white on `#ff7b73` is 2.52:1.
- Solid fill tokens are needed (see 2.1).

**F3. P0. Map colours live in TypeScript.** MapLibre paint cannot read CSS variables. The colours sit in these places:
- `src/components/MapView.tsx`: `:37` (map ground), `:66` (`deviceColor`), `:121-122` (`D()` dims fills toward a fixed `rgb(18,21,27)`), `:126-127` (theme object `T`), `:270` (highlight), `:527` (`#f8f4f0` and `#ffffff` fallbacks), and `:600-695` (rooms, stairs, coverage, links, devices, editor guides).
- `src/components/Topology.tsx:28,30,33,48,123,337`.
- `src/report.ts:47,74,113-145` (PDF).
- `src/components/Ruler.tsx:45-62`.
- `src/collab.ts:43` (peer colours).
- `src/components/editor/consts.ts:4` (DEF fills).
- `src/basemap.ts:45` (dark roads).
- `src/components/inspectors.tsx:37`.
- Two legends: `src/components/Insights.tsx:306` (RSSI) and `src/components/Topology.tsx:487` (links).

**F4. P0. Device type is coded by hue, and those hues collide with status.**
- `MapView.tsx:66`, `Topology.tsx:28` and `report.ts:74` colour router `#d9480f` (orange, reads as warning), AP `#2f9e44` (green, reads as up) and server `#7048e8` (violet).
- At `MapView.tsx:686-692` a down device is a red stroke around a type-coloured dot. A down AP reads as green with a red rim.

**F5. P0. Status is carried by hue alone, and red/green fail for colour-blind users.**
- In the simulation, up `#1f8a5b` against down `#d12e3c` has a luminance ratio of 1.08 under deuteranopia. They are the same brownish olive.
- Warn against down is 1.20.
- `Topology.tsx:48` gives `split` and `down` the same `#dc2626`.
- The path highlight `#fab005`/`#f59f00` (`MapView.tsx:270`, `Topology.tsx:123`) reuses the warning hue.

**F6. P1. Glass and blur on working chrome.**
- `.glass-bar` is defined at `tokens.css:103-115` and used at `Shell.tsx:148` (header).
- `src/ui.ts:27-28` (`mapBtn`, `floating`) sets `bg-white/95 backdrop-blur`. The map shows through behind text.

**F7. P1. Radius has no system.**
- Counts: 66 `rounded-full`, 40 `rounded-lg`, 17 `rounded-xl` (for example `Toast.tsx:62`, `ui.ts:27-28`), and 6 `rounded-2xl` (`Kiosk.tsx:55,144`, `ConfirmDialog.tsx:25`, `Topology.tsx:90,93`, `Toolbar.tsx:156`).
- The formwork scale (`tokens.css:23-27`) runs 6/8/10/14/20. The 11-14px band is the weak "soft default" in the taste study.

**F8. P1. Type sizes fall below the floor and are set ad hoc.**
- `text-[8px]` at `PortGrid.tsx:39`.
- `text-[9px]` at `Topology.tsx:79,344`.
- `text-[10px]` at `Topology.tsx:77`, `Toolbar.tsx:16`, `Ruler.tsx:64`, `EditorPanel.tsx:61` and `DevicePanel.tsx:272`.
- `ui.ts:61` (`summary`) sets its own `text-[13px]`.
- Plus 37 `text-[11px]` and 22 `text-[13px]`.
- The formwork scale (`tokens.css:12-21`) runs 11/12/13/15/26. Nothing sits between 15 and 26, and pages patch the gap with arbitrary values.

**F9. P1. StatusBadge copy and shape.**
- `StatusBadge.tsx:6-11` uses English uppercase labels `UP/DOWN/WARN/N/A` with `tracking-wide`, inside a `rounded-full` pill.
- This breaks the brief ("UI copy Indonesian") and Hallmark Floor 9 (no tracked caps).

**F10. P1. Shadow and border are stacked on cards at rest.** `--shadow-sm` to `--shadow-lg` (`index.css:58-61`) each add a 1px ring, and they are applied on top of borders (`shadow-xs` on every button and field: `ui.ts:16-21` BTN_VAR, `ui.ts:30` FIELD).

**F11. P2. The accent hue is indigo-leaning.** `primary` is oklch hue 262 (`index.css:42-52`) and `fw-accent` is `#4766ca`. Both drift toward the indigo/violet family the taste house rules ban, and the accent appears in chrome (active nav icon at `Shell.tsx:48`) instead of on data.

**F12. P2. Map labels use a different face from the UI.** They use the `Noto Sans Bold` PBF glyphs (`MapView.tsx:32,609,620,645,656`). A new UI face will not reach the map without self-hosted glyphs.

---

## 1. Direction: "Panel Senyap" (quiet control panel)

**Idea.** The map is grey when everything is fine. Colour appears only where something needs an operator.

The tool has two halves:
- **A drafting half (the digital twin).** The campus is drawn like an architect's floor plan: paper, graphite lines, hatching, dimension text.
- **A control-room half (the NOC).** It follows the ISA-101 "high-performance HMI" rule used in process plants and power grids. The normal state is greyscale. Only abnormal states get saturated colour, and salience rises with severity (unknown < maintenance < warning < down).

**Why this fits:**
- Operators watch this for hours on a wall (Kiosk) and at a desk. A screen where every device is already green, orange, blue or violet (F4) has no headroom left for an alarm.
- With colour reserved, one red room on a grey campus reads from across the room.
- It also solves colour blindness (F5). Status is carried by shape, size and fill pattern first and hue second, so a deuteranope reads the same map.
- It gives the product a face that a template does not have: the floor plan itself, drawn well.

**Real tools it resembles in spirit (not to be copied):**
- ISA-101 / ASM Consortium HMI panels (grey-normal process graphics).
- Autodesk Forma and BIM viewers (line-weight hierarchy, hatched stairs and voids).
- Linear and Vercel dashboards (flat chrome, accent only on the selected thing, near-black primary button).
- Cloudflare Radar and Kentik maps (data drawn on a muted basemap).
- Grafana in "TV mode" (Kiosk density and size).

**What it is not:**
- Not "dark neon cyber NOC".
- No gradients, glass or glows.
- No KPI tile grid with icons in tinted circles.
- No navy or slate ground, and no indigo accent.

**One rule to repeat in review:**
> Colour budget: chrome is greyscale; the accent marks the selection and the primary action; status hues appear only on abnormal objects. On a healthy campus, coloured pixels stay under 3% of the screen (the taste study median is 3%).

**Signature element.** The plan drawing itself: line-weight hierarchy plus hatched stairs and voids, with abnormal rooms filled in status tint. It is shown on the first screen of `DigitalTwin`.

---

## 2. Palette (light + dark)

Neutrals are cool graphite: hue about 220-250 at very low chroma, close to true grey and not navy.
The accent is cobalt (about hue 250 in oklch, not 262).
"Text-safe" tokens must reach at least 4.5:1. "Graphic" tokens are non-text marks and must reach at least 3:1 (WCAG 1.4.11).

### 2.1 Core tokens: map onto the existing `--fw-*` names (`tokens.css:56-100`)

| token | light | dark | role | kind |
|---|---|---|---|---|
| `--fw-bg` | `#fafbfc` | `#0e1013` | page and card fill (framed-sheet model, as now) | ground |
| `--fw-surface` | `#f1f3f5` | `#15181c` | sidebar, recessed blocks, hover | ground |
| `--fw-surface-2` | `#e5e8ec` | `#1e2227` | active nav, segmented track, pressed | ground |
| `--fw-fg` | `#14171c` | `#e7e9ec` | primary text, primary button fill | text |
| `--fw-muted` | `#4b5361` | `#a8aeb7` | secondary text | text |
| `--fw-subtle` | `#5f6774` | `#8f96a0` | meta, axis ticks, placeholders | text |
| `--fw-neutral` | `#8b929d` | `#6a717b` | unknown status, chart neutral, dividers that must show | graphic |
| `--fw-border` | `#dce0e5` | `#272b31` | card and row lines (decorative, about 1.3:1 by design) | line |
| `--fw-border-strong` | `#7f8793` | `#666d77` | control outlines (input, select, outline button) | graphic |
| `--fw-accent` | `#2353c4` | `#86a5f4` | selection, focus ring, links, chart series 1 | text |
| `--fw-success` | `#16774f` | `#4fbf8a` | "Normal" text and icons | text |
| `--fw-warning` | `#8f5600` | `#e0a73c` | "Peringatan" text | text |
| `--fw-error` | `#bf2a36` | `#ff7b73` | "Mati"/critical text, destructive button | text |
| `--fw-surface-accent` | `#e8eefa` | `#18223a` | selected row, info note | tint |
| `--fw-surface-success` | `#e3f2ea` | `#13281e` | success note, "Normal" pill | tint |
| `--fw-surface-warning` | `#f9eed9` | `#2c2313` | warning pill, room tint (UI) | tint |
| `--fw-surface-error` | `#fbe7e8` | `#33191b` | alarm row, error pill | tint |
| `--fw-chart-2` | `#0f7d8a` | `#4cc3cf` | chart series 2 (teal) | graphic |
| `--fw-chart-3` *(new)* | `#a0622a` | `#d79a5c` | series 3 (clay) | graphic |
| `--fw-chart-4` *(new)* | `#5c6370` | `#9aa1ab` | series 4 (graphite) | graphic |
| `--fw-chart-5` *(new)* | `#b0407a` | `#e07fb0` | series 5 (rose) | graphic |
| `--fw-ink` *(new, replaces `--color-ink`)* | `#14171c` | `#262a30` | inverted surface: tooltip, HUD, map chips | ground |
| `--fw-on-ink` *(new)* | `#ffffff` | `#e7e9ec` | text on ink | text |
| `--fw-accent-fill` *(new)* | `#2353c4` | `#3b63c9` | solid fill under white text: primary button, active chip | fill |
| `--fw-error-fill` *(new)* | `#bf2a36` | `#c23a44` | destructive button, down badge, alarm count | fill |
| `--fw-success-fill` *(new)* | `#16774f` | `#1f7a52` | rare: "Pulih" confirmation chip | fill |
| `--fw-warning-fill` *(new)* | `#8f5600` | `#9a5c00` | warning count chip | fill |
| `--fw-on-fill` *(new)* | `#ffffff` | `#ffffff` | text on any `*-fill` | text |
| `--fw-glass` | **delete** | **delete** | glass is banned (see 2.5) | - |

**Fill tokens vs text tokens.** In dark mode, the light text tokens (`accent #86a5f4`, `error #ff7b73`) cannot carry white text. White on the fills in dark mode:

| fill | ratio |
|---|---|
| accent-fill | 5.51 |
| error-fill | 5.27 |
| success-fill | 5.30 |
| warning-fill | 5.38 |

In light mode the fills equal the text tokens: white on accent is 6.76, white on error is 5.83.

Tinted surfaces are given as solid hex, not alpha. That makes contrast predictable, and they do not shift over the map. Currently they are 8-digit alpha (`tokens.css:70-73`, `:97-100`).

### 2.2 Contrast (WCAG 2.x ratio, computed)

**Light:**

| fg \ on | bg `#fafbfc` | surface `#f1f3f5` | surface-2 `#e5e8ec` |
|---|---|---|---|
| fg | 17.34 | 16.15 | 14.61 |
| muted | 7.48 | 6.97 | 6.31 |
| subtle | 5.51 | 5.13 | 4.64 |
| accent | 6.53 | 6.08 | 5.50 |
| success | 5.35 | 4.99 | 4.51 |
| warning | 5.79 | 5.40 | 4.88 |
| error | 5.63 | 5.24 | 4.75 |
| neutral (graphic) | 3.03 | 2.82 | - |
| border-strong (graphic) | 3.50 | 3.26 | 2.95 |

- Status text on its own tint: accent 5.81, success 4.80, warning 5.22, error 4.92.
- White on accent: 6.76. White on error: 5.83.

**Dark:**

| fg \ on | bg `#0e1013` | surface `#15181c` | surface-2 `#1e2227` |
|---|---|---|---|
| fg | 15.66 | 14.64 | 13.15 |
| muted | 8.53 | 7.97 | 7.16 |
| subtle | 6.39 | 5.97 | 5.36 |
| accent | 7.90 | 7.38 | 6.63 |
| success | 8.30 | 7.76 | 6.97 |
| warning | 8.86 | 8.28 | 7.43 |
| error | 7.56 | 7.07 | 6.34 |
| neutral (graphic) | 3.87 | 3.61 | - |
| border-strong (graphic) | 3.65 | 3.41 | 3.06 |

- Status text on its own tint: accent 6.55, success 6.78, warning 7.19, error 6.43.
- `#0e1013` on accent: 7.90. `on-ink` on dark ink: 11.86.

**Known weak spots:**
- Light `neutral` on surface is 2.82. Do not use it for the unknown status on a surface; use `--sig-unknown` from 2.3 (3.33 on the map ground).
- Light `border-strong` on surface-2 is 2.95. Controls do not sit on surface-2; keep it that way.

### 2.3 Map and topology signal tokens (new, graphic, at least 3:1 on the map ground)

New CSS names are `--sig-*`, mirrored in one TS module (see 2.6).

| token | light (ground `#eceef1`) | ratio | dark (ground `#111418`) | ratio | used for |
|---|---|---|---|---|---|
| `--map-ground` | `#eceef1` | - | `#111418` | - | MapLibre background (`MapView.tsx:37`) |
| `--sig-normal` | `#3d4450` | 8.44 | `#c3c8cf` | 10.98 | healthy device glyph, UTP link (graphite ink) |
| `--sig-unknown` | `#7b828d` | 3.33 | `#6a717b` | 3.75 | unknown or no data: **hollow** glyph |
| `--sig-maint` | `#5a6b8c` | 4.61 | `#8a9bc0` | 6.62 | maintenance: glyph plus wrench badge |
| `--sig-warn` | `#b87300` | 3.29 | `#e8b04a` | 9.45 | warning |
| `--sig-down` | `#d12e3c` | 4.34 | `#ff6b63` | 6.63 | down, critical |
| `--sig-select` | = accent `#2353c4` | 5.82 | = accent `#86a5f4` | 7.65 | selection, editor guides, path trace |

**Colour-blind result.** Under deuteranopia, up against down is 1.08 and warn against down is 1.20. Hue cannot be the only carrier. Two consequences:
- "Up" is **not green** on the map. It is graphite (`--sig-normal`).
- Every state differs in shape or fill, per section 4.

Green (`--fw-success`) remains only for text and icons next to a word ("Normal", "Pulih").

### 2.4 Chart series 1-5

| series | light | ratio on bg | dark | ratio on bg | dash (secondary encoding, existing `DASH` in `AreaChart.tsx`) |
|---|---|---|---|---|---|
| 1 accent | `#2353c4` | 6.53 | `#86a5f4` | 7.90 | solid |
| 2 teal | `#0f7d8a` | 4.69 | `#4cc3cf` | 9.09 | 4 2 |
| 3 clay | `#a0622a` | 4.74 | `#d79a5c` | 7.86 | 1 2 |
| 4 graphite | `#5c6370` | 5.83 | `#9aa1ab` | 7.31 | 6 2 2 2 |
| 5 rose | `#b0407a` | 5.25 | `#e07fb0` | 7.11 | 2 4 |

**Chart rules:**
- A single series gets no legend.
- At most 3-5 gridlines, in `--fw-border`.
- Remove the area gradient at `AreaChart.tsx:47-48`. Either use a flat 8% opacity fill of series 1, or no fill.
- Alarm marker uses `--fw-error` (as now).
- `BarChart.tsx:24-25`: warning and error stacks stay, but on the `--sig-*` hues.

**RSSI coverage** (`MapView.tsx:631` and the legend at `Insights.tsx:306`) currently runs rainbow red to green. Replace it with a single-hue sequential cobalt ramp, with weak signal pale:

| level | ≥ -50 | ≥ -60 | ≥ -70 | ≥ -75 | < -75 |
|---|---|---|---|---|---|
| light | `#1d47a8` | `#3f6fd6` | `#7d9fe6` | `#b9cbf1` | transparent, plus a diagonal hatch (dead zone) |
| dark | `#9ab6ff` | `#6f92ea` | `#4a6cc4` | `#2e4785` | same hatch |

### 2.5 Hardcoded colours to retire or redirect

| where | now | becomes |
|---|---|---|
| `index.css:13-26`, `:180-193` `--color-dash-*` | separate set | **shim**: `--color-dash-X: var(--fw-X)` in step 1; codemod 73 uses to `--color-*`, then delete |
| `index.css:29-52`, `:98-179` slate/primary/red/emerald/amber/orange/violet/blue | hand-inverted scales | **shim** (step mapping below). Then codemod files one by one, then delete. Re-point the orange and violet steps to neutral in step 1, then remove them in the codemod. |
| `index.css:68-80`, `:198-210` `--status-*` | separate set | alias to `--fw-surface-*` and `--fw-*`; border = `--fw-border` |
| `index.css:97` `--color-white:#111316` | hack | step 1: **repoint** to `var(--fw-bg)`. Delete only in action 9, once surfaces use `bg-(--color-bg)` and not `bg-white`. |
| `index.css:215,217,220-224` | hardcoded `#090a0d`, `.text-white`, `.on-ink` | step 1: `body{background:var(--fw-bg)}`; `.text-white` becomes `var(--fw-on-fill)`; `.on-ink` sets `--color-white` and `slate-100/300/400/500` to `--fw-on-ink`-based values. Delete these in action 9. |
| `index.css:226-234` MapLibre popup and attribution | `#111316`, `#a2a5aa`, `#282a2e` | `var(--fw-surface)`, `var(--fw-muted)`, `var(--fw-border)` in **both** themes |
| `index.css:58-61`, `:194-197` shadows | ring and shadow stacked | see section 3.4 |

**Shim step mapping** (slate, primary and status scales onto the new tokens):

| scale | step | new token |
|---|---|---|
| slate | 50 | bg |
| slate | 100 | surface |
| slate | 200 | border |
| slate | 300 | border-strong |
| slate | 400, 500 | subtle |
| slate | 600 | muted |
| slate | 700-950 | fg |
| primary | 50 | surface-accent |
| primary | 100-300 | accent-tint ramp |
| primary | 400 | accent |
| primary | 500-700 | **accent-fill** |
| primary | 800-950 | accent |
| red / emerald / amber | 50 | tint |
| red / emerald / amber | 100-300 | tint / border |
| red / emerald / amber | 400 | text token |
| red / emerald / amber | 500-700 | **\*-fill** |
| red / emerald / amber | 800-900 | text token |

- Steps 500-700 map to fill tokens because almost all `*-600` uses are fills under `text-white`.
- The few `text-red-600` and `text-primary-700` text uses then get the fill colour. That is ≥4.5:1 on the light ground, but in dark mode `#c23a44` on `#0e1013` is weak.
- So in step 1, codemod text uses of those steps (`text-(primary|red|emerald|amber)-[5-7]00`) to `text-(--color-accent|error|success|warning)`.
| `tokens.css:103-115` `.glass-bar`, `ui.ts:27-28` | blur | opaque `bg-(--color-bg)` plus a bottom border; `mapBtn`/`floating` use solid `--fw-bg`, `--shadow-float` and no blur |
| `MapView.tsx`, `Topology.tsx`, `report.ts`, `Ruler.tsx`, `basemap.ts`, `consts.ts`, `inspectors.tsx:37` | literals | `mapPalette` module (2.6) |
| `collab.ts:43` peers | 8 saturated hues; orange `#e8590c` reads as the selection/warn colour | 8 muted identity hues, avoiding pure red, amber and the cobalt accent: `#3f7d9e` (steel), `#2f8f83` (teal), `#6d7f3a` (moss), `#9b4f7a` (plum), `#7a6a52` (taupe), `#5a5f9e` (slate-blue), `#8f5f8f` (mauve), `#4f6b5a` (sage). Avatar fill; text via `textOn` (`ui.ts:5`). Two peers next to each other in the list get non-neighbouring entries. Hue spacing is not verified to 45°; check it in the build. |
| `ui.ts:5-10` `textOn` | `#000`/`#fff` | keep (computed, correct) |
| `plan.ts:36` | `#fff` canvas | keep (export canvas) |
| `Collaborators.tsx:16` | `#fff` stroke | `--fw-bg` |

### 2.6 One source for map colours (P0 mechanism)

- New `src/mapPalette.ts` exports `MAP.light` and `MAP.dark`. Each holds `ground`, `sig.*`, `room.*`, `link.*`, `rssi[]`, `label.*`, `grid.*` and `peer[]`.
- Imported by `MapView`, `Topology`, `Ruler`, `report.ts` (always `MAP.light`), and the legends in `Insights.tsx:306` and `Topology.tsx:487`.
- A unit test parses `tokens.css` and asserts that `--map-ground` and the `--sig-*` values equal `MAP.*`, so the two sets cannot drift.
- `MapView.tsx:121-122` `D()`: the dim base `[18,21,27]` becomes `MAP.dark.ground` as RGB.
- Wrap only the user's stored `p.color`/`floorColor` with `D()`. The new default dark fills from `MAP.dark` are already dark and go in unwrapped, or they get dimmed twice.
- `MapView.tsx:527` fallbacks `#f8f4f0`/`#ffffff` become `MAP[theme].ground`/`MAP[theme].focusGround`.

---

## 3. Type, radius, elevation, spacing, motion

### 3.1 Typography

**Face.** Replace Plus Jakarta Sans (friendly-geometric SaaS) with **IBM Plex Sans** (`@fontsource-variable/ibm-plex-sans`) for UI text, and **IBM Plex Mono** (`@fontsource/ibm-plex-mono`, weights 400 and 500) only for IPs, MACs, IDs, port numbers and code.
- Why: engineering and drafting heritage (it fits the plan drawing), true tabular figures (`tnum`), and good Indonesian diacritic coverage.
- Fallback if the owner wants zero new deps: **Geist** pairs with the Geist Mono already installed (`package.json:17`). It is the safer and blander choice.
- Set in `index.css:8`; `--font-mono` at `index.css:12`.
- Verify that `font-variant-numeric: tabular-nums` changes digit width in the shipped file (taste section 9.1).

**Scale.** 8 steps, replacing `tokens.css:12-21` and all `text-[Npx]`:

| token | size / line | weight | use |
|---|---|---|---|
| `--text-micro` | 11 / 14 | 500 | map chips, badge text, axis ticks (floor; nothing smaller) |
| `--text-caption` | 12 / 16 | 400-500 | meta, table header, labels |
| `--text-body` | 13 / 20 | 400 | dense NOC body, table cells, side panels |
| `--text-body-lg` *(new)* | 14 / 20 | 400 | forms, dialogs, reading text, Laporan |
| `--text-title` | 16 / 22 | 600 | card and section title (was 15) |
| `--text-page` *(new)* | 20 / 28 | 600 | page h1 in the shell header |
| `--text-value` | 28 / 32 | 600 | KPI figures (was 26/700; 700 kept for one job: alarm count) |
| `--text-wall` *(new)* | 40 / 44 | 600 | Kiosk only (wall at 3-4 m) |

- Weights: 400, 500 and 600 only. 700 is reserved for the open-alarm count.
- Case: sentence case everywhere. Remove `uppercase tracking-wide` (3 hits) and `StatusBadge` caps (F9).
- Tracking is 0. Use -0.01em only at 28px and above.
- Tabular figures on every number: tables, KPIs, map chips, the replay clock.
- **Map labels:** keep `Noto Sans` PBF (F12). Set weight to Regular for rooms and Bold only for building names. Do not chase the Plex face on the map unless self-hosting glyphs is approved (open question).

### 3.2 Radius: tight, bimodal (taste section 9.4)

| token | value | use |
|---|---|---|
| `--radius-chip` | 4px | badge, kbd, pill-like status chip |
| `--radius-ctl` | 6px | button, input, segmented, nav item |
| `--radius-card` | 8px | card, panel, table frame, toast |
| `--radius-frame` | 12px | dialog, floating map panel, Kiosk tile |
| `--radius-note` | **delete** (fold into card) | - |

- `rounded-full` only on avatars, map device dots, toggle knobs and the presence dot.
- Codemod: `rounded-2xl` and `rounded-xl` become `rounded-frame` or `rounded-card`; `rounded-lg` becomes `rounded-ctl` or `rounded-card` by element.
- `StatusBadge` `rounded-full` becomes `rounded-chip`.
- Nested radius steps down: frame 12, then card 8, then ctl 6, then chip 4.

### 3.3 Spacing and density

- 4px base. Steps: 4, 8, 12, 16, 24, 32, 48. No 10, 14 or 18 (current `px-2.5`/`py-1.5` mix in `ui.ts`).
- **Dense (desk NOC: Monitoring, Alarms, Devices):** body 13, list row 32, table row 40, card padding 16, card gap 12, control height 32 (44 on `pointer-coarse`, kept as now).
- **Medium (Overview, DeviceDetail, Laporan):** body 14, table row 44, card padding 20, gap 16.
- **Wall (Kiosk):** body 20, values 40, tile padding 32, gap 24.
- Container: cap content at 1440 and let gutters grow above that (Hallmark Floor 14). The map pages run full-bleed.

### 3.4 Elevation: border or shadow, never both at rest

| level | token | value light | value dark | use |
|---|---|---|---|---|
| 0 | none | 1px `--fw-border` | same | cards, tables, panels at rest |
| 1 | `--shadow-float` | `0 1px 2px rgb(20 23 28/.06), 0 8px 24px -8px rgb(20 23 28/.16)` plus 1px `--fw-border` | `0 8px 24px -8px rgb(0 0 0/.6)` plus 1px `--fw-border-strong` | anything over the map: floating panel, map buttons, HUD, popover, toast |
| 2 | `--shadow-modal` | `0 24px 48px -12px rgb(20 23 28/.24)` | `0 24px 48px -12px rgb(0 0 0/.7)` | dialog only; backdrop `rgb(14 16 19/.4)` |

- Over the map, border plus shadow is allowed, because the ground is busy.
- Delete `shadow-xs` from buttons and fields (`ui.ts:16-21,30`).
- Delete `shadow-2xl` (2 hits).

### 3.5 Motion

Keep the durations in `motionTokens.ts` and `tokens.css:80-82` (50/120/200/320 ms, ease-out `cubic-bezier(.22,1,.36,1)`).

**Rules:**
1. Animate only `transform`, `opacity`, `color`, `background-color` and `border-color`. Never `transition: all` (Floor 2). `Meter` already uses `scaleX`; keep it.
2. Hover and press take 120ms; panels and drawers take 200ms; view transitions take 200ms (existing, `tokens.css:118-121`).
3. **Nothing moves on a healthy screen.** No idle pulse, no live dots that blink. The sync note shows a time, not a blinking dot (`EditorPanel.tsx:29` has a glowing `shadow` on the dot; remove it).
4. **New-critical attention:** a down device or room gets one ring expansion (scale 1 to 1.8, opacity .5 to 0, 900ms) repeated **3 times**, then stays as a static double ring. This runs on the map via a MapLibre circle-radius and opacity tween, not CSS. On Kiosk, unacknowledged critical repeats every 10s until acknowledged, with no infinite fast pulse.
5. Skeletons (`Skeleton.tsx:4`, `Overview.tsx:45,243`): replace `animate-pulse` with a static `--fw-surface` block; reduced motion is already static. If animation is kept, use a 1.2s opacity .6 to 1 loop, disabled under reduced motion.
6. `prefers-reduced-motion`: keep the global kill (`index.css:87`). The map attention ring becomes a static thicker ring. View transitions are already off (`tokens.css:123-129`).
7. Focus ring: 2px `--fw-accent` outline with 2px offset, shown instantly with no transition (Floor 6). This keeps `index.css:84` but repoints it from `primary-500` to accent.

---

## 4. Map and topology styling

Principle: graphite drawing, colour only for abnormal states, and a shape for every state.

### 4.1 Ground and building plan (`MapView.tsx:37,126-127,600-636`)

| element | light | dark | note |
|---|---|---|---|
| map ground | `#eceef1` | `#111418` | basemap muted via existing `muteStyleLayer` |
| building fill, healthy (overview zoom) | `#fafbfc` | `#1a1e23` | was health-coloured pastel for every state |
| building fill, warn | `--fw-surface-warning` `#f9eed9` | `#2c2313` | **outline only**: `--sig-warn` 2px, dashed 4 2 |
| building fill, down | `--fw-surface-error` `#fbe7e8` plus 45° hatch in `--sig-down` at 0.35 | `#33191b` plus hatch | solid outline `--sig-down` 3px, plus a centroid chip (see below) |
| building fill, unknown | ground plus 45° hatch | same | do not fake "blue = unknown" (`#cfe0fb` now) |
| building outline, healthy | `#3d4450` 1px | `#8f96a0` 1px | |
| room fill | `#ffffff` | `#1a1e23` | |
| corridor fill | `#f1f3f5` | `#15181c` | |
| stair | `#e5e8ec` plus step lines `#5f6774` | `#1e2227` plus `#8f96a0` | direction by **arrow glyph**, not violet/orange hue (`:614,636` now `#d0bfff`/`#ffd8a8`/`#7048e8`/`#d9480f`) |
| void | transparent plus hatch `#b9c0c9` | hatch `#3a4048` | |
| wall/room line | `#5f6774` 1.2px | `#6a717b` 1.2px | corridor line `#8b929d` 1px |
| door leaf | `#5f6774` 2px | `#8f96a0` | was brown `#8d5524` |
| room text | `#14171c` | `#e7e9ec` | was blue `#0b4a8f` |
| label halo | `#fafbfc` | `#0e1013` | |
| room tint by status (floor zoom) | warn/down tints as for buildings, 0.9 opacity | same | only abnormal rooms get tint |
| floor highlight `floorColor` (`:605`) | `#ffffff` with 1.5px `--sig-select` outline | `#1e2227` plus outline | was yellow `#ffec99` (reads as warning) |
| editor grid minor/major | `#d4d8de` / `#aab1ba` | `#22262c` / `#30353c` | |
| user `p.color` | kept as user data, still dimmed by `D()` in dark | | see open question 4 |

**Building and room warn/down need a non-hue cue.** Under deutan they collapse (warn/down 1.20). The cues:
- **Outline:** warn is dashed; down is solid, heavier and hatched.
- **Centroid chip:** a symbol layer at the building/room centroid, using the same SDF glyph vocabulary as 4.2. It shows a filled down glyph plus a count ("3") on `--fw-ink`, or the warn notch glyph.
- The chip is the one element readable from across the room on Kiosk.
- Unknown is hatched in neutral with no chip.

`editor/consts.ts:4` DEF becomes: building `#e5e8ec`, floor `#ffffff`, room `#ffffff`, corridor `#f1f3f5`.

### 4.2 Device glyphs (`MapView.tsx:66,680-698`)

**Mechanism.** Replace the `circle` layers with one `symbol` layer using **SDF icons**: `map.addImage(id, img, { sdf: true })`, drawn once from 5 SVG shapes at 2x. Paint `icon-color` from status and `icon-halo-color` from the label halo.
- SDF recolours a single shape. It cannot draw a dashed hollow outline or the warn notch.
- Those need their own images: per shape, `-hollow` (unknown) and `-notch` (warn) variants, which are non-SDF or a second SDF overlay layer.
- Keep the layer ids `devices` and `devices-hit`, so click handlers and `interactiveLayerIds` keep working. `devices-hit` stays a transparent circle.

**Type is coded by shape, in one colour.** This removes F4.

| type | shape |
|---|---|
| router | circle |
| switch | square |
| AP | upward triangle-fan (wifi wedge) |
| server | tall rectangle |
| other | diamond |

**Status is coded by fill, size and added mark:**

| status | fill | stroke | size | extra |
|---|---|---|---|---|
| normal | `--sig-normal` | 1.5px halo | 14px | none |
| unknown | **hollow** (halo fill) | `--sig-unknown` 2px, dashed | 14px | none |
| maintenance | `--sig-maint` | halo | 14px | wrench badge (existing `Marker`, `MapView.tsx:700`) |
| warning | `--sig-warn` | halo | 16px | small "!" notch top-right |
| down | `--sig-down` | halo | 18px | static outer ring 26px `--sig-down` at 0.35, plus the attention pulse from 3.5 rule 4; replaces `devices-down-halo` `:681-687` |
| selected | unchanged fill | 3px `--sig-select` ring at 24px | - | replaces orange `#e8590c` at `:695` |

- Impact highlight (`:270`) uses `--sig-down` at 0.3 fill.
- Path/trace highlight uses `--sig-select` (accent) and **not** amber (fixes F5).
- Labels (`:698`): 11px (was 10), `--fw-fg` with halo.

### 4.3 Links (`MapView.tsx:651-659`, `Topology.tsx:30,123`)

Kind is coded by **line style and weight**, not hue:

| kind | light | dark | style |
|---|---|---|---|
| UTP | `#5f6774` | `#8f96a0` | solid 2px |
| fiber | `#3d4450` | `#c3c8cf` | solid 3px plus 1px gap casing (double-line look) |
| wireless | `#5f6774` | `#8f96a0` | dash 2 2, 2px |
| backbone (`bb`) | `#14171c` | `#e7e9ec` | 4.5px |
| down (any kind) | `--sig-down` | `--sig-down` | keeps its kind style, plus a 6px `--fw-surface-error` casing |
| degraded/warn | `--sig-warn` | `--sig-warn` | keeps kind style |
| riser (`:659`) | ring `#3d4450` (down: `--sig-down`) | | was fiber orange |

Editor draft, guides, snap and size (`:641-646`, currently `#e8590c`, `#ae3ec9`, `#12b886`) all use `--sig-select`. Size guide is dashed accent; snap is an accent ring.

### 4.4 Topology (@xyflow, `Topology.tsx`)

- Node card: `bg-(--color-bg)`, 1px `--fw-border`, `rounded-ctl`. The type glyph is the same SDF shape (as an inline SVG) in `--fw-muted`. Remove the `ACCENT` type hues at `:28`.
- **Health** (`:48`):

| health | encoding |
|---|---|
| ok | no colour; border `--fw-border` |
| degraded | 2px `--sig-warn` left edge plus "Terganggu" text |
| split | **dashed** 2px `--sig-down` border plus "Terpisah" |
| down | solid 2px `--sig-down` border, `--fw-surface-error` fill, "Mati" |
| unknown | dashed `--fw-neutral` border |

- Ring group (`:33,93`, `RING_COLOR #7048e8`, `rounded-2xl border-2`): 1px dashed `--fw-border-strong` frame, `rounded-frame`, label in `--fw-muted`. No violet.
- MiniMap (`:337`): nodes in `--sig-normal`, down nodes in `--sig-down`.
- Tiny chips (`:77,79,344` at 9-10px) move to `--text-micro` (11px) with `rounded-chip`.
- Legend (`:487`): drawn line samples with the same dash and weight as 4.3.

### 4.5 Fixed-palette surfaces

- **PDF report** (`report.ts`): always `MAP.light`, whatever the theme. Header row fill `#e5e8ec` (was `#dee2e6`). Device type is printed as a shape, not a hue (`:74,145`).
- **Kiosk** (`Kiosk.tsx`): dark theme forced by default (a wall in a lit room still reads better dark; open question 5). Sizes come from `--text-wall`, radius `frame` 12 (was `rounded-2xl` at `:55,144`). Motion follows 3.5 rule 4.

---

## 5. StatusBadge copy (Indonesian, sentence case)

`StatusBadge.tsx:6-11`: `UP/DOWN/WARN/N/A` become **Normal / Mati / Peringatan / Tak diketahui**, plus **Pemeliharaan** if maint is added.

- The icon stays (already `XCircle`/`AlertTriangle`/`CheckCircle2`/`HelpCircle`), so meaning never rests on colour.
- Shape `rounded-chip`, text `--text-micro` 500, no tracking.
- The down variant drops `ring-1` (`:38`) and uses a solid `--fw-error-fill` with `--fw-on-fill` text, so it is the only filled badge (salience).

---

## 6. Ranked proposals (summary)

**P0:**
1. Collapse 4 colour systems into `--fw-*` via shims (F1, F2).
2. New palette in `tokens.css` (2.1).
3. `mapPalette.ts` plus parity test (2.6, F3).
4. Device type by shape, status by fill and size and mark, via SDF symbol layer (4.2, F4, F5).
5. Highlight off the amber hue, split differs from down (F5).

**P1:**
1. Remove glass and blur (F6).
2. Radius codemod (F7).
3. Type scale and face, kill sub-11px text (F8).
4. StatusBadge Indonesian (F9).
5. Shadow rules (F10).
6. Links by line style (4.3).
7. Building and room drafting fills (4.1).
8. RSSI single-hue ramp.

**P2:**
1. Accent hue move from 262 to cobalt (F11; included in the new palette).
2. Topology ring frame.
3. Peer identity tints.
4. Kiosk wall scale.
5. Map glyph font question (F12).
6. Skeleton motion.

---

## 7. Top 10 actions, in order

1. **Shim first, palette in one commit.**
   - Rewrite `tokens.css:54-101` with 2.1 (light and dark), and add `--fw-chart-3..5`, `--fw-ink`, `--fw-on-ink`, `--fw-*-fill`, `--fw-on-fill`, `--map-ground` and `--sig-*`.
   - Add `--color-chart-3..5`, `--color-ink` and the fill colours to `@theme inline`.
   - In `index.css`, alias `--color-dash-*`, slate/primary/red/emerald/amber and `--status-*` per the shim table (500-700 map to `*-fill`).
   - **Repoint, do not delete**, the dark hacks: `--color-white` (`:97`) becomes `var(--fw-bg)`; `.text-white` (`:217`) becomes `--fw-on-fill`; `.on-ink` (`:220-224`) becomes `--fw-on-ink`; body (`:215`) and the MapLibre overrides (`:226-234`) move onto tokens.
   - Codemod the text uses `text-(primary|red|emerald|amber)-[5-7]00` to the text tokens.
   - Fix `Shell.tsx:52` (`bg-(--color-error) text-white`, 2.52:1 in dark): use `--fw-error-fill`.
   - Dark mode must keep working at this step. Check both themes on every page before committing.
2. **`src/mapPalette.ts` plus parity test**, then move every map literal into it: `MapView.tsx:37,66,121-127,270,527,600-698`; `Topology.tsx`; `Ruler.tsx`; `report.ts` (light only); `basemap.ts:45`; `consts.ts:4`; `inspectors.tsx:37`; `collab.ts:43`; and the legends at `Insights.tsx:306` and `Topology.tsx:487`.
3. **Device SDF glyph layer** (type = shape, status = fill, size and mark). Remove `deviceColor` and the type hues in Topology and report.
4. **Status encoding pass:**
   - Split differs from down; path trace becomes accent; impact becomes down.
   - Buildings and rooms are grey when healthy and tinted only when abnormal: warn is a dashed outline, down is hatched with a centroid chip, unknown is a neutral hatch.
   - Link kind is coded by line style.
5. **Kill glass:** `.glass-bar` (`Shell.tsx:148`, `tokens.css:103-115`) and `ui.ts:27-28` become opaque plus `--shadow-float`. Delete `--fw-glass`.
6. **Type:** install Plex Sans and Plex Mono (or confirm Geist); set the 8-step scale; codemod all `text-[8-15px]`; remove tracked caps.
7. **StatusBadge:** Indonesian sentence-case labels, `rounded-chip`, filled only for down.
8. **Radius and shadow codemod:** the 4-step radius; no `shadow-xs` on controls; one float and one modal shadow.
9. **Codemod call sites off the shims,** file by file: `DevicePanel` (67), `ui.ts` (60), `Insights` (51), `Topology` (40), `DeviceDetail` (38), `DigitalTwin` (28) and the rest. Then delete the shims, the `dash-*` set, and the repointed `--color-white`, `.text-white` and `.on-ink` rules.
10. **Motion and Kiosk:** finite attention pulse on new critical, static under reduced motion; Kiosk wall scale; skeletons without pulse. Verify with a colour-blind simulation screenshot of the map (deutan) in both themes.

---

## 8. Open questions for the owner

1. **Font:** IBM Plex Sans plus Plex Mono (new dependency, more character, engineering feel), or Geist plus the existing Geist Mono (no new mono dependency, blander)?
2. **"Up = graphite" on the map:** healthy devices show no green on the map, only abnormal ones are coloured. Do NOC staff accept that? Green would stay in badges and text.
3. **Status words:** Indonesian (Normal / Mati / Peringatan / Tak diketahui), or keep the NOC jargon UP/DOWN in sentence case ("Up", "Down")?
4. **Stored colours:** existing rooms and floors in SQLite/Yjs hold the old pastel `p.color`/`floorColor` (`#a5d8ff`, `#ffec99` and others). Options:
   - (a) at render time, treat a stored value equal to an old DEF as "no colour" and use the new drafting fill;
   - (b) a data migration (needs a prod DB backup first);
   - (c) leave them.

   Recommendation: (a), with no data touched.
5. **Kiosk:** force dark on the wall display, or follow the system?
6. **Map label face:** self-host PBF glyphs for Plex so the map matches the UI, or keep the openfreemap `Noto Sans` (no infra change)?
7. **Accent:** cobalt `#2353c4`/`#86a5f4` as the single accent. Is there a Polines brand colour that must win instead?

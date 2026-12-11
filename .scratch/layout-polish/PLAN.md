# Layout polish + motion: PLAN

Repo `/opt/campus-netmap`, base `alpha` @ a1822b8. Integration branch: `layout-polish` (from a1822b8).
Goal: zero sloppy, clipped or misaligned layout on every route and state. Motion at frontier-app level (Linear/Raycast/Arc): 120–260 ms, calm, never bouncy. Hairline structure. Everything stays inside the Shell SPA: inline expansion, no new dialogs or overlays. UI copy stays Indonesian.

`SP=/tmp/claude-1000/-opt-campus-netmap/e4b60d75-a1d8-4bfd-a5e5-7e818b4a27fe/scratchpad`
Evidence: owner shots `.scratch/layout-polish/user-shots/*.png`. Before shots and detector output: `$SP/shot/before2/` (`report.json` is the source of truth; `summary.txt` keeps only 25 lines per route).

---

## 0. Verification harness (W0 sets it up before page work)

T0. Copy `$SP/tools/{detect.js,shoot.mjs,run.sh}` to `.scratch/layout-polish/tools/`. Never copy `labpass` there. Reference it by path only (`$SP/tools/labpass`). Change `run.sh` so the tools dir comes from an argument or `$TOOLS`.

T1. Allowlist hook in `detect.js`. Skip TRUNC and CLAMP when the element has a `title` attribute or sits inside `[data-trunc-ok]`. Every other category (CLIPX, CUT, SPILL, OVERLAP, OFFSCREEN, HSCROLL) is never allowlisted. Raise the 80-line cap to 400.

T2. Hidden states in `shoot.mjs`. Add a `STATES` list, each entry `name|url|click-selector?`. Shoot these as well as the 13 routes:
`alarm-riwayat|/alarm?tab=riwayat` [OWNER-3] · `alarm-maint|/alarm?tab=maintenance` · `alarm-anomali|/alarm?tab=anomali` · `akses-peran|/akses?tab=peran` · `akses-log|/akses?tab=log` · `akses-detail|<first a[href^="/akses/"]>` · `laporan-30|/laporan?hari=30` · `twin-live|/digital-twin|role=tab[name=Live]` · `twin-alat|/digital-twin|role=tab[name=Alat]` [OWNER-4] · `perangkat-filter|/perangkat|button:has-text("Jenis, gedung, urutan")`.

T2b. Extra checks in `detect.js` and `shoot.mjs`:
- TABFIT: report every `[role=tab]` whose right edge exceeds the viewport width with no scrolling. The OFFSCREEN check skips scroll ancestors, so it cannot catch AL4.
- Add `1920x1080` to SIZES for the `laporan*` and `lapdetail*` states (the owner's shot implies a viewport of about 1920).
- `OWNER=1` mode: take `locator(sel).screenshot()` crops into `owner-n.png`:
  - OWNER-1: the SLA table section (`section` containing "SLA dan uptime").
  - OWNER-2: the alarm listbox `[role=listbox][aria-label="Daftar alarm"]` on `/alarm`.
  - OWNER-3: the same listbox on `/alarm?tab=riwayat`.
  - OWNER-4: the SPOF section (`section` containing "Risiko redundansi") on twin-alat, after `scrollIntoView`.
- Login: `shoot.mjs` reads `/tools/labpass`. Mount the password separately, with `-v $SP/tools/labpass:/secret/labpass:ro` and `PASSFILE=/secret/labpass`.

T3. `check.py <outdir> [route-prefix…]`. It reads `report.json` and prints a count per category per key. It exits 1 if any non-allowlisted defect remains for the given prefixes. This is the done predicate. It replaces reading `summary.txt`.

T4. Lab server per worktree. Build the image: `docker build -t campus-netmap:lp-<w> .`. Copy the data: `cp -a $SP/labdata $SP/lab-<w>`. Run: `docker run -d --name lp-<w> -p 127.0.0.1:<port>:5173 -e NETMAP_DATA=/data -v $SP/lab-<w>:/data campus-netmap:lp-<w>`.
- Ports: W0 5200, W1–W7 5201–5207.
- Shoot: `TOOLS=… .scratch/layout-polish/tools/run.sh $SP/shot/<w> http://127.0.0.1:<port>`.
- Motion check: set `MOTION=1`. Default shots use reduced motion.
- The beta and lab setup is an image build plus live SQLite. There is no HMR. Never commit lab data. `.scratch/` is untracked, so `git add` explicit paths only, never `-A`.

T5. Gate, inside docker only (host Node is 18 and its `node_modules` is stale):
`docker run --rm -v $PWD:/w -w /w node:22 sh -c 'npm ci && npm run typecheck && npm run lint && npm test'`.
Run the full suite every time.

T6. After W0 merges, the orchestrator shoots `$SP/shot/after0/`. Wave 1 is judged against `after0`, not `before2`.

The orchestrator alone runs `graphify update .` and edits `scripts/ui-gate.colors`, once per merged wave. Workers never touch `graphify-out/` or `ui-gate.colors`.

---

## 1. Design rules (measurable)

**D1. Spacing (4px base).** Allowed steps: 4, 8, 12, 16, 24, 32.
- Panel padding: 16. Panel header to body: 12. Gap between panels: 16.
- Page gutter: px-8 at sm and up, px-5 below sm.
- Rows: py-2.5 px-3 for dense lists, py-3 for panel lists.
- No ad-hoc `mt-0.5`/`mt-1` stacks inside rows. Use `gap-*` on a flex column.

**D2. Type scale (tokens already exist).** Use exactly these sizes:

| Role | Size | Class or component |
|---|---|---|
| Page title (h1) | ≈24px | `PageHeader` / Astryx `Heading level=1`, same everywhere. All four split pages (Perangkat, Alarm, Laporan, Akses) get a compact band `PageHeader density="compact"` above the split, and the h1 lives there. Each list header becomes a 13px label, not an h1 |
| Panel title | 16/22 | `text-title font-title` |
| List-header and section label | 13/20 | `text-body font-title`, count right-aligned in `text-caption` muted tabular |
| Row title | 13/20 | `text-body` (semibold only for an open or unresolved item) |
| Meta | 12/16 | `text-caption`, muted |
| KPI value | 28/32 | `text-value font-figure` |

- Remove every other panel-title size. Examples: Laporan's local `Panel` uses a 14px h3, and `Panel` uses Astryx `Heading level=2` at ≈22px.

**D3. Panel anatomy (`components/Panel.tsx`, the single panel).**
- Header grid: `[title+subtitle | meta]`.
- Subtitle: `line-clamp-2` with `title`.
- Meta: right-aligned, `shrink-0`. It wraps under the title when the panel container is under 28rem (`@container`, `@md:` flex-row).
- Optional footer: a hairline top strip (`rule-t pt-3`).
- Footer links are left-aligned ghost buttons, each with a trailing `ArrowRight`, gap 4. They never float with `justify-between`.

**D4. List-row anatomy (new `components/Row.tsx`, used by every list).**
- Grid: `grid-cols-[var(--lead)_minmax(0,1fr)_auto] gap-x-3 items-center`.
- `--lead` is a fixed width: 16px for a dot or icon, `5rem` for a text badge. Every badge in one list therefore starts at the same x, and so does every title.
- Line 1: the title, truncated on the text element itself, with a `title` attribute.
- Line 2: `<Meta items={[…]}>`. Items are joined by `·` separators (aria-hidden, muted, mx-1.5). Falsy items are dropped. All items are `shrink-0` except the last, which truncates and carries a `title`.
- Trail column: right-aligned, `tabular-nums`, `whitespace-nowrap`. The primary value is on top; an optional caption sits under it.
- Trailing actions in one list have equal widths (`min-w-28` wrapper with `[&>*]:w-full`), or are icon-only with an aria-label.

**D5. Table anatomy.**
- Numbers: right-aligned, `tabular-nums`, `whitespace-nowrap`.
- Status or warning icons live in a fixed 16px slot to the LEFT of the number, so the digits line up. When there is no icon, the slot is empty.
- Name column: the name on line 1 (nowrap, truncate with `title`), the count or context as a caption on line 2. This holds for EVERY row, never mixed inline and wrapped.
- A table renders only when its container is at least `@3xl` (48rem) for up to 6 columns, or `@4xl` (56rem) for 7–8 columns. Below that, use stacked card rows, following the Laporan `RowsView` pattern. No horizontal scroll inside tables.
- Column widths are explicit. The Astryx Table appears to split width equally (likely `table-layout: fixed`): six columns at about 123px each at 1440, and about 190px each in the owner's wider shot. Under a fixed layout, `min-w`, nowrap or a fixed slot inside a cell cannot widen the column.
  - First, confirm: extend `tools/dbg.mjs` to print `getComputedStyle(table).tableLayout` and the `th`/`col` widths.
  - Then set widths through the `TableColumn` API if it has a `width` field (check the TS types or typecheck in docker). If it does not, set the width on the header cells. Inner `min-width` alone fixes nothing.
  - Budget per column: name flexible; Uptime ≥ 12rem; other numbers 6–8rem.

**D6. Precision.**
- Uptime and availability: at most 2 decimals ("16,63 %").
- Coverage: 1 decimal. Latency: 1 decimal. Counts are integers.
- Number and unit never wrap apart.
- Write multiplicity with "×" ("3× Telegram").
- CSV, PDF and export precision stay unchanged.

**D7. Long text.**
- 1-line truncate with `title` for: row titles, meta tails, hostnames and locations.
- `line-clamp-2` with `title` for: KPI notes, panel subtitles, anomaly type names, kiosk building names.
- Wrappers never truncate: put `truncate` on the element that holds the text. A `div.truncate` around `<Text>` or `<StatusText>` causes CUT, which is the Pemantauan bug.
- Data such as "(salin) (salin)" is real. Layout must survive it; data edits are out of scope.

**D8. Responsive.**
- Sidebar: expanded at 1280 and above. Auto-collapsed to the rail at 1024–1279 (the user can still expand it, as a session override). The mobile drawer below lg is unchanged.
- Split list: `lg:w-88 xl:w-96`.
- Two-column panel rows (8/4, 7/5, chart plus side list) split only at `xl`. Below that, stack full width.
- Card grids inside panels use `@container` queries, never viewport breakpoints: 2 columns at `@lg` (32rem), 3 at `@4xl`.
- KPI strips: 4 columns at `@3xl`, otherwise 2.
- Width 390: the page header's actions wrap under the title. All tabs are visible, and the active tab is scrolled into view. Segmented controls are full width with equal items. No HSCROLL.

**D9. Hairline structure (tokens.css only).**
- `--rule-w: 1px`, with `@media (min-resolution: 2dppx) { --rule-w: 0.5px }`.
- `--color-hairline`: `color-mix(in oklab, var(--fw-border), var(--fw-bg) 25%)` at 1x, and `var(--fw-border)` at 2dppx (thinner, so full strength).
- Map it in the `@theme` bridge, so `border-(--color-hairline)` works.
- Utilities: `rule-t`, `rule-b`, `rule-l`, `rule-r`, `divide-rule` (`& > * + *`), plus `tree-mid` and `tree-last` (an L connector in the lead column: a vertical and a horizontal hairline drawn by `::before`/`::after`).
- Name choice: the `--hairline-*` namespace belongs to the Hairline figure library (`--hairline-plate`, and others), so the rule tokens must not use it.
- Use these for STRUCTURE only: row separators, table rows, sidebar section breaks, panel header and footer, the split-band bottom, KPI dividers, the twin panel footer, kiosk pane headers. Control borders (inputs, buttons) keep `--color-border`.

**D10. Empty and idle states.**
- An empty split detail pane renders `<SplitEmpty figure label title description />`. It shows the figure (`EmptyFigure page`, `surface="var(--color-bg)"`), the title in `text-title`, the description in `max-w-sm` muted, and a key-hint row: `<Kbd>J</Kbd> <Kbd>K</Kbd> atau panah untuk berpindah`.
- It is vertically centred at 40% of the pane height.

**D11. Anti-slop.** No gradients, glows, uppercase tracked labels, emoji, pulsing, `transition-all`, or new raw colors. New colors go in `tokens.css` only.

### Motion system (all in `tokens.css` and `motionTokens.ts`)

Everything turns off under `prefers-reduced-motion`: the CSS kill switch covers CSS animations, and WAAPI calls must check `matchMedia` themselves. Animate only transform and opacity, plus clip-path where noted. Easing is `--motion-ease-out`. Never animate the MapLibre or three canvas, its size, or its container's transform.

| ID | Name | Spec | Implementation |
|---|---|---|---|
| M1 | route-fade | old: opacity to 0 in 120ms. New: opacity from 0 and translateY(4px) to 0, 200ms, 40ms delay | View Transitions. `navigate()` transitions by default only when the first path segment changes, and never for `replace`, query-only or J/K navigation. Popstate gets the same rule (wrap its setState). `view-transition-name: page` goes on the Shell content wrapper (unique). `::view-transition-*(root)` animation is none, so the sidebar and topbar stay still. The existing `netmap-map` morph must keep working. Files: `router.ts`, `Shell.tsx`, `tokens.css` |
| M2 | split-glide | the selection highlight (surface-accent plus a 3px accent bar) slides between rows, 180ms | Lives entirely in `SplitPane`. One absolutely positioned layer inside the scroll container, spanning the list height. The highlight is a `clip-path: inset(top 0 bottom 0)` transition, so no height tween is needed. Measure `[role=option][aria-selected=true]` relative to the container on `detailKey` change, on ResizeObserver, and on MutationObserver(childList). Set `data-glide-ready` on the container. The CSS `[data-glide-ready] [role=option][aria-selected=true]{background:transparent;border-left-color:transparent}` (unlayered, beats utilities, no `!important`). It must coexist with `content-visibility` and `data-pending` outlines. Hidden in print |
| M3 | tab-glide | the active tab underline slides, 200ms | CONDITIONAL. W0 inspects the rendered Astryx `TabList` DOM (after `npm ci` in docker, `npx astryx component TabList`, then render in vitest/jsdom). If Astryx has an indicator element, transition its transform. Otherwise a `Glide` wrapper draws a 2px underline with a clip-path glide and hides the native one through an attribute selector. No swizzling. If the native style cannot be neutralised without `!important`, skip and log it in §6 |
| M4 | seg-glide | the segmented thumb slides, 180ms | CONDITIONAL, same method as M3, for `SegmentedControl`: a clip-path inset with `round var(--radius-inset)` on a full-width thumb layer |
| M5 | detail-enter | the detail pane content fades in, opacity 0 to 1 in 160ms | WAAPI in `SplitPane`, on `detailKey` change. Opacity only, because the detail pane can contain a map. No remount: do not add a `key` |
| M6 | pop | popovers and menus scale from their origin: opacity 0 and scale(.97) to 1, 140ms | `@utility pop` with `transform-origin: var(--pop-origin, top right)`. Shell `StatusPill` (W0). Twin floating menus (W7, optional) |
| M7 | rail | sidebar labels fade, 120ms | No width tween. If Astryx tweens the width, disable it through an attribute selector and refit the map once on `transitionend` or after 220ms |
| M8 | row-hover | hover background, 120ms | `transition-[background-color] duration-(--motion-dur-fast)` on `SplitOption`, `ListRow` and table rows |
| M9 | fade-in | a skeleton swaps to content, opacity 160ms | `@utility fade-in`. Workers put it on the root that replaces a skeleton |
| M10 | tick | a number changes: opacity .4 to 1 and translateY(2px) to 0, 160ms | `<Ticker value>` in `Row.tsx` (a span keyed by value, with the `tick` keyframe). Use it for KPI values and counts. NOT for clocks, "x dtk lalu", or values that change every second |
| M11 | expand | rows revealed inline ("Tampilkan N lainnya", disclosure bodies) | the existing `enter` utility with `--i` stagger (capped at 8) |
| M12 | toast | Astryx Toast | Verify that Astryx animates it. If it does not, add `pop` from the bottom. No other change |

---

## 2. Defect list by route

Tags: [OWNER-n] marks the owner's screenshots. Each owner shot is a hard acceptance item. ⟶ names the owning file(s).

**Global (W0)**
- SH1. The sidebar stays 260px wide at 1024. That squeezes every page, and it is the root cause of most 1024 TRUNC, including Ringkasan's 17px building names. ⟶ `Shell.tsx` (D8)
- SH2. Page header styles differ: Alarm, Anomali, Ringkasan and Pemantauan use a ≈26px h1; Akses uses a small h1; Perangkat and Laporan have only a list header. ⟶ `PageHeader.tsx`, plus each page adopts it (D2)
- SH3. Panel title sizes are inconsistent: Panel is ≈22px, Laporan's local panel is 14px, list headers are 14–15px. ⟶ `Panel.tsx`, `Laporan.tsx` (D2, D3)
- SH4. Nothing animates: route changes, split selection, the detail pane, tabs and segmented controls all jump. ⟶ M1–M5
- SH5. Empty detail panes are a bare text block (Pilih perangkat, Pilih alarm, Pilih pengguna). ⟶ `SplitPane.tsx` `SplitEmpty` (D10)
- SH6. KPI notes truncate at 1024 and 1280 ("dari terdeteksi sampai ditutup", "ditandai admin bukan masalah", "reboot terakhir 17 Nov"). ⟶ `StatStrip.tsx`: notes use `line-clamp-2` with `title`
- SH7. No hairline system; divider weights are ad hoc. ⟶ `tokens.css` (D9), then the shared components

**Ringkasan `/` (W1: `Overview.tsx`, `MapPanel.tsx`)**
- RK1 [1024]. The building cards collapse: the 2-column grid sits inside a 276px column, so names show at 17px ("LTT", "GKS UPA Bahasa"). ⟶ MapPanel: an `@container` grid, 2 columns only at `@lg`
- RK2 [1280]. "30 perangkat, 3 mati, 1 perlu dicek" truncates. ⟶ Card layout: name in row 1 with the status dot and label on the right; meta in row 2 spanning the full width
- RK3. "Perlu perhatian" buttons have different widths ("Buka detail" vs "Buka alarm"). ⟶ Fixed `min-w-28` trailing column (D4)
- RK4. The footer links "Semua alarm / Semua perangkat" float as loose text. ⟶ Panel footer anatomy (D3)
- RK5. "Peta kampus" is a large h2 while "Perlu perhatian" is a small label. ⟶ D2 scale: section label with the count on the right
- RK6 [1024]. The map panel subtitle wraps to 3 lines beside "Buka digital twin". ⟶ Panel meta wraps under the title on a narrow container; subtitle clamp-2
- RK7. Mini-map labels overlap ("Mushola" over GKT, "Lab Sipil" over GKS, "Parkir Elektro" over the SB outline). ⟶ MapPanel label layer: `text-padding: 4`, `text-max-width: 7`, size interpolated by zoom
- RK8. The "+6 lainnya di Perangkat" link is replaced by an inline expansion, "Tampilkan 6 lainnya" (M11). Keep the Perangkat link inside the footer
- RK9. Status numbers (Online 140/149, Alarm terbuka, Latensi): use `<Ticker>` and tabular figures

**Perangkat `/perangkat` and detail `/perangkat/AP-1` (W5: `pages/Devices.tsx`, `pages/DeviceDetail.tsx`)**
- PR1. The "Jenis, gedung, urutan" disclosure reads as floating text. ⟶ A disclosure row with a chevron, an active-count chip, hover background, and a hairline below; the body opens with `enter`
- PR2. The empty detail pane. ⟶ `SplitEmpty` with figure `Cabinet` ("Pilih perangkat")
- PR3. Perangkat has no page band; its h1 is the list header "Perangkat 149 dari 149". ⟶ Add the compact band (D2): an h1 "Perangkat" with the subtitle "140 online · 9 mati · 3 peringatan AI". The list header becomes a 13px label with the "149 dari 149" count. Same anatomy as Alarm, Laporan and Akses
- PR4. Rows follow the D4 anatomy: lead = device icon in a 16px slot; meta "10.0.1.11 · LTB · Lantai 1"; trail = the status dot and label with the latency under it, right-aligned and tabular
- DT1 [1280]. "reboot terakhir 17 Nov" truncates (fixed by SH6). Verify only
- DT2 [390, 1024]. The "Antarmuka dan port" table header wraps ("Antarm uka", "Te1/1/1 uplink" on 2 lines). ⟶ D5: card rows below `@xl`
- DT3. Header: "AP1 · Normal" plus the IP chip plus "Access point, …" in one row. "Lihat di peta" drops to its own row at 1024. ⟶ `PageHeader as="h2"` with a badge; actions on the right and wrapping under the title at narrow widths; the IP and copy button go in the meta row
- DT4. AI normal strip: three loose texts at 1440 that stack unevenly at 1024. ⟶ One `ListRow`: lead dot, title "Tidak ada anomali…", meta on the right as a caption

**Alarm `/alarm`, `/alarm/218` and the tabs (W2: `Alarms.tsx`, `AlarmSplit.tsx`)**
- AL1 [OWNER-2/3]. The child "Terdampak" rows are indented with no tree structure. ⟶ Child rows get `tree-mid`/`tree-last` hairline elbows in the lead column (20px indent). The visible meta drops the word "Terdampak" and keeps an sr-only "terdampak oleh {parent name}". The parent keeps "N terdampak" in its meta
- AL2 [OWNER-2/3]. The meta line "Terbuka 03 Des, 21.50 1 terdampak 3× Telegram" is crowded and unseparated. ⟶ `<Meta>`: "Terbuka · 03 Des, 21.50 · 1 terdampak · 3× Telegram". The status dot moves to the lead column. The duration stays as the right-aligned trail
- AL3 [1024]. The status segmented control truncates ("Semua (…"). ⟶ Labels become "Semua", "Terbuka", "Ditangani", "Diredam", each followed by a separate tabular count span (no parentheses); full width, equal items
- AL4 [390]. The "Anomali 3" tab is offscreen. ⟶ All four tabs fit at 390 (tighter padding below sm), without scrolling; the detector must show 0 TABFIT and 0 OFFSCREEN (the same check applies to Akses tabs)
- AL5. The page header is ≈26px with a long subtitle, and the counts sit on the right at 1440 but under the title at 1024. ⟶ A compact split band: PageHeader (D2), the subtitle as a single line with clamp-2, the counts as `<Meta>`, and the tabs flush with the band's bottom hairline (`rule-b`)
- AL6. The empty detail pane. ⟶ `SplitEmpty` with figure `Relay` ("Pilih alarm")
- AD1. Detail header: "Buka perangkat" sits top-right, off the title baseline, and the action row wraps unevenly at 1024. ⟶ `PageHeader as="h2"` with a status badge; actions in one wrapping row: Tangani (primary), Tambah catatan, Sorot dampak di peta, then Buka perangkat
- AD2. The "Garis waktu" timeline: only the first step has a time, so the right column is ragged, and the dots do not sit on the rail. ⟶ Every step gets a time column (or "–"); the dots are centred on a hairline rail
- AD3. "Perangkat terdampak": a lone row with a large empty gap. ⟶ D4 rows with `divide-rule`; the "Perangkat" `dl` becomes a 2-column grid with a hairline between rows
- AD4. The Riwayat, Pemeliharaan and Anomali tabs: apply D4 and D5. The detector must be clean on the alarm-riwayat, alarm-maint and alarm-anomali states

**Anomali `/anomali` (W3: `Anomalies.tsx`)**
- AN1 [1024, 390]. Time cells spill and are cut by the `td` (70 and 63 hits). ⟶ D5: render the table only at `@4xl` (8 columns); below that, card rows
- AN2 [1024]. "Sedang aktif" names truncate ("Pola koneksi klien tid…"). ⟶ The chart and side-list split only at `xl`; titles clamp-2
- AN3 [1440]. "Jenis anomali" wraps to 2 lines in some rows only. ⟶ Clamp-2 with `title` on every row and a fixed row height, or nowrap plus truncate; pick one and apply it to all rows
- AN4. The KPI strip notes truncate (SH6). Check the "3 aktif, 21 kejadian" header meta placement against D2
- AN5. An empty filter result ("Tidak ada anomali yang cocok"). ⟶ `EmptyFigure` with figure `Sieve`

**Pemantauan `/pemantauan` (W3: `Monitoring.tsx`)**
- PM1 [all widths]. "Perangkat tidak merespons": the location text overlaps "+N terdampak" and "Peta", and at 1024 the device names vanish. ⟶ D4 rows. Lead dot. Title = the device name. Meta = "LTB · Lantai 1 · LB.03 · 1 jam lalu" (truncate with `title`). Trail = "+4" with a "terdampak" caption. Then an icon-only Peta button (`IconButton`, aria-label "Buka {name} di peta")
- PM2. "Kejadian status terbaru" rows are clipped by `max-h-80` (CUT), and "Switch 7 kembali normalGKT" has no gap. ⟶ Remove the inner scroll. Show 8 rows, then an inline "Tampilkan semua (N)" expansion (M11). Rows follow D4: lead = the time, mono-width; title = "{name} kembali normal"; meta = the building; trail = StatusText
- PM3 [1024, 1280]. The 8/4 and 7/5 splits squeeze the side panels; the title "Perangkat tidak merespons" wraps to 2 lines. ⟶ Split at `xl` only
- PM4. The KPI grid is hand-rolled (line 282) and differs from the StatStrip used elsewhere. ⟶ Use `StatStrip`
- PM5. The "Triase di Alarm" footer floats. ⟶ Panel footer anatomy
- PM6. All devices normal: `EmptyFigure` with figure `Hub` ("Semua perangkat terpantau normal")

**Laporan `/laporan`, `/laporan/kampus`, `?hari=30` (W4: `Laporan.tsx`)**
- LP1 [OWNER-1] [1440]. The Uptime column is too narrow: "16,629 %" and the warning icon are clipped (SPILL/CUT ×18). Names wrap unevenly ("GKS UPA / Bahasa / (29 perangkat)"). Precision is 3 decimals. ⟶ Design for the detail container of about 796px at 1440 (the table appears only at `@3xl`).
  - Gedung column: the name on line 1 (nowrap, truncate with `title`), "29 perangkat" (no parentheses) on line 2, for EVERY row.
  - Uptime column: the `UptimeBar` at `w-12`, then a fixed 16px icon slot, then "16,63 %" (nowrap, tabular, right-aligned).
  - Cakupan column: the same fixed icon slot to the left of the number.
  - Explicit column widths per D5 (the root cause is equal-width columns). Verify at 1920, 1440 and in the owner's ≈1140px table.
  - Precision: grep `pctOf(.*, 3)` and change each display call to 2 decimals. When uptime is below target, show a FLOOR to 2 decimals, using a local helper in Laporan (`format.ts` is read-only), so 99.996 never prints "100,00 %" next to "Di bawah target". Leave CSV, PDF and export precision unchanged.
- LP2. The local `Panel` (h3, 14px). ⟶ Delete it and use the shared `components/Panel` (D2)
- LP3 [1280, 1024]. Local `Stat` subs truncate ("8 gedung di bawah target", "Sampel pemantauan sebagian"). ⟶ Clamp-2 with `title`
- LP4. Laporan has no page band. ⟶ Add the compact band (D2): an h1 "Laporan" with the subtitle "Target 100 % · 8 gedung di bawah target", and "7 hari / 30 hari" on the band's right. The list header becomes a 13px label. Rows follow D4. Keep exactly one h1. The detector must be clean on laporan-30
- LP5. No data or empty export state: `EmptyFigure` with figure `Plot`

**Akses `/akses` and its tabs (W6: `Access.tsx`, `account/*`)**
- AK1. The header "Akses" is a small h1 and differs from Alarm's. ⟶ The same compact split band as AL5: PageHeader, tabs on the band's bottom hairline, and "Tambah pengguna" on the right
- AK2 [1024]. The role segmented control truncates ("Semu…", "Admi…"). ⟶ Label plus a separate count span, full width, equal items
- AK3. The empty detail pane. ⟶ `SplitEmpty` with figure `Lockers` ("Pilih pengguna")
- AK4. The Peran and Log aktivitas tabs and the user detail: apply D4 and D5 (the log is a table, so the card fallback applies). The detector must be clean on akses-peran, akses-log and akses-detail
- AK5. User rows: lead avatar (fixed), title "nama" plus the "Anda" chip, meta "@username"; trail = the role badge with relative time under it (already close; align it to the grid)

**Akun `/akun` (W6: `Account.tsx`, `account/PasswordInput.tsx`, `account/SettingRow.tsx`)**
- AU1. The content is centred (`mx-auto`), so its left edge does not line up with other pages. ⟶ Left-align at `max-w-4xl` on the standard gutter
- AU2. The eye toggles float outside the inputs. ⟶ Put the toggle inside the field (end adornment), or flush against it with the same height and border. This affects Akses forms too
- AU3. Sections use `rule-t` hairlines. The `SettingRow` grid is label column 16rem and content column `minmax(0,1fr)`

**Digital twin `/digital-twin`, Live, Alat (W7)**
- TW1. The side list's last row is cut under the "Edit peta" footer with no separation. ⟶ The footer gets `rule-t`; the scroll area gets a `scroll-fade-y` bottom mask (W0 utility) and `pb-3`. ⟶ `DevicePanel.tsx`
- TW2 [all widths]. "Tidak ada isu aktif." is CUT by a div. ⟶ Find the clipping ancestor in `PinsSection.tsx`/`DevicePanel.tsx` (a collapsed region with overflow hidden) and make the empty text visible or properly hidden
- TW3. The "3D" toggle reads as floating text under the compass. ⟶ Give it the same chrome and size as the home and compass buttons: a 36px `map-float` square in one column with 8px gaps. ⟶ `MapView.tsx`, ONLY the wrapper span near L1155
- TW4. Building labels collide with outlines and cables ("Lab Timur Listrik", "GKS UPA Bahasa", "Kandok/MST", "Gd. AB Lama"). ⟶ `MapView.tsx` `bld-label` layout only: `text-size` interpolated 11 to 14 over zoom 16 to 18, `text-max-width: 7`, `text-padding: 4`. No filter, source or interactive change
- TW5 [OWNER-4]. In "Risiko redundansi", the "Perangkat" and "Kabel" badges differ in width, so the text starts at different x, and the count is buried in a wrapping sentence. ⟶ `Insights.tsx`:
  - `spofLines` returns `{title, meta, n}` instead of `text`.
  - Title: "Router 9", or "Switch 19 ↔ Router 9", or "Gedung X".
  - Meta: "Titik tunggal", "Kabel tanpa cadangan" or "Uplink tunggal gedung".
  - Layout: D4 with lead `w-20` (badge left-aligned inside it). Trail = `n` (semibold, tabular) with a "perangkat" caption.
  - The click behaviour (`setHl`) is unchanged. The "47 SPOF" header becomes a list-header count.
- TW6. The Live and Alat tab lists: D4 rows, `divide-rule`. Leaderboard numbers are right-aligned and tabular. ⟶ `Insights.tsx`, `Leaderboard.tsx`
- TW7. The Jelajah building cards: the stats block (Gedung/Perangkat/Mati) and the rows follow D4, and the health bar is aligned to the text column. ⟶ `DevicePanel.tsx`
- TW8. Device detail inside the twin (`components/DeviceDetail.tsx`): apply D3/D4, and the KPI notes clamp

**Dinding `/dinding` (W4: `Kiosk.tsx`)**
- DD1 [1280]. "GKS UPA Baha…" truncates and OVERLAPs "Normal". ⟶ The name spans the full tile width with clamp-2 (`maxLines={2}`). Status moves to the footer row, right-aligned, beside "N mati"
- DD2 [1440, 1280, 1024]. The last alarm card and "+19 alarm lainnya" are CUT. ⟶ The list shows a fixed count that fits (5 at lg). "+N lainnya" moves OUT of the scrolling `ul` into a pane footer with a hairline top
- DD3. BUG: the code renders `slice(0, 6)` but shows `+{length - 8}` behind a `> 8` check, so 27 alarms display as "+19" (the truth is 21). ⟶ One `SHOWN` constant used for the slice, the condition and the count. Add a unit test in `tests/kiosk.test.ts`
- DD4. Status-gedung tabs and tiles: hairline pane header (`rule-b`). Keep `size="4xl"` and `hasTabularNumbers`. Kiosk forbids `text-caption`, `text-body` and `font-mono`

---

## 3. Waves and file ownership

### Wave 0: W0 "fondasi" (one worker, merged before Wave 1 starts)

Owns:
- `src/formwork/tokens.css`, `src/index.css`, `src/formwork/motionTokens.ts`, `src/formwork/styles.ts`, `src/formwork/StatStrip.tsx`
- `src/shell/Shell.tsx`, `src/router.ts`, `src/App.tsx`, `src/toast.tsx`
- `src/components/{Panel,PageHeader,SplitPane,TabPanel,Skeletons,EmptyFigure}.tsx`
- NEW `src/components/Row.tsx`, NEW `src/components/Glide.tsx` (only if M3/M4 are feasible)
- `src/ui.ts` (only if needed; `tests/primitives.test.ts` constrains it)
- `tests/emptyFigures.test.tsx`, plus new tests for `Meta`/`Ticker`/route-transition rules
- `.scratch/layout-polish/tools/*` (T0–T3)

Deliver:
1. T0–T3.
2. Tokens: the D9 hairline and rule utilities, `tree-mid`/`tree-last`, `scroll-fade-y`, the M1 view-transition CSS, and the `pop`, `fade-in` and `tick` keyframes and utilities. The unlayered `[data-glide-ready]` override.
3. `Row.tsx`: `ListRow` (props: `lead`, `leadWidth`, `title`, `titleText`, `meta`, `trail`, `trailSub`, `tree?: 'mid'|'last'`, `as`, `className`), `Meta`, `Ticker`, and `NumCell` (icon slot plus value). Tests: `Meta` drops falsy items and renders n−1 separators; `NumCell` always renders the slot.
4. `Panel.tsx`: D2 title (`text-title`, still an `h2`), D3 header, container-query meta wrap, footer strip with `rule-t`. Keep the export API (`title`, `subtitle`, `meta`, `footer`, `className`). Add an optional `footerAlign` only if needed.
5. `PageHeader.tsx`: add `density?: 'compact'` for split bands (title stays h1 at the D2 page scale, subtitle clamp-2, tighter gap). Keep `as`.
6. `SplitPane.tsx`: `SplitEmpty` (D10), M2 glide, M5 detail-enter, M8 hover on `SplitOption`, `rule-b` rows. `SplitOption` gains `tree?: 'mid'|'last'` (applies the utility and the lead indent). The list header gets `rule-b`.
7. `StatStrip`: notes clamp-2 with `title`, `rule` dividers, `Ticker` values.
8. `Shell.tsx`: D8 auto-rail, M1 wrapper name `page`, M6 `pop` on StatusPill, M7, `rule-t` in RailFooter.
9. `router.ts`: the M1 trigger rules, including popstate. The existing explicit `{ transition: true }` callers still work. Add unit tests in `tests/router.test.ts`: segment change transitions; replace, query-only and same-segment changes do not.
10. `EmptyFigure`: add `Relay`, `Lockers`, `Sieve`, `Hub`, `Plot` (`Cabinet` already exists). Verify the exports with typecheck. Keep `w-40`/`w-50`.
11. M3/M4: investigate and implement, or record "skipped + why" in §6.
12. Convert the global page gutter to D1. Every other page that is not split keeps its look apart from the new tokens.

Accept W0:
- The gate is green, and the color ratchet does not rise.
- Shots of all routes show no NEW defects versus `before2`.
- At 1024 the sidebar is a rail. With no page edit, building names are no longer under 40px; only RK2-type meta TRUNC may remain.
- In the MOTION=1 run: switching Ringkasan to Alarm crossfades the main area only. J/K in Alarm slides the highlight without triggering a route fade. Reduced motion shows no animation.
- `before2` → `after0` diff numbers are recorded in §6.

### Wave 1: seven parallel workers (disjoint files; all W0 files are READ-ONLY)

| Worker | Files (exclusive) | Defects | Hairline figures | Motion items applied |
|---|---|---|---|---|
| W1 ringkasan | `src/pages/Overview.tsx`, `src/pages/MapPanel.tsx`, `src/overview.ts` (only if `countsText` must split into parts) | RK1–RK9 | none (keep the existing ones) | M9, M10, M11, M8 on cards |
| W2 alarm | `src/pages/Alarms.tsx`, `src/pages/AlarmSplit.tsx` | AL1–AL6, AD1–AD4 | `Relay` (Pilih alarm); keep `Router` (no active alarms) | M11 (filters), M9, M10 header counts |
| W3 telemetri | `src/pages/Monitoring.tsx`, `src/pages/Anomalies.tsx` | PM1–PM6, AN1–AN5 | `Hub`, `Sieve` | M9, M10, M11 (events expansion) |
| W4 laporan-dinding | `src/pages/Laporan.tsx`, `src/pages/Kiosk.tsx`, `tests/kiosk.test.ts` | LP1–LP5, DD1–DD4 | `Plot` | M9, M10 (Laporan KPIs only; NO Ticker on the kiosk clock) |
| W5 perangkat | `src/pages/Devices.tsx`, `src/pages/DeviceDetail.tsx` (the page) | PR1–PR4, DT1–DT4 | `Cabinet` (Pilih perangkat) | M11 (filter disclosure), M9 |
| W6 akses-akun | `src/pages/Access.tsx`, `src/pages/Account.tsx`, `src/account/*` | AK1–AK5, AU1–AU3 | `Lockers` | M9, M11 |
| W7 twin | `src/pages/DigitalTwin.tsx`, `src/components/{DevicePanel,DeviceDetail,Insights,PinsSection,Hud,Leaderboard}.tsx`, `src/components/MapView.tsx` (ONLY the `bld-label` layout and the 3D toggle wrapper) | TW1–TW8 | none (map context; avoid clutter) | M6 on its own floating menus (optional), M8 |

Read-only for everyone in Wave 1: `alarmView.ts`, `format.ts`, `analysis.ts`, `live.ts`, `splitNav.ts`, every W0 file, and the shared tests (`pages6a`, `pages6c`, `phase7`, `primitives`, `shim`, `render`, `regress*`). Conform to them instead of editing them. If a worker needs a W0 change, it writes it into §6 "W0 follow-ups" and works around it locally. It does not edit the W0 file.

**Every Wave-1 worker must:**
1. Branch a worktree `.claude/worktrees/lp-<w>` from the post-W0 `layout-polish` HEAD.
2. Run `npm ci` in docker (T5).
3. Fix its defects using the W0 primitives (`ListRow`, `Meta`, `NumCell`, `SplitEmpty`, `Panel`, `rule-*`).
4. Convert its structural dividers to `rule-*` / `divide-rule` (D9).
5. Gate green. Commit with a conventional message and NO AI trailer.

**Acceptance, per worker:**
- (a) `check.py` returns 0 TRUNC/CLIPX/CUT/SPILL/OVERLAP/OFFSCREEN/HSCROLL/CLAMP (after the allowlist) for its routes and states, at 1440, 1280, 1024 and 390, in dark and light.
  - W1: `ringkasan*`.
  - W2: `alarm*`, `alarmdetail*`.
  - W3: `pemantauan*`, `anomali*`.
  - W4: `laporan*`, `lapdetail*`, `dinding*`.
  - W5: `perangkat*`, `detail*`.
  - W6: `akses*`, `akun*`.
  - W7: `digital-twin*`, `twin-*`.
- (b) Every owner item it owns is confirmed visually, comparing a 1440 dark crop with the owner shot. The crop is saved to `$SP/shot/<w>/owner-n.png`.
- (c) Every D-rule spot-checked: numbers right-aligned and tabular; one panel-title size; meta uses `·`; badges and lead columns aligned.
- (d) Its named figures render in both themes with a plate matching the surface (no visible box).
- (e) MOTION=1 run: its motion items are visible, and nothing moves under reduced motion.
- (f) No feature lost: every button, link, filter, keyboard path (J/K, Enter, Esc) and query param behaves as before.

### Wave 2: orchestrator integration
1. Merge W1–W7 into `layout-polish`.
2. `graphify update .`; update `scripts/ui-gate.colors` if the count dropped.
3. Full shoot to `after1/`; `check.py` on all keys must be 0.
4. Owner checklist pass: OWNER-1 to OWNER-4, side by side.
5. Fix-ups (W0 follow-ups from §6) as one small worker.
6. Deploy to the lab or alpha only on request.

---

## 4. Intentional truncation allowlist

Mechanism (T1): an element may TRUNC or CLAMP only if it carries `title` (the full text) or sits inside `[data-trunc-ok]`. Allowed sites:
- Split-list row titles and meta tails: device, alarm, user and building names; "IP · lokasi"; alarm notes (1 line).
- Pemantauan "tidak merespons" meta (the location can be "(salin) (salin)…").
- Twin search placeholder (it is an input, so the detector ignores it anyway); breadcrumb current item below lg.
- Clamp-2 sites: KPI notes (StatStrip, Laporan `Stat`), panel subtitles, Anomali type names, Sedang-aktif titles, kiosk building names (`maxLines={2}`), kiosk alarm note (`maxLines={1}`).
- At 390 only: card meta lines in Ringkasan and the twin building list.

NEVER allowed to truncate or clip: numbers and units, status labels, tab and segmented labels, button labels, table headers, count chips, building names in cards at 1024 and above.

---

## 5. Risks and guardrails

**Tests that read source.** Obey these verbatim:
- No `transition-all` anywhere in `src`. Write explicit `transition-[transform,opacity]` or `transition-[background-color]`.
- No `text-[Npx]`.
- No `backdrop-filter` outside `tokens.css`.
- No `shadow-sm`, em-dash or ⚠ in Overview, Devices, pages/DeviceDetail, MapPanel or SplitPane. No ⚠ or ↗ in Laporan, Access or Kiosk. (The `↔` in Insights is allowed.)
- Laporan, Access and Kiosk each keep EXACTLY one h1. A detail header must use `PageHeader as="h2"`; the compact band PageHeader counts as the one h1.
- Regex trap: the test counts `<PageHeader\b(?!\s+as="h2")` as an h1 unless `as="h2"` is the FIRST prop. Write `<PageHeader as="h2" …>` with `as` first. In Laporan and Access, remove any `<h1>`/`Heading level={1}` in list headers when the band is added.
- Overview keeps `<Panel` and `Perlu perhatian`, keeps `useQueryState<Range>('rentang', '24h'`, keeps `/laporan#ekspor`, and does not use `<StatStrip` or `variant="hero"`.
- Kiosk: no `text-caption`, `text-body` or `font-mono`; keeps `hasTabularNumbers`, `size="4xl"`, solar icons and the `StatusDot` import; no `<strong>`.
- `EmptyFigure` keeps `w-40`/`w-50`. `DeviceStatus` is untouched.
- Phase-7 files (DigitalTwin, DevicePanel, components/DeviceDetail, Insights, Hud, …): run `tests/phase7.test.ts` locally. `Hud` keeps `ed.notice` and `role="status"`.
- No raw colors, and no named palette classes (`*-500`, `white`/`black`).
- Before any copy change, grep `tests/` for the string first ("Terdampak", "Telegram", "Perlu perhatian", "Semua (").

**Untouchable code.**
- MapView `interactiveLayerIds`, the pick code (`mapPick.ts`), the twin3d* renderers, the editor/*, and the MapLibre or three canvas or container sizing.
- The `netmap-map` view-transition names (in DeviceDetail, MapPanel and DigitalTwin): exactly one may be on screen at a time; do not add another name to these subtrees.

**View Transitions.**
- Rapid J/K must never start one (replace navigations are excluded).
- A transition that is still running must not block input. Use `skipTransition` on overlap if the API allows it.
- Under reduced motion, call `go()` directly.

**Astryx/StyleX overrides.** Allowed only as attribute or role selectors in `tokens.css`, with a comment, and never `!important`. No swizzling. If M3/M4 are infeasible, skip them and log it.

**Glide and `content-visibility`.** Measure the selected row with `getBoundingClientRect` relative to the scroll container plus `scrollTop`. Re-measure on resize and list mutation. The glide layer is `pointer-events-none`, `aria-hidden` and `print:hidden`.

**WAAPI** (M5) has to check `matchMedia('(prefers-reduced-motion: reduce)')` itself.

**Sidebar auto-rail.** Every page renders its own `<Shell>`, so Shell remounts on each navigation. Keep the narrow-viewport override in `sessionStorage` (key `fw.rail.narrow`), not in `useState`. Do not write the stored `fw.rail` preference when the change comes from the viewport. MapLibre needs one refit after a rail change (the existing `refitMap`).

**Kiosk** is outside Shell, so it does not get the route fade, by design.

**Process.**
- Only the orchestrator runs `graphify update .` and edits `ui-gate.colors`.
- Never commit `.scratch/`, `labdata` or `labpass`.
- Builds and tests run only in docker node:22.
- No new dependencies. No AI co-author trailers.

---

## 6. Log (workers append; newest last)
- W0 (commit 0acf38c on layout-polish): M3/M4 feasibility:
  - M3 tab-glide: DONE, global. Astryx renders one `.astryx-tab-indicator` per tab (abs, 2px, opacity swap). `src/components/Glide.tsx` `useTabGlide()` (mounted once in App.tsx) watches `data-selected` on indicators and plays a WAAPI FLIP (translateX+scaleX from the old indicator, 180ms, old one held at opacity 0). No CSS override, no page edits needed; works for every TabList (Alarm/Akses/Twin/Perangkat/DeviceDetail). Note: Alarm/Perangkat TabLists have no `role=tablist`, so they render `<button data-tab-value aria-current>`, not `role=tab`.
  - M4 seg-glide: NATIVE, no work. Astryx SegmentedControl already slides its lens (`::before`, WAAPI translate+scale via useSegmentedSelectionMotion) and has its own reduced-motion path. Overriding it would need beating StyleX `:not(#\#)x3` specificity, so it is left alone.
  - M7 rail: NATIVE. Astryx railMotion never tweens width (layout snaps, edge clip + label fades). Shell refits MapLibre once per rail change (rAF).
  - M12 toast: NATIVE. Astryx ToastViewport animates rows (transition handlers in ToastViewport.js). No change.
  - Motion proof (MOTION=1, `$SP/shot/motion`, probe `$SP/probe/{motion,vt,vtframes}.mjs`): Ringkasan->Alarm sidebar click = `::view-transition-old(page) fw-vt-out` + `::view-transition-new(page) fw-vt-in`, root none, old `netmap-map` only-child fades with the page; Back (popstate) same. J/K/Enter on Alarm: 0 startViewTransition calls; glide layer CSSTransition clip-path 180ms (mid-frame inset 52.9px between 0 and 59), detail SECTION opacity 160ms. Tab click: Animation on `.astryx-tab-indicator` transform 180ms. StatusPill: CSSAnimation fw-pop 140ms. Reduced motion: none of ours run (only Astryx's own 1ms reduced fades).
- W0: before2 → after0 counts (all 13 routes + 10 states, 4 sizes + 1920 for laporan*, 2 themes; `check.py after0 --vs <dir> -d`):
  - like-for-like vs before2 (104 shared keys, old detector there): TRUNC 118→70, CUT 262→237, SPILL 120→100, OVERLAP 130→81, CLIPX/OFFSCREEN/HSCROLL/CLAMP 0→0, TABFIT n/a→2 (alarm 390, pre-existing AL4).
  - like-for-like vs before-w0 (same new detector on HEAD a1822b8, 190 keys): TRUNC 138→84, CUT 298→265, SPILL 144→124, OVERLAP 130→81, TABFIT 0→8 only because before-w0 was shot before TABFIT learned `.astryx-tab` (before-w0-tabs re-shot shows the same Alarm "Anomali 3" TABFIT on HEAD). after0 total: TRUNC=84 CUT=265 SPILL=124 OVERLAP=81 TABFIT=8, 0 page errors.
  - NEW lines vs before-w0 (38). Two groups ARE caused by W0 changes (orchestrator call; owners fix them in Wave 1): (a) Pemantauan 1280 "Switch N" TRUNC from Panel padding 12→16 (D1), fixed by W3 PM1/PM3; (b) Laporan/lapdetail/laporan-30 1024 local `Stat` TRUNC because the rail widens the detail into 4 columns, fixed by W4 LP3. Detail: Pemantauan 1024/1280 "Switch N" TRUNC (names were 0px/hidden at 1024 before; at 1280 Panel padding 12→16 per D1 costs 3-6px; W3 PM1/PM3 rewrites this list); Pemantauan 390 one more PM1 OVERLAP row (relative-time data); Laporan 1024 local `Stat` subs TRUNC (wider detail after the rail now fits 4 columns; W4 LP3 clamp-2 fixes); TABFIT as above.
  - At 1024 the sidebar is a rail; Ringkasan 1024 has no building-name TRUNC left, only RK2 meta lines ("30 perangkat, 3 mati, 1 perlu dicek", "Belum ada perangkat").
  - Container probe (`$SP/probe/containers.mjs`, 19 routes x 1440/1024/390, 76 `@container` elements): none collapsed; the smallest is 293px (4/12 side columns).
  - Not yet rendered in a browser (unit-tested only, no page uses them yet): SplitEmpty, SplitPane `band`, PageHeader `density="compact"`, ListRow/Meta/NumCell, `tree` elbows. First adopters (W2, W5) confirm the Kbd j/k glyphs, the 40% centring and the elbow x.
- W0 API for Wave 1 (all W0 files read-only):
  - `components/Row.tsx`:
    - `ListRow({ lead?, leadWidth = '1rem', title, titleText?, emphasis?, meta?, trail?, trailSub?, tree?: 'mid'|'last', as = 'div', className, style, href?, ...htmlAttrs })`. Grid `[--lead | minmax(0,1fr) | auto]`, gap-x-3, items-center; columns drop when lead/trail are absent (null/false/''/undefined). Title = 13px, truncate + `title` (string title or `titleText`); `emphasis` = semibold. Trail column right-aligned, tabular, nowrap; `trailSub` = 12px muted under it. `tree` adds the elbow + `pl-5`. Use `leadWidth="5rem"` for text badges.
    - `Meta({ items: ReactNode[], lastTitle?, className? })`: 12px muted, `·` separators (aria-hidden, mx-1.5); falsy items (null/undefined/false/''/0) dropped; all items shrink-0 except the last (truncate, title = `lastTitle` or its string).
    - `Ticker({ value, children?, className? })`: span keyed by value with `tick` (M10). Not for clocks/"x dtk lalu".
    - `NumCell({ value, icon?, className? })`: inline-flex justify-end, nowrap tabular, fixed 16px icon slot (`data-slot="icon"`) LEFT of the value, always rendered.
  - `components/SplitPane.tsx`:
    - `SplitPane` gains optional `band?: ReactNode`: rendered above both columns in `px-5 sm:px-8 pt-4 pb-3 rule-b` (pb-0 automatically when the band contains an `.astryx-tab-list`, so tabs sit flush on the hairline); hidden below lg while the detail is shown. Put `<PageHeader density="compact" …/>` (+ the tabs) in it. Glide (M2), detail-enter (M5), `rule-b` list header, `lg:rule-r` list column are automatic.
    - `SplitEmpty({ figure: FigureName, label, title, description? })`: figure (page size, plate = bg), title 16px, description max-w-sm muted, J/K hint row; centred near 40% of the pane. Render it as the `detail` when nothing is selected.
    - `SplitOption` gains `tree?: 'mid'|'last'` (elbow at x=22px, `pl-8`; drop your own `pl-6` indent). Rows now use `rule-b` and a 120ms background hover. Selected-row bg/bar are painted by the glide layer; do not add your own selected background.
  - `components/Panel.tsx`: same props (`title, subtitle?, meta?, footer?, className?, children`). Title = plain `h2` 16/22 `text-title font-title`; subtitle 12px muted `line-clamp-2` (+title when string); meta right on `@md` (28rem) containers, wraps under the title below that; Card padding 16; header-body gap 12; footer = `rule-t pt-3 flex flex-wrap items-center gap-x-3 gap-y-1`, left-aligned (no justify-between). Two-note chart footers: pass `<Meta items={[a, b]} />`. Footer links: ghost Button + trailing `<ArrowRight className="size-4" />`.
  - `components/PageHeader.tsx`: new `density?: 'compact'` (title still Astryx Heading level 1 / `as`; subtitle 13px muted `line-clamp-2` with title; items-center, gap-x-4). Keep `as="h2"` as the FIRST prop for detail headers (pages6c regex).
  - `components/EmptyFigure.tsx`: `FigureName` now also `Relay | Lockers | Sieve | Hub | Plot` (plus Router, Elevator, Query, Cabinet, Branches).
  - `formwork/StatStrip.tsx`: same API; columns now by container (`@3xl` = 4, else 2) for both `fit` values, hairline dividers, notes `line-clamp-2` + title, values in `Ticker`.
  - CSS utilities (tokens.css): `rule-t rule-b rule-l rule-r` (hairline `var(--rule-w) solid var(--rule-color)`, 1px at 1x / 0.5px at 2dppx), `divide-rule` (top hairline on every child but the first), color `border-(--color-hairline)` / `bg-(--color-hairline)`, `tree-mid` / `tree-last` (set `--tree-x`, `--tree-w`; needs left padding ≥ x+w), `scroll-fade-y`, `pop` (`--pop-origin`, default top right), `fade-in` (160ms opacity), `tick`, existing `enter` (+ `enterDelay(i)`). Motion tokens: `--motion-dur-{fast 120, pop 140, swap 160, glide 180, base 200}`, `durations.{pop,swap,glide}` and `prefersReducedMotion()` in motionTokens.ts.
  - Router: `navigate()` fades the content only when the first path segment changes (not replace, query-only, or same segment); `{ transition: true|false }` still forces. `shouldTransition(from, to, opts)` is exported.
  - Shell: 1024-1279 auto-rail (session override `fw.rail.narrow`); content wrapper `data-vt-page`; gutter `px-5 pt-4 pb-6 sm:px-8 sm:pt-6 sm:pb-8`.
  - Tools: `.scratch/layout-polish/tools/` `run.sh OUT [BASE] [TOOLS]` (env ROUTES SIZES THEMES ONLY STATES MOTION OWNER), `check.py OUT [prefix…] [--vs DIR] [-d] [-v]`, `probe.sh SCRIPT.mjs [BASE] [OUT]` for ad-hoc logged-in checks.
- W0 follow-ups requested by Wave 1:
  - (W2) `SplitOption tree`: `--tree-x:22px` puts the vertical elbow ~6px right of the parent's lead-dot centre (dot centre = 16px in the padding box: px-3 + 16px lead with a left-aligned 8px dot), and the 8px arm stops 2px short of the child dot. Alarm works around it locally (no `tree` prop; className `tree-mid|tree-last pl-8 [--tree-w:12px] [--tree-x:calc(1rem-var(--rule-w)/2)]`): line exactly under the parent dot, arm ends 4px before the child dot. Suggest making these the SplitOption defaults. Evidence `$SP/shot/w2/owner-2-top.png`, `$SP/shot/w2/owner-3-tree.png`.
  - (W2) `SplitPane band` not adopted by Alarm: the band lives inside SplitPane, so a page whose tabs switch between split and non-split panes (Alarm Pemeliharaan/Anomali) remounts the TabList on every such tab change and loses M3 tab-glide. Alarm renders the same anatomy itself (`shrink-0 rule-b px-5 pt-4 sm:px-8`, tabs flush, `max-lg:hidden` with detail open). Suggest exporting the band as its own component (or class constant) so Alarm/Akses can share it outside SplitPane.
  - (W2) `Meta`: the last item is `min-w-0 truncate`, so in a narrow row it can shrink to 0px and leave a dangling `·` (seen at 1024 before Alarm moved the duration out of the meta row). Suggest a small floor on the last item (e.g. `min-w-[4ch]`).
  - (W2) Tab fit at 390 (AL4): Astryx tab padding and indicator inset are both `var(--spacing-3)`; `className="max-sm:[--spacing-3:4px]"` on the TabList fits 4 tabs (incl. "Pemeliharaan 2") with no override of Astryx selectors. Akses (W6) can reuse it. Same trick for SegmentedControl `layout="fill"` padding (`[--spacing-2:4px]`).
- W6 akses-akun (lp/w6 e219aba): check.py akses*/akun* 0 (after0 0 → after 0; OK-TRUNC 4 = allowlisted log meta at 390). Ratchet 0/0.
  - AK1 compact band (local copy of SplitPane band classes, because the Peran/Log tabs are outside SplitPane); AK2 SegmentedControl `layout="fill" size="sm"`; AK3 SplitEmpty Lockers; AK4 AuditRow (ListRow) for activity + narrow log, table only at `@3xl`, pixel column widths; AK5 ListRow user rows. AU1 left-aligned max-w-4xl; AU2 eye inside the control (measured to the control top, because the Astryx attached error strip is in flow); AU3 SettingRow `@2xl:grid-cols-[16rem_…]`.
  - Skipped: AK2 "separate count span" (SegmentedControlItem.label is string-only). InputGroup rejected for AU2: the group shares the label, so `getByLabelText` in accountValidation/optimisticAccount finds two elements (read-only tests). M11 not applied (no inline reveal in these pages).
  - W0 follow-up: `--color-hairline` is nearly invisible on the non-bleed Shell content surface in dark (rgb 36,40,50 on 36,38,43). Akun section rules exist but cannot be seen. Fix the token contrast against `--color-surface` too.
  - W0 follow-up: `tests/pages6c` "render SSR Laporan & Kiosk" hits its 5s timeout under parallel load (base ddbe957 takes 4.5s alone). Raise its timeout.
- W5 perangkat (lp/w5 107af4e): check.py perangkat*/detail* after0 0 → after 0 (OK-TRUNC 24 = allowlisted meta tails: "GKS UPA Bahasa · Lantai N" at 1024, AI strip meta at 390). Extra routes shot: a down device (AP105), an anomaly + alarm device (AP107), `/perangkat?jenis=ap&port=full` (chip + Reset). Ratchet 0/0.
  - First adopter: SplitEmpty centres at ~45% of the pane at 1440/1024, Kbd J/K glyphs fine, figure plate invisible in both themes. PageHeader density="compact" in the band renders correctly.
  - W0 follow-up: band gutter and list gutter do not line up. The band is `px-5 sm:px-8` and the list header is `p-3`, so the h1 sits 20px (8px at 390) right of the list's left edge. Evidence: `/tmp/claude-1000/-opt-campus-netmap/e4b60d75-a1d8-4bfd-a5e5-7e818b4a27fe/scratchpad/shot/w5/perangkat.dark.1440.png` (h1 x=292, list header x=272) and `perangkat-filter.light.390.png`. Suggest one shared inset for band, list header and rows, applied in SplitPane so every split page stays consistent. Not hacked locally.
  - W0 note: Panel footer ghost Button text starts about 12px right of the panel's content edge (Button inner padding). Evidence: `/tmp/claude-1000/-opt-campus-netmap/e4b60d75-a1d8-4bfd-a5e5-7e818b4a27fe/scratchpad/w5probe/out/AP-100.1440.2.png` "Buka di peta penuh". Consider a negative inline margin on footer buttons in Panel.
- W7 twin (lp/w7 @ 9640f0c): check.py digital-twin*/twin-* after0 CUT=14 → 0 (all categories 0; OK-TRUNC 66 = allowlisted row titles/meta tails). OWNER-4 crop `$SP/shot/w7/owner-4.png` (own probe `$SP/w7/owner4.mjs`: the shoot.mjs crop uses the section box, which clips the 8px row bleed).
  - TW2 root cause: detector CUT skips `overflow:auto` ancestors that are not also hidden, so the outer `overflow-hidden` card was taken as the clipper. Fixed locally with `overflow-x-hidden` on the twin scroll areas (side panel + inspector card).
  - TW5 deviations: cable meta "Tanpa cadangan" / uplink "Uplink tunggal · kabel X" (badge already says Kabel; full text did not fit). Cable titles ("Switch 19 ↔ Router 9") clamp to 2 lines with `title` instead of truncating: at the default 312px panel the 5rem badge + "perangkat" trail leave ~125px.
  - TW3: 3D ToggleButton now `size="lg" isIconOnly` (36×36) in a `bg-(--color-neutral)` wrapper, same column/10px rhythm as home/compass (existing rhythm is 10px, not 8; home/compass positions untouched).
  - W0 follow-up: `ListRow` props are `HTMLAttributes<HTMLElement>`, so `as="button" type="button"` fails typecheck; worked around with a spread `{ as: 'button', type: 'button' } as const` (Insights `asButton`). Accept button attrs (or `type`) in RowProps.
  - W0 follow-up: shoot.mjs OWNER-4 crop should clip to the scroll container width (row hover bleed `-mx-2`).
  - Skipped: M6 pop on twin menus (optional).
- W4 laporan-dinding (lp/w4): LP1–LP5, DD1–DD4 done. check.py laporan/lapdetail/dinding after0 TRUNC=40 CUT=64 SPILL=60 OVERLAP=2 → 0/0/0/0 (no OK-CLAMP left). Notes:
  - LP1 root cause confirmed by probe: Astryx Table `table-layout: fixed`, every `th` `width:16.6667%` (125px at 1440, 152px at 1920). Fixed with `TableColumn.width`: name `proportional(1,{minWidth:112})`, Uptime `pixel(168)`, RTT 88, Insiden 88, Mati terlama 112, Cakupan 112. Uptime is 10.5rem, not the §1 D5 12rem: at the @3xl threshold the table is ~688–722px, and 12rem would leave the name < 100px. Headers shortened "RTT rata-rata" → "RTT", "Cakupan data" → "Cakupan" (no test refs; CSV headers in report.ts unchanged). Measured name column: 154px at 1412, 182px at 1440, 346px at 1920; table scrollWidth == clientWidth.
  - Uptime display: 2 decimals, floored when below target (local `upPct`), applied to table, cards, list rows, KPI. Export precision unchanged.
  - Kiosk alarm zone: cards became hairline rows so SHOWN=5 fit from 1280x800; "+N alarm lainnya" is a `rule-t` footer outside the `ul`. DD3 test in tests/kiosk.test.ts (file now `@vitest-environment happy-dom`: zustand SSR reads initial state, so SSR cannot see seeded alarms).
  - W0 follow-up (a): shared `Panel` makes its outer div an `@container`, so `@3xl:` inside it measures the Panel (≈748px at 1440, under 48rem) and Laporan would fall back to cards at 1440. Worked around locally with `[&>div]:[container-type:normal]` on the wrapping `<section>`. Suggest Panel take an opt-out or a container name.
  - W0 follow-up (b): `PageHeader density="compact"` actions div is content-width, so at 390 the band's SegmentedControl (7/30 hari) is not full width (D8). Suggest `max-sm:basis-full` on the actions wrapper in compact mode.
  - W0 follow-up (c): `Panel` has no `id`/section; Laporan wraps it in `<section id="ekspor">` (for `/laporan#ekspor`) and a labelled `<section>` for the SLA panel (OWNER-1 crop selector).
- W2 alarm (commit 870659a on lp/w2): check.py alarm+alarmdetail (incl. alarm-riwayat/maint/anomali, 4 sizes x 2 themes) after0 → w2: TRUNC 16→0, TABFIT 8→0, others 0→0 (OK-TRUNC 28, all titled). Gate green (1114 tests), ratchet 0/0. Fixed AL1–AL6, AD1–AD4. Lab lp-w2 has 2 scheduled maint windows added for AD4 card/table evidence (one scope=all starts ~+1 day). Motion (MOTION=1): J/K = glide + detail fade, 0 startViewTransition; filter/tab change = list fw-fade-in; tab indicator glide kept (TabList stays mounted). Owner crops: `$SP/shot/w2/owner-2-top.png`, `$SP/shot/w2/owner-3-tree.png`.
- W3 telemetri (lp/w3 @ 4775bc2): check.py pemantauan+anomali after0 TRUNC=18 CUT=187 SPILL=64 OVERLAP=79 -> 0/0/0/0 (48 OK-TRUNC, allowlisted by title). Gate green; the full suite times out 3 SSR tests (kiosk, pages6c, regress-b) at 5 s under host load 40+. They pass alone and with --testTimeout=30000. Ratchet 0/0.
  - PM4 conflict: `tests/pages6a` (Showcase Opsi 0) and `pages6b` forbid `<StatStrip` in Monitoring and require `<Section`. The KPI strip copies the StatStrip anatomy inside `<Section padding={0}>` (hairlines, @2xl 4 columns, Ticker, clamp-2 notes). Orchestrator: drop the test clause, or keep the local copy.
  - AN1: the threshold is `@min-[58rem]`, not `@4xl`. The Riwayat panel is 912px at 1024 (rail) and 956px at 1280. The 8 explicit widths need 856px table min-width. So at 56rem, 1024 would get a cramped table. Card mode adds a "Terbaru / Skor / Durasi" sort control, which sorts descending only; the table keeps asc/desc header sort.
  - Plate: Astryx Card paints `--color-background-body`, which is also the default `--hairline-plate`. So figures in panels need no `surface` (`--color-background-card` is #fff in light, which is wrong). W0 follow-up (optional): note this in the EmptyFigure comment.
  - Not visually verified: PM6 Hub (the lab always has down devices) and the LibreNMS rows (LibreNMS is off in the lab; only dividers and xl split changed).
  - W4 follow-up commit: print hides the band (it printed a second h1 + 7/30 control); kiosk alarm footer sits under the rows (no flex-1) after a 1920x1080 check.
- W2-fixup (layout-polish 7868038 + 40cf73d, lab lp-int :5210): all Wave-1 W0 follow-ups closed. check.py after1 (all 13 routes + 10 states, 4 sizes + 1920 laporan*, both themes, OWNER=1) = 0 non-allowlisted (OK-TRUNC 173). Gate green 158 files / 1117 tests; ratchet 0/0.
  - One split inset `--split-x: 1.25rem` (tokens.css) for band, list header, row content (rows `pl = inset − 3px` border) and list-body states; first tab text pulled by `-ms-(--spacing-3)` so it sits under the h1. Probe: h1 = list label = row lead at x 280/68/20 (1440/1024/390) on Perangkat, Alarm, Laporan, Akses. Non-split tab bodies (Alarm Pemeliharaan/Anomali, Akses Peran/Log) use the same inset. Side effect: split-page titles sit 12px left of non-split titles (32px) at sm+.
  - `SplitBand` exported from SplitPane.tsx; Alarm + Akses use it outside SplitPane (TabList stays mounted, glide verified). SplitOption `tree` defaults = W2's measured elbow (line under parent dot, arm ends 4.5px before child dot); Alarm's local className removed.
  - Meta: `min-w-[4ch]` floor tried and rejected (shrink-0 items spilled into the trail: 26 OVERLAP on Anomali 390). Final: the separator before the last item is a `meta-sep` ::before (alt text '') inside the truncating span, so it truncates with its item and never dangles.
  - `--rule-color` = `color-mix(in oklab, var(--fw-fg) 12%, transparent)` (20% at 2dppx): contrast 1.36–1.39 dark / 1.28–1.29 light on page bg, Astryx card and split list (was ~1.16 dark). Akun override removed; Laporan KPI grids got `bg-clip-padding` (translucent bg doubled under the frame).
  - Panel: `id`, `as="section"` (aria-labelledby its h2), `container={false}`; footer `[data-variant=ghost][data-size=sm]:first-child` gets `-ms-3`. Laporan dropped its wrapper sections and the container hack (#ekspor kept, one h1). PageHeader compact: actions `max-sm:basis-full` + children flex-1; Laporan 7/30 `layout="fill" sm:w-48`.
  - ListRow accepts `type`/`disabled`; Insights `asButton` removed. Anomali score `num(score, 2)` ("Anomali 0,92"). vitest `testTimeout: 30_000` (SSR Laporan & Kiosk took 6.3s in the gate).
  - Ringkasan: building list worst-first, 20 "Kosong" buildings behind "Tampilkan 20 gedung kosong" (aria-expanded, enter stagger); the status panel is `lg:sticky lg:self-start`. Left column is still ~280px taller than the status card at 1024–1440 (was ~880). "Tampilkan 6 lainnya" aligned with -ms-3.
  - Motion (MOTION=1): route = 1 startViewTransition; J = glide clip-path 180 + detail opacity 160, 0 VT; Alarm Aktif→Pemeliharaan→Aktif and Akses tab = indicator FLIP 180 with TabList node kept; reduced motion = no animations.
- review-fix (layout-polish 281f1de, lab lp-int :5210): all 12 Opus review findings fixed. check.py after2 = 0 non-allowlisted (OK-TRUNC 169), gate 158 files / 1118 tests, ratchet 0/0.
  - `--split-x` 1.25rem / 2rem at sm+ (= Shell gutter), SplitBand `pt-4 sm:pt-6`: h1 x/y identical on all 8 page routes (292/72 at 1440, 80/72 at 1024, 20/64 at 390); list label and row text at the same x. Split list widened `lg:w-94 xl:w-102` (+1.5rem) so rows keep the old content width (at w-96 the new inset newly truncated "3× Telegram" on Alarm 1440). Detail panes therefore start 24px further right on every split (Akses now p-4 sm:p-6 like the others).
  - Ringkasan CLS 0.0224 -> 0.0009 (1440) / 0.0005 (1024) / 0 (390): MapPanel renders the building list as soon as data+ov exist (skeleton only in the map box while the basemap style loads), MapPanelFallback has the footer, throughput footer has a 16px skeleton. Residual entries are Shell-wide, not Ringkasan: sidebar "Akses" item appears after /api/me (rail footer shifts 36px) and the topbar status label width changes (Live -> Data contoh). Not fixed.
  - Ticker: no tick on mount nor on placeholder ('-', '—', '') -> data; ticks on later changes (unit test). Hud lat/lng keep `toFixed(6)` with '.' (coordinate pair separated by ', ').
- leftovers (layout-polish-2 f21ae4c + af39c46, lab lp2 :5211): items 1-7 of the leftovers brief. CLS probe (`$SP/lp2probe/cls.mjs`, fresh tab per cold load, admin) = 0 entries on /, /alarm, /perangkat at 1440/1024/390 (was 2-3 entries per route: rail Akses +36px, topbar status label, alarm tab counts, Geist Mono swap, Ringkasan map list 0.018). Gate 159 files / 1123 tests, lint 34, ratchet 0/0.
  - Twin `bld-label`: halo 2.5 (`pal.room.halo` = land in dark, #FFF in light) cuts outlines and cables under glyphs; `symbol-sort-key` by health; variable anchors (center first) only move a label off another label or the down chip. PARTIAL: MapLibre symbol collision ignores fills and lines, so "Mushola" still crosses the GKT edge and "Kandok"/"LTT" still sit on the cable; area/size-aware anchoring needs a feature property (source change) and hiding like Ringkasan's `placeLabels` needs feature-state + `promoteId` on `buildings-top`. Both out of the bld-label-only scope; follow-up. Canvas labels clipped at the map edge (twin 390, Perangkat detail map) are room labels at z19.5 / MapLibre edge placement, not reachable via bld-label layout. Ringkasan MapPanel now also hides labels cut by the map edge.
  - Tabs: Alarm, Perangkat status, port filter TabLists get `role="tablist"` + aria-label (Alarm tabs `panelId` -> `#alarm-tabpanel`). Glide + TABFIT unchanged.
  - Shell: rail Akses renders from the per-tab cached role (`sessionStorage fw.me.role`, written after /api/me, removed by the login/logout page script); unknown role = invisible inert slot. /api/me always wins (tests/railAkses). Non-admins still shift once per new tab. Status label width reserved for "Data contoh" (::after) and dot/label hidden until the metrics source is known (max 1.5 s). In prod ("Live") this leaves ~35px trailing space in the button.
  - Alarm: tab row hidden (invisible, fade-in) until riwayat/anomali counts load (max 1.5 s); active list waits for riwayat once on mount (child counts include resolved children). J/K, detail, tab switches never re-hide it (probe amotion.mjs).
  - PageHeader title block `flex-[1_1_16rem]`: Laporan Ekspor CSV/Cetak stay on the title row at 1280/1024; dates in the period never split. Alarm actions below sm grow to fill rows, "Buka perangkat" on its own line aligned to the content edge (-ms-3 also when it is the only action). Pemantauan uses shared StatStrip (tests now forbid `spark`/Sparkline instead of StatStrip). Sweep: Anomali card meta split to two lines (390 OVERLAP), Perangkat "Port hampir penuh" one line at 1024.

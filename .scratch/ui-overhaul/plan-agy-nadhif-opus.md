# Plan: agy-nadhif-opus. Lens: component system consolidation

Scope: one primitive set, one token set, and a migration map. Planning only; no source was edited.
Counts come from `grep -rc` over `src/**/*.ts(x)` on 2026-11-28, excluding the definition files.
Skills applied: hallmark (existing design, owner named it), anti-slop-formwork, design-taste-frontend app-screen rules, a11y intent.

---

## 1. Findings (what is duplicated, where)

### P0: three token sets for the same roles
| Set | Defined | Consumers | Problem |
|---|---|---|---|
| `--fw-*` → `--color-bg/fg/…` | [tokens.css:166-236](/opt/campus-netmap-formwork/src/formwork/tokens.css:166) | 16 files, 349 `(--color-*)` hits | The intended set. Light `--fw-success #00863f` is 4.49:1 on bg and 4.26:1 on surface; `--fw-warning #ad7300` is 3.85:1 on bg. Both **fail AA** as text and are used as text through `TONE_TEXT` ([styles.ts:14](/opt/campus-netmap-formwork/src/formwork/styles.ts:14)). |
| `--color-dash-*` | [index.css:13-26](/opt/campus-netmap-formwork/src/index.css:13), dark [index.css:180-193](/opt/campus-netmap-formwork/src/index.css:180) | **Monitoring.tsx only, 73 lines** | Copy of `--fw-*` with silently different success, warning, and chart-2 values (`#007a38` vs `#00863f`). Monitoring also re-implements card, title, and button: [Monitoring.tsx:37-40](/opt/campus-netmap-formwork/src/pages/Monitoring.tsx:37). |
| `--status-*` (up/down/warn/unknown × bg/fg/border) | [index.css:68-80](/opt/campus-netmap-formwork/src/index.css:68), dark [index.css:198-210](/opt/campus-netmap-formwork/src/index.css:198) | 4 files: StatusBadge, ErrorState, Toast, ConnectionStatus (11 hits, all inline `style={}`) | Tailwind-palette hex (`#ecfdf5`, `#b91c1c`) unrelated to `--fw-*`. Inline styles bypass the class system. |
| Legacy scales: remapped `slate-*`, `primary-*`, red/emerald/amber/orange/violet/blue, plus a `.dark` remap | [index.css:29-52](/opt/campus-netmap-formwork/src/index.css:29), [index.css:97-179](/opt/campus-netmap-formwork/src/index.css:97) | `slate-` 27 files/266 hits; `primary-` 14/55; raw hues 13/107 | A fourth, implicit set. The dark mode inverts the Tailwind scales (`--color-white: #111316`, [index.css:97](/opt/campus-netmap-formwork/src/index.css:97)) and then needs `.dark .text-white` and `.on-ink` patches ([index.css:217-224](/opt/campus-netmap-formwork/src/index.css:217)). The map/editor half of the app runs on this set. |

### P0: five button systems (plus raw buttons)
| System | Defined | Files / hits |
|---|---|---|
| `btn(variant,size)` (slate/primary) | [ui.ts:16-24](/opt/campus-netmap-formwork/src/ui.ts:16) | 19 / 102 (editor, panels, inspectors, Insights, Topology) |
| `solidBtn/outlineBtn/smallBtn/iconBtn/linkCls` (fw tokens) | [styles.ts:5-10](/opt/campus-netmap-formwork/src/formwork/styles.ts:5) | 9 / 42 (Overview 9, Alarms 9, Shell 5, DigitalTwin 5, DeviceDetail page 4, Laporan 3, ReplayBar 3, MapPanel 2, Devices 2) |
| `mapBtn` + `floating` (white/95 + backdrop-blur) | [ui.ts:27-28](/opt/campus-netmap-formwork/src/ui.ts:27) | 4 / 12 (Topology 4, Toolbar 3, MapView 3, FloorSwitcher 2) |
| `seg` + `segBtn(on,tone)` | [ui.ts:76-78](/opt/campus-netmap-formwork/src/ui.ts:76) | 5 / 30 (SelectionInspector, Topology, StatusSwitch, BuildingSection, Devices) |
| local `btnOutline` + inline pill buttons | [Monitoring.tsx:40](/opt/campus-netmap-formwork/src/pages/Monitoring.tsx:40), [Monitoring.tsx:245](/opt/campus-netmap-formwork/src/pages/Monitoring.tsx:245) | 1 / ~10 |
| raw `<button className="…">` with ad-hoc classes | everywhere | 200 `<button>` across 37 files; about 60 have no shared class (e.g. help-close [Toolbar.tsx:158](/opt/campus-netmap-formwork/src/components/Toolbar.tsx:158), tab buttons [DevicePanel.tsx:345](/opt/campus-netmap-formwork/src/components/DevicePanel.tsx:345)) |

Effect: the same "secondary" action renders with three radii (`rounded-lg` 8px, `rounded-ctl` 8px through a different token, `rounded-xl` on map controls), three heights (`py-1.5` ≈ 30px, `h-8`, `h-[26px]`), and two hover models.

### P0: two segmented controls with different a11y semantics
- `Segmented` in formwork ([ui.tsx:82](/opt/campus-netmap-formwork/src/formwork/ui.tsx:81)): `role=radiogroup`, roving tabindex, arrow keys. 7 files.
- `seg/segBtn` ([ui.ts:76](/opt/campus-netmap-formwork/src/ui.ts:76)): `role=group` with `aria-pressed` on some buttons and nothing on others (StatusSwitch [StatusSwitch.tsx:13-15](/opt/campus-netmap-formwork/src/components/StatusSwitch.tsx:13) has no pressed state). No arrow keys.
- A third pattern: Monitoring mode pills use `aria-pressed` ([Monitoring.tsx:245](/opt/campus-netmap-formwork/src/pages/Monitoring.tsx:245)).

### P1: two EmptyState, two DeviceDetail, two Card dialects
- EmptyState A, `components/ui/EmptyState.tsx` (slate, dashed, centered, `actionLabel/onAction`): DevicePanel only ([DevicePanel.tsx:422](/opt/campus-netmap-formwork/src/components/DevicePanel.tsx:422)).
- EmptyState B, [formwork/ui.tsx:119](/opt/campus-netmap-formwork/src/formwork/ui.tsx:118) (fw tokens, left-aligned, `action: ReactNode`, `role=status`): App 404, Alarms, DeviceDetail page, Laporan. B is the keeper.
- DeviceDetail A, [components/DeviceDetail.tsx:28](/opt/campus-netmap-formwork/src/components/DeviceDetail.tsx:28) (253 lines): map side panel. Uses `btn`, `item`, `stDown`, `StatusBadge`, and slate classes (23 hits).
- DeviceDetail B, [pages/DeviceDetail.tsx:139](/opt/campus-netmap-formwork/src/pages/DeviceDetail.tsx:139) (184 lines): full page. Uses fw `Card`, `BadgeDot`, `InfoRow`, `Meter`.
  These show the same device in two visual languages and two status vocabularies (`StatusBadge` "UP/DOWN/WARN" vs `BadgeDot` "Up/Down").
- Card: fw `Card` (8 files, 31 uses) vs Monitoring's local `card` string (`rounded-[14px]`) vs editor `panel`/`section` strings ([ui.ts:38](/opt/campus-netmap-formwork/src/ui.ts:38), [ui.ts:60](/opt/campus-netmap-formwork/src/ui.ts:60)).

### P1: two status-badge systems
`StatusBadge` (pill, border, icon, `--status-*` inline style, [StatusBadge.tsx:13-46](/opt/campus-netmap-formwork/src/components/ui/StatusBadge.tsx:13); 3 files) vs `BadgeDot` (dot + tinted surface, [formwork/ui.tsx:31](/opt/campus-netmap-formwork/src/formwork/ui.tsx:31); 5 files/9 uses) vs `stUp/stDown` text classes ([ui.ts:72-73](/opt/campus-netmap-formwork/src/ui.ts:72); 3 files/10) vs Monitoring `HEALTH_CLS/SEV_CLS` ([Monitoring.tsx:24-28](/opt/campus-netmap-formwork/src/pages/Monitoring.tsx:24)).

### P1: tables copy-pasted 7×
The same `const th = 'py-2 pr-3 text-left text-caption …'` appears in Access:46, Alarms:17, Anomalies:21, DeviceDetail:101, Devices:46, Laporan:20, and Overview:187. Ten `<table>` elements sit across 9 files, each with hand-rolled `td` padding (`py-2.5 pr-3`) and its own `min-w-[520|760px]` overflow handling.

### P1: tabs built twice by hand
DevicePanel ([DevicePanel.tsx:344-360](/opt/campus-netmap-formwork/src/components/DevicePanel.tsx:344)) and EditorPanel ([EditorPanel.tsx:47-55](/opt/campus-netmap-formwork/src/components/EditorPanel.tsx:47)) have `role=tab` but no arrow-key roving and no `aria-controls`. They use `rounded-xl bg-slate-100`, a third segmented look.

### P1: dialogs built three times
`ConfirmHost` ([ConfirmDialog.tsx:21-37](/opt/campus-netmap-formwork/src/components/ui/ConfirmDialog.tsx:21)), editor help ([Toolbar.tsx:156](/opt/campus-netmap-formwork/src/components/Toolbar.tsx:156)), and mobile nav drawer ([Shell.tsx:103-106](/opt/campus-netmap-formwork/src/shell/Shell.tsx:103)). Each has its own radius (`rounded-2xl` ×2 / none), shadow (`shadow-2xl`), and backdrop.

### P2: misc
- Toast uses `--status-*` inline and `bg-white/95 backdrop-blur` ([Toast.tsx:54-62](/opt/campus-netmap-formwork/src/components/ui/Toast.tsx:54)). There is no `warning` tone and no action slot (e.g. "Urungkan").
- Skeleton uses `bg-slate-200/80` ([Skeleton.tsx:4](/opt/campus-netmap-formwork/src/components/ui/Skeleton.tsx:4)), so it sits on the legacy scale.
- Inputs: `input/inputSm/select` strings (8 files/26) against 66 `<input>` and 29 `<select>`. fw pages hand-style theirs.
- Glass/blur: `floating`, `mapBtn`, Toast, Kiosk, Hud, and Topology (backdrop-blur ×4, rounded-2xl ×6). This is on the slop ban list when used as a default.
- Hard-coded hex in TSX: 179 hits in 11 files. MapView 31, Topology 9, and Ruler 8 are map paint, so they belong in a map-token module, not class tokens.

---

## 2. Target token set (single source)

One file, `src/formwork/tokens.css`, holds one `--fw-*` layer. Tailwind exposes it as `--color-*`. Delete `--color-dash-*`, `--status-*`, and the `.dark` remap of slate/primary/red/… scales **at the end** (step 9), not before.

Roles: `bg` is the app canvas, `surface` is cards and panels, `surface-2` is inset areas (track, hover, table header, skeleton).

| Role | Light | Dark | Light contrast (bg / surface) | Dark contrast (bg / surface) |
|---|---|---|---|---|
| bg | `#f5f6f8` | `#0d0f12` | | |
| surface | `#ffffff` | `#15181c` | | |
| surface-2 | `#eceef2` | `#1e2227` | | |
| fg | `#16191d` | `#e8eaed` | 16.3 / 17.6 | 15.9 / 14.8 |
| muted | `#535a64` | `#a2a8b0` | 6.4 / 7.0 | 8.0 / 7.4 |
| subtle | `#69707a` | `#868d96` | 4.6 / 5.0 | 5.7 / 5.3 |
| border | `#dcdfe4` | `#2a2f36` | decorative | decorative |
| border-strong (input borders, ≥3:1 per 1.4.11) | `#878e98` | `#646c77` | 3.1 / 3.3 | 3.6 / 3.4 |
| accent (cobalt, not indigo/purple) | `#2456c4` | `#86a8ff` | 6.1 / 6.6 | 8.3 / 7.7 |
| success (blue-leaning green) | `#0b7553` | `#4fc79b` | 5.3 / 5.7 | 9.1 / 8.5 |
| warning (ochre) | `#975a00` | `#e2a84b` | 5.1 / 5.6 | 9.1 / 8.4 |
| error (crimson, not orange-red) | `#bf2a3b` | `#ff8089` | 5.4 / 5.8 | 8.0 / 7.4 |
| surface-accent | `#e9eefa` | `#1a2440` | accent on it 5.6 | 6.6 |
| surface-success | `#e4f2ec` | `#13291f` | success on it 4.9 | 7.3 |
| surface-warning | `#f8eedd` | `#2c2312` | warning on it 4.8 | 7.3 |
| surface-error | `#fae8ea` | `#33181c` | error on it 4.9 | 6.8 |
| on-accent / on-solid | `#ffffff` (6.6 on accent, 5.8 on error, 5.7 on success) | `#0d0f12` (8.3 on accent) | | |
| chart-1..5 | `#2456c4` `#0f8a8a` `#b7791f` `#9b4d8f` `#6b7280` | `#86a8ff` `#3fc1c0` `#e2a84b` `#d58ac6` `#9aa1ab` | all ≥3:1 on surface (non-text) | all ≥6.8 |

Tints are solid hex, not alpha, so they stay correct over map tiles.

Color-blind rule: success, warning, and error differ in **lightness** as well as hue (warning reads lightest in dark mode, error darkest in light mode). Every status also carries a **shape or icon**: up = filled circle, warning = triangle, down = square/✕, unknown = hollow ring. `StatusBadge` already has icons; the map markers adopt the same glyph set. Status is never shown by color alone.

Other tokens kept from Formwork: type scale `micro/caption/body/title/value`, radii `chip 6 / ctl 8 / card 12 (was 14) / frame 16`, motion `fast 120 / base 200`. Shadows apply only to floating layers (popover, dialog, toast, map controls). Static cards get a 1px border and no shadow.

Map paint: new `src/formwork/mapColors.ts` reads the same CSS vars once per theme change (`getComputedStyle`). It replaces the 31 hex in MapView, 9 in Topology, and 8 in Ruler. Out of scope for the primitives, but it must land in the same palette PR.

---

## 3. Target primitive set

Location: `src/formwork/ui/` with one file per primitive. Class recipes live in `src/formwork/recipes.ts`, the successor to `styles.ts` and `ui.ts`, so non-React callers (map Marker classNames) can still use strings. Rule: **components consume only `--color-*` roles, never `slate-*` or hues.** A lint enforces this (step 10).

### Button
```ts
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost' // default 'secondary'
  size?: 'sm' | 'md' | 'lg'            // h-7 / h-8 / h-10; text caption/body/body
  icon?: ReactNode; iconEnd?: ReactNode
  loading?: boolean                     // spinner replaces icon, aria-busy, keeps width
  pressed?: boolean                     // toggle → aria-pressed, renders 'secondary' with surface-accent
}
export const buttonCls = (o: Pick<ButtonProps,'variant'|'size'|'pressed'>) => string // for <a>, <label>, <summary>
```
- primary: `bg-accent text-on-accent`, hover `color-mix(accent 88%, fg)`. Use at most one per view region (anti-slop).
- secondary: `bg-surface border-border-strong text-fg`, hover `bg-surface-2`.
- ghost: transparent, `text-muted` changing to `text-fg` on hover with `bg-surface-2`.
- danger: `bg-surface border-error/40 text-error`. Solid red only inside the confirm dialog.
- All variants: `rounded-ctl`, `font-title`, `focus-visible:outline-2 outline-accent outline-offset-2`, `pointer-coarse:min-h-11`, no `active:scale` on `sm`. `disabled` uses the real attribute, `opacity-50`.
- Default `type="button"`. The 200 raw buttons often omit it, which matters inside forms (WebMCP `<form>`).

### IconButton
```ts
{ label: string /* required → aria-label + title */; icon: ReactNode; variant?: 'secondary'|'ghost'|'map'; size?: 'sm'|'md'|'lg' /* 28/32/40, coarse 44 */; pressed?: boolean }
```
- The `map` variant replaces `mapBtn`: `bg-surface border-border shadow-md`, solid with **no blur**, `rounded-ctl` (not `rounded-xl`).
- A required `label` fixes icon-only buttons with no name.

### Segmented
```ts
<Segmented<T> value options={{value:T; label:ReactNode; icon?:ReactNode; tone?:'accent'|'success'|'error'}[]} onChange label size?: 'sm'|'md' block?: boolean />
```
- Based on the existing formwork `Segmented` (radiogroup, roving tabindex, arrows). Adds Home/End, `block` (full width, replaces `cx(seg,'flex w-full')`), per-option `tone` (replaces `segBtn(on,'up'|'down')`), and icon-only options with `aria-label`.
- Track `bg-surface-2 rounded-ctl p-0.5`. Selected option `bg-surface shadow-xs text-fg`; with a tone, `bg-surface-{tone} text-{tone}`, never solid red/green fill.

### Tabs
```ts
<Tabs value onChange label items={{id; label; badge?: number; disabled?}[]} variant?: 'underline'|'track' />  +  <TabPanel id value>
```
- Proper `tablist/tab/tabpanel`, `aria-controls`, arrows with manual activation.
- `underline` for pages. `track` (same look as Segmented) for narrow side panels (DevicePanel, EditorPanel).
- Tabs and Segmented stay separate: tabs switch **content regions**, Segmented changes a **value**. That is why the side panels must not use Segmented.

### Badge / StatusBadge
```ts
<Badge tone: 'neutral'|'accent'|'success'|'warning'|'error' variant?: 'soft'|'outline' size?: 'sm'|'md' dot?: boolean>{children}</Badge>
<StatusBadge status: 'up'|'down'|'warning'|'unknown'|'maintenance' label? size?: 'sm'|'md' />
```
- `Badge` replaces `BadgeDot`, Monitoring `SEV_CLS/HEALTH_CLS`, and `chip` display.
- `StatusBadge` is a thin wrapper: status maps to tone + glyph (§2 shape rule) + Indonesian label (`Aktif/Mati/Peringatan/Tak diketahui/Pemeliharaan`; keep `UP/DOWN` only if the owner wants the NOC idiom, see questions).
- Replaces old StatusBadge, `stUp/stDown`, `ST_DOT`, and `PORT` tone tables. Shape `rounded-chip`, not `rounded-full`, to avoid everything-pill.
- `Dot` stays as an internal export for legends and sparklines and takes the same glyph per status.

### Card / Panel / Section
```ts
<Card title? subtitle? meta? footer? padding?: 'sm'|'md' as?: 'section'|'article' className>{children}</Card>   // surface, border, rounded-card, no shadow
<Panel side?: 'left'|'right'>  // full-height sidebar shell: replaces ui.ts `panel`
<Section title collapsible? defaultOpen?>  // replaces ui.ts `section/summary/sectionBody` (details/summary kept, chevron icon not "▶" glyph)
```
- Card is the existing fw Card made `title`-optional. Monitoring's `card/title/sub` constants are deleted.
- Anti-slop: Card is not the default wrapper for every number. KPI rows use `StatStrip` (already exists, one bordered strip with dividers), not a grid of cards.

### Table
```ts
<Table caption? density?: 'compact'|'default' stickyHeader? minWidth?>
  <Table.Head><Table.Th align? sort?: 'asc'|'desc'|null onSort?>…</Table.Th></Table.Head>
  <Table.Body><Table.Row onClick? selected?><Table.Td align? numeric? muted?>…</Table.Td></Table.Row></Table.Body>
</Table>
```
- Wrapper `overflow-x-auto` with a focusable scroller (`tabIndex=0`, `role=region`, aria-label from caption).
- `numeric` turns on `tabular-nums text-right`. `th` gets `bg-surface-2 text-caption text-muted`. A sortable `th` renders a `<button>` with `aria-sort`.
- Clickable rows put the link/button in the first cell. A `<tr onClick>` alone is not keyboard reachable.
- Replaces the 7 copies of `th`, the `py-2.5 pr-3` cells, and the 10 `<table>` blocks.

### Input / Select / Field
```ts
<Field label hint? error? required? htmlFor>{control}</Field>     // label above, hint/error below, aria-describedby wired
<Input size?: 'sm'|'md' invalid? leading? trailing? {...InputHTMLAttributes} />
<Select size? invalid? {...SelectHTMLAttributes} />   // native select, custom chevron
<Checkbox label />, <Switch label checked onChange />  // replaces `check`, `chk`, `chip` (filter chips → <ToggleChip>)
```
- `border-border-strong bg-surface text-fg placeholder:text-subtle`. Focus: `outline-2 outline-accent`, not border-color alone. Invalid: `border-error` plus error text, never color alone.
- Replaces the `input/inputSm/select/label/err/check/range/chk/chip` strings ([ui.ts:30-65](/opt/campus-netmap-formwork/src/ui.ts:30)).

### Dialog / Drawer
```ts
<Dialog open onClose title description? size?: 'sm'|'md'|'lg' footer?>{children}</Dialog>   // native <dialog>.showModal()
<Drawer open onClose side?: 'left'|'right' label>{children}</Drawer>                             // same core, edge-anchored
confirmDialog({ title, body, danger, confirmText, cancelText })                                   // API unchanged, renders <Dialog size="sm">
```
- One core: `showModal`, Esc and backdrop close, focus returns to the trigger, `aria-labelledby` from title.
- `rounded-frame` (16px), `bg-surface`, `shadow-lg`, backdrop `bg-fg/40` with no blur.
- Replaces ConfirmHost markup, Toolbar help, and the Shell nav drawer.

### Toast
```ts
toast.success|error|warning|info(message, { action?: { label; onClick }, duration? })
```
- Keep the zustand store ([Toast.tsx:21](/opt/campus-netmap-formwork/src/components/ui/Toast.tsx:21)). Add `warning` and `action` (e.g. "Urungkan" for editor deletes).
- Look: `bg-surface border-border shadow-lg` with a 3px left rule in the tone color and a tone icon. No full tinted background, no blur.
- `error` uses `role=alert`; the others go through the polite live region. Pause the timer on hover/focus.

### EmptyState / ErrorState
```ts
<EmptyState title description? icon? action?: ReactNode align?: 'start'|'center' compact? />
<ErrorState title description? onRetry? retryLabel='Coba lagi' />   // = EmptyState layout + tone error + role=alert
```
- Base it on fw EmptyState B. Add `compact` and `align='center'` for the side panel (A's use case). Delete A.

### Skeleton
```ts
<Skeleton w? h? radius?: 'ctl'|'card'|'full' />, <SkeletonText lines />, <PanelSkeleton label />, <TableSkeleton rows cols />
```
- `bg-surface-2` with a shimmer via `background-position` (opacity/transform only). Reduced motion turns it static.
- Skeleton shapes must match the real layout. A generic grey bar stack counts as fake decoration.

### Not primitives, keep in place
`StatStrip`, `Sparkline`, `Meter`, `InfoRow`, `AreaChart`, and `BarChart` stay in formwork. They move to `--color-chart-*` and are otherwise untouched.

---

## 4. Migration map (old → new)

| Old | New | Files / hits | Notes |
|---|---|---|---|
| `btn('primary')` / `btn()` / `btn('ghost')` / `btn('danger')` / `btn('on')` | `<Button variant=primary/secondary/ghost/danger pressed>` | 19 / 102 | `'on'` maps to `pressed`. Biggest move; editor-heavy (SelectionInspector 12, BuildingSection 9, inspectors 8, Insights 8). |
| `solidBtn` | `<Button variant=primary>` | 2 / 4 | `solidBtn` is fg-on-bg (black) today. It becomes accent, so this is a visible change. |
| `outlineBtn` | `<Button>` (secondary) | 5 / 20 | |
| `smallBtn` | `<Button size=sm>` | 3 / 12 | |
| `iconBtn` | `<IconButton>` | 2 / 7 | Add `label`. |
| `linkCls` | `<Button variant=ghost size=sm>` or a plain `<a className=link>` recipe | 2 / 4 | |
| `mapBtn`, `floating` | `<IconButton variant=map>`, `recipes.floating` (solid, no blur) | 4 / 12 | |
| `seg` + `segBtn` | `<Segmented>` (tone, block) | 5 / 30 | StatusSwitch gains radio semantics. |
| Monitoring `btnOutline`, mode pills, `card/title/sub` | `<Button>`, `<Segmented>`, `<Card>` | 1 / ~85 lines | Removes all 73 `dash-*` lines. |
| raw `<button>` without a shared class | `<Button>` / `<IconButton>` / `<Tabs>` | ~60 of 200 across 37 files | Audit list: DevicePanel 21, SelectionInspector 17, Insights 11, BuildingSection 11, Monitoring 10, DigitalTwin 10. |
| DevicePanel / EditorPanel hand tabs | `<Tabs variant=track>` | 2 / 2 blocks | |
| `StatusBadge` (old), `stUp/stDown`, `ST_DOT`, `HEALTH_CLS`, `SEV_CLS` | `<StatusBadge>` / `<Badge>` | 3+3+1 / ~20 | |
| `BadgeDot` | `<Badge dot>` | 5 / 9 | Alias for one release, then delete. |
| ui/EmptyState (A) | fw `EmptyState` `align=center compact` | 1 / 1 | DevicePanel:422 |
| ErrorState | new ErrorState | 2 / 2 | |
| `th` const + `<table>` | `<Table>` | 9 / 10 tables | |
| `input/inputSm/select/label/err/check/chk/chip/range` | `<Field>/<Input>/<Select>/<Checkbox>/<ToggleChip>` | 8 / 26 strings; 66 `<input>`, 29 `<select>` | Editor inputs can keep `inputSm` → `<Input size=sm>`. |
| ConfirmHost, Toolbar help `<dialog>`, Shell drawer | `<Dialog>`, `<Drawer>` | 3 / 3 | `confirmDialog()` API unchanged for its 7 callers. |
| Toast inline `--status-*` | Toast on `--color-*` | 1 | Callers (7 files / 13) unchanged. |
| Skeleton `bg-slate-200` | `bg-surface-2` | 1 def / 26 uses in 5 files | Callers unchanged. |
| `--color-dash-*` | `--color-*` | 1 file (Monitoring) | |
| `--status-*` | tone tokens | 4 files | |
| `slate-*` / `primary-*` / raw hues | roles (`fg/muted/subtle/border/surface*`, `accent`, tones) | 27 / 266; 14 / 55; 13 / 107 | Mechanical codemod table in step 8. |
| `components/DeviceDetail.tsx` vs `pages/DeviceDetail.tsx` | shared `device/` sections (`DeviceHeader`, `DeviceFacts`, `DevicePorts`, `DeviceImpact`) composed by both | 2 | Keep both shells (panel vs page) and share the parts. They must show the same status vocabulary. |

Codemod table for step 8 (light semantics; dark comes free from tokens):
`text-slate-900|800 → text-fg`, `text-slate-700|600 → text-fg` (or muted for secondary copy), `text-slate-500|400 → text-muted|subtle`,
`bg-white → bg-surface`, `bg-slate-50 → bg-bg`, `bg-slate-100|200 → bg-surface-2`, `border-slate-200 → border-border`, `border-slate-300 → border-border-strong`,
`*-primary-600|700 → *-accent`, `bg-primary-50 → bg-surface-accent`, `text-red-6|700 → text-error`, `bg-red-50 → bg-surface-error`, emerald → success, amber → warning.
Device-type colors (`DEV_DOT` orange/blue/emerald/violet, [ui.ts:68](/opt/campus-netmap-formwork/src/ui.ts:68)) collide with status hues. Move them to `--color-chart-1..4` so device type never reads as status.

---

## 5. Safe order (each step builds, looks the same or better, and is revertable alone)

1. **Tokens first, additive.** Put the new palette values in `--fw-*` and add `--fw-on-accent` and `--fw-chart-3..5`. Point `--color-dash-*` and `--status-*` at `var(--fw-…)` aliases in index.css, not hex. Changes: 1 CSS file. Result: Monitoring and status UI recolor through aliases, no TSX touched.
2. **Primitives land unused.** Add `src/formwork/ui/*` and `recipes.ts`. Keep `ui.ts` and `styles.ts` exports but re-implement `btn/solidBtn/outlineBtn/smallBtn/iconBtn/segBtn/mapBtn` as wrappers over `buttonCls`/recipes. Every old call site picks up the new look with zero call-site edits (about 46 files restyled at once, low risk because the strings are the only contract).
3. **Leaf components:** Toast, Skeleton, ErrorState, ConfirmHost → Dialog. 4 files; caller APIs unchanged.
4. **Duplicates collapse:** delete ui/EmptyState (1 caller), old StatusBadge → new (3), BadgeDot → Badge alias (5), and Monitoring local recipes (1 file, kills `dash-*`).
5. **Pages on fw tokens** (already close): Overview, Alarms, Laporan, Devices, DeviceDetail page, Access, Anomalies, MapPanel, DigitalTwin, Shell → `<Button>/<Table>/<Segmented>/<Drawer>`. 10 files, one PR per 2-3 pages.
6. **Tabs:** DevicePanel and EditorPanel → `<Tabs variant=track>`. 2 files; keyboard test.
7. **Editor and map panels:** SelectionInspector, BuildingSection, StructureTab, ToolsTab, ListTab, DataPanel, shared, inspectors, Insights, PlanPanel, HistoryPanel, Topology, Toolbar, MapView, FloorSwitcher, StatusSwitch, ReplayBar → primitives. About 17 files, the highest-traffic editing UI. Do it after the pages so the primitives have been proven.
8. **Legacy scale codemod:** run a scripted replace with the table above over the 27 `slate-` files and 13 hue files. Review the diff per file and screenshot light and dark.
9. **Delete:** the `.dark` slate/primary/hue remap ([index.css:97-179](/opt/campus-netmap-formwork/src/index.css:97)), `.on-ink` and `.dark .text-white` patches, the `--color-dash-*` and `--status-*` aliases, the wrapper exports in `ui.ts`/`styles.ts`, and the `glass-bar` default. Only after grep shows 0 consumers.
10. **Lock it:** an ESLint `no-restricted-syntax` (or a 20-line script in `npm run lint`) that fails on `slate-\d|primary-\d|(red|emerald|amber|orange|violet|blue)-\d|dash-|var\(--status-|#[0-9a-f]{6}` in `src/**/*.tsx` outside `formwork/` and `mapColors.ts`. The error message names the role to use.

The DeviceDetail merge into shared sections can run in parallel after step 5.

---

## 6. Top 10 actions, in order
1. P0: Replace `--fw-*` values with the §2 palette. This fixes the AA failures of `--fw-warning` (3.85:1) and `--fw-success` (4.49/4.26:1).
2. P0: Alias `--color-dash-*` and `--status-*` to `--fw-*` (one palette immediately, zero TSX edits).
3. P0: Build `Button`/`IconButton`/`buttonCls`. Re-point `btn`, `solidBtn`, `outlineBtn`, `smallBtn`, `iconBtn`, `mapBtn`, and `segBtn` to it (5 systems become 1 look in one PR).
4. P0: Make `Segmented` the only segmented control (radiogroup + keys + tone + block) and migrate the 5 `seg/segBtn` files.
5. P1: Move `Dialog`/`Drawer` under ConfirmHost, Toolbar help, and Shell drawer. Toast and Skeleton move to roles. Toast gains `warning` and `action`.
6. P1: Collapse duplicates: EmptyState A → B, StatusBadge/BadgeDot/stUp/HEALTH_CLS → `Badge` + `StatusBadge` with shape glyphs.
7. P1: Remove Monitoring's private design system (73 `dash-*` lines, local card and button).
8. P1: Add `Table` and migrate the 10 tables / 7 `th` copies. Add `Tabs` for DevicePanel and EditorPanel.
9. P1: Migrate editor and map panels (≈17 files) and run the `slate-*`/hue codemod. Move device-type colors to chart tokens and map hex to `mapColors.ts`.
10. P2: Delete the legacy remap, aliases, and wrappers, then add the color lint so the four-set situation cannot come back.

## 7. Open questions for the owner
1. Status labels: keep `UP / DOWN / WARN` (NOC idiom, current [StatusBadge.tsx:6-11](/opt/campus-netmap-formwork/src/components/ui/StatusBadge.tsx:6)) or move to Indonesian `Aktif / Mati / Peringatan`? Today the two DeviceDetail screens disagree.
2. Primary button: accent fill (proposed) or keep Formwork's black `solidBtn`? Black reads more "editorial", accent reads more clearly as the main action next to status colors.
3. Map controls: is losing the frosted `bg-white/95 backdrop-blur` acceptable (solid surface + border) for legibility over satellite tiles?
4. Device-type colors (router/switch/AP/server): keep four hues (moved to chart tokens) or go monochrome icons-by-shape, so the only colors on the map are status?
5. Can the side panel DeviceDetail drop features to match the page, or must it keep editor shortcuts (Edit, QR, Route) that the page lacks?
6. Font: Plus Jakarta Sans stays (not Inter, fine). Confirm no switch is wanted in this overhaul.

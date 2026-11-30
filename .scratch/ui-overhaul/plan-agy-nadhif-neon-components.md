# UI Overhaul Plan — Component System Consolidation

- **Planner ID**: `agy-nadhif-neon-components`
- **Lens**: Component System Consolidation (Tokens, Primitives, Duplicate Surfaces, Migration Plan)
- **Scope**: `/opt/campus-netmap-formwork` (`feat/formwork-dashboard`)
- **Language**: UI copy stays Indonesian; plan written terse/technical.

---

## 1. Audit Findings (Current Fragmentation)

### 1.1 Four Overlapping Token Systems (P0)
1. **Formwork semantic tokens (`--fw-*` → `--color-*`)**: `src/formwork/tokens.css:30-101`. Consumed by 19 files via Tailwind v4 `bg-(--color-*)` / `text-(--color-*)`.
2. **Legacy Monitoring tokens (`--color-dash-*`)**: `src/index.css:13-26` (light) and `src/index.css:180-193` (dark). Consumed exclusively by `src/pages/Monitoring.tsx` (73 refs). **Silent drift already occurred**: `tokens.css:66-67` has `--fw-success: #00863f`, `--fw-warning: #ad7300` (fails WCAG AA on `#f3f4f7`), while `index.css:23-24` has `--color-dash-success: #007a38`, `--color-dash-warning: #945e00`.
3. **Inline CSS-var status tokens (`--status-*`)**: `src/index.css:68-80` (light) and `src/index.css:198-210` (dark). Consumed via `style={{ ... }}` inline objects in 4 components: `StatusBadge.tsx:13-18`, `ConnectionStatus.tsx:21`, `ErrorState.tsx:20-24`, `Toast.tsx:54-60`. Bypasses Tailwind token layer completely.
4. **Inverted Tailwind palette remaps (`slate-*`, `primary-*`, `red-*`, `emerald-*`, `amber-*`, `orange-*`, `violet-*`, `blue-*`, `--color-white`)**: `src/index.css:29-52` and `src/index.css:97-179`. Consumed by 30 files (`slate-*`) and 16 files (`primary-*`), mostly legacy map/editor components (`src/ui.ts`, `DevicePanel.tsx`, `EditorPanel.tsx`, `Toolbar.tsx`, `Topology.tsx`). Requires brittle escape hatches outside `@layer`: `.dark body` (`index.css:215`), `.dark .text-white` (`index.css:217`), `.dark .on-ink` (`index.css:220-224`).

### 1.2 Five+ Button Systems (P0)
| System | Source | Files / Calls | Issues |
|---|---|---|---|
| `btn(v, size)` | `src/ui.ts:14-24` | 19 files / 102 calls | Uses remapped `slate-*`/`primary-*`/`red-*`, `rounded-lg`, `shadow-xs`, `font-medium` (raw weight). |
| `solidBtn`/`outlineBtn`/`smallBtn`/`iconBtn` | `src/formwork/styles.ts:5-9` | 10 files / 47 calls | Uses `--color-*`, `rounded-ctl`, `font-title`, `h-8`/`h-6` — incompatible sizing/padding with `btn()`. |
| `mapBtn` | `src/ui.ts:27` | 1 file (`MapView.tsx:538,541`) / 2 calls | `rounded-xl bg-white/95 shadow-md backdrop-blur`, raw `slate-*`, no `pointer-coarse:size-11`. |
| `seg` / `segBtn` | `src/ui.ts:76-78` | 5 files / 17 calls (`StatusSwitch.tsx`, `Topology.tsx`, `BuildingSection.tsx`, `SelectionInspector.tsx`) | No roving `tabIndex`, no arrow-key nav, `min-h-7` (fails 44px touch target), uses `primary-600`/`emerald-700`/`red-600`. |
| Raw / local buttons | 37 files / 200 `<button>` tags | e.g., `Monitoring.tsx:40` (`btnOutline`), `Monitoring.tsx:245,309`, `Toolbar.tsx:12` (`tb()`), `MapPanel.tsx:18` (`ctl`), `DeviceDetail.tsx:170,181` (copy icon buttons) | Ad-hoc radii (`rounded-md`, `rounded-lg`, `rounded-full`), inconsistent heights (`h-6`, `h-[26px]`, `min-h-7`, `h-9`), missing `pointer-coarse` targets. |

### 1.3 Duplicate Components & Divergent Patterns (P0 / P1)
- **Two `EmptyState` components** (P0):
  - `src/components/ui/EmptyState.tsx:5-34` (used in `DevicePanel.tsx:422`): centered, `border-dashed border-slate-200 bg-slate-50/60`, icon circle, `actionLabel`/`onAction` props.
  - `src/formwork/ui.tsx:118-127` (used in `App.tsx:47`, `Alarms.tsx:164,186,190`, `DeviceDetail.tsx:146`, `Laporan.tsx:64-66`): left-aligned, solid `border-(--color-border) bg-(--color-surface)`, `action?: ReactNode`. Note: `Alarms.tsx:186` and `Laporan.tsx:65` misuse `EmptyState` for loading states instead of `Skeleton`.
- **Two `DeviceDetail` components** (P1):
  - `src/components/DeviceDetail.tsx:28-253` (map sidebar inspector inside `DevicePanel.tsx:9`): uses `src/ui.ts`, `StatusBadge`, `PortGrid`, `StatusSwitch`, `DeviceHistory`, clipboard copy, path/impact actions.
  - `src/pages/DeviceDetail.tsx:139-184` (full-page `/perangkat/:id`): uses `src/formwork/ui.tsx`, `StatStrip`, `AreaChart`, `InfoRow`, `BadgeDot`, embedded `MapView`.
  - **Consolidation stance**: Keep two *layout containers* (compact map-inspector drawer vs full-page telemetry view), but extract shared sub-blocks (`DeviceHeader`, `DeviceMetaList` using `InfoRow` + copy action, `DeviceStatusPill`, `PortCapacityRow`) into `src/components/device/` so both surfaces share identical tokens, status badges, and copy/action primitives.
- **Two Badge systems** (P0):
  - `src/components/ui/StatusBadge.tsx:20-46` (3 callers: `DeviceDetail.tsx:143`, `DevicePanel.tsx:63`, `Insights.tsx:135`): uses `--status-*` inline styles, `rounded-full`, uppercase `UP/DOWN/WARN/N/A`, icon + `ring-1`.
  - `src/formwork/ui.tsx:31-33` (`BadgeDot`, 5 callers: `Shell.tsx:169`, `Access.tsx:73,87`, `Alarms.tsx:60,156`, `Anomalies.tsx:64`, `pages/DeviceDetail.tsx:155`): uses `TONE_SURFACE`/`TONE_TEXT`, `rounded-chip`, sentence-case Indonesian, colored dot only (fails color-blind distinction without shape/icon for `error`/`warning`).
- **Four ad-hoc Dialogs + 1 native `confirm()`** (P1):
  - `src/components/ui/ConfirmDialog.tsx:21-37` (`rounded-2xl shadow-2xl`, `slate-*` — violates ban list).
  - `src/components/Toolbar.tsx:156-164` (`rounded-2xl shadow-2xl`, `slate-*`, raw `×` close button).
  - `src/shell/Shell.tsx:103-113` (mobile drawer `<dialog>`, uses `--color-*`).
  - `src/components/Topology.tsx:341` (non-modal `role="dialog"` floating info box).
  - `src/pages/Alarms.tsx:158` uses native browser `window.confirm(...)` instead of `confirmDialog()`.
- **Nine hand-rolled `<table>` instances** (P1): `Access.tsx:62`, `Alarms.tsx:41,145`, `Anomalies.tsx:55`, `pages/DeviceDetail.tsx:105`, `Devices.tsx:70`, `Laporan.tsx:69`, `Monitoring.tsx:292`, `Overview.tsx:201`, `Toolbar.tsx:162`. Each redeclares `const th = 'py-2 pr-3 text-left text-caption ...'` and wrapper `overflow-x-auto`.
- **Two ad-hoc Tab bars** (P1): `DevicePanel.tsx:345-363` and `EditorPanel.tsx:47-65` both hand-roll `role="tablist"` / `role="tab"` with `slate-100`/`primary-700`, missing arrow-key navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`).
- **Two Form input systems** (P1): `src/ui.ts:30-35` (`input`, `inputSm`, `select`, `check`, `range` — 29 files) vs inline classes in `Alarms.tsx:66,89`, `Devices.tsx:64-66`, `Monitoring.tsx:282-288`, `MapPanel.tsx:46`.
- **Slop / Ban-list violations to eliminate** (P0):
  - `rounded-2xl` + `shadow-2xl`: `ConfirmDialog.tsx:25`, `Toolbar.tsx:156`, `Kiosk.tsx:55,144`, `Topology.tsx:90,93`.
  - Raw `font-bold`: 18 occurrences across 8 files (`Shell.tsx:87`, `EditorPanel.tsx:61,115`, `DevicePanel.tsx`, `Kiosk.tsx`, `Monitoring.tsx:71`, `DigitalTwin.tsx`, `Topology.tsx`, `Hud.tsx`).
  - Emoji / unicode icon glyphs: `EditorPanel.tsx:44` (`👁`), `Devices.tsx:24` (`⚠`), `Alarms.tsx:53` (`▾`/`▸`), `ui.ts:61` (`▶`).
  - `ReplayBar.tsx:67-88`: hardcoded `sky-50`/`sky-600`/`sky-950` (breaks dark mode and token discipline) + tracked uppercase `PUTAR ULANG` (`ReplayBar.tsx:69`).

---

## 2. Unified Palette & Token Architecture (P0)

**Decision**: Consolidate all four token sets into **one canonical token sheet** in `src/styles/tokens.css` (replacing `src/formwork/tokens.css` and removing `--color-dash-*`, `--status-*`, and the inverted `slate-*`/`primary-*` hacks from `src/index.css`).

**Direction**: Architectural Cool-Slate Neutrals (tinted hue ~248°, never pure `#000`/`#FFF` grounds) + Deep Cobalt Accent + Okabe-Ito-informed color-blind-safe status & chart palette (blue-shifted emerald for `up/success`, warm ochre-amber for `warning`, crimson-vermilion for `error`, distinct icons + dash patterns).

### 2.1 Light & Dark Hex Palette + WCAG AA Contrast Ratios

| Semantic Token | Light Hex | Dark Hex | Light on `bg` / `surface` | Dark on `bg` / `surface` | Usage |
|---|---|---|---|---|---|
| `--color-bg` | `#F8F9FB` | `#0B0D11` | — | — | App canvas, card fill |
| `--color-surface` | `#F1F3F6` | `#12151B` | — | — | Sidebar rail, subtle panel, empty state |
| `--color-surface-2` | `#E5E8EE` | `#1B1F28` | — | — | Segmented track, hover fill, recessed slot |
| `--color-glass` | `#F8F9FBD9` | `#0B0D11D4` | — | — | Sticky top bar & floating map controls only |
| `--color-fg` | `#131720` | `#EEF0F4` | **17.02:1** / **16.13:1** (AAA) | **17.04:1** / **16.02:1** (AAA) | Primary text, solid primary CTA fill |
| `--color-muted` | `#4E5563` | `#9DA4B2` | **7.11:1** / **6.74:1** (AA+) | **7.77:1** / **7.30:1** (AAA) | Secondary labels, table headers, subtitles |
| `--color-subtle` | `#636A78` | `#828A99` | **5.16:1** / **4.89:1** (AA) | **5.60:1** / **5.26:1** (AA) | Axis ticks, timestamps, placeholders |
| `--color-border` | `#D4D8E0` | `#262B36` | — | — | 1px hairlines, cards, tables, inputs |
| `--color-border-strong` | `#B5BCC8` | `#3A4150` | — | — | Hover borders, active control outlines |
| `--color-accent` | `#2D52B8` | `#7AA2F7` | **6.62:1** / **6.27:1** (AA+) | **7.72:1** / **7.26:1** (AAA) | Focus rings, links, active nav icon, selection |
| `--color-surface-accent` | `#E8EEFA` | `#182338` | — | — | Selected row/chip, active toggle tint |
| `--color-success` | `#0B6E4F` | `#48C78E` | **5.94:1** / **5.63:1** (AA+) | **9.11:1** / **8.56:1** (AAA) | UP / Online / Resolved |
| `--color-surface-success` | `#E4F4EE` | `#112921` | — | — | Success badge/toast/banner fill |
| `--color-warning` | `#9A5B00` | `#E5A93B` | **5.15:1** / **4.88:1** (AA) | **9.32:1** / **8.77:1** (AAA) | Warning / Degraded / Maintenance / Ack |
| `--color-surface-warning` | `#FBF1DF` | `#2A2110` | — | — | Warning badge/row/banner fill |
| `--color-error` | `#C2272D` | `#F4706E` | **5.50:1** / **5.22:1** (AA+) | **6.84:1** / **6.43:1** (AA+) | DOWN / Critical / Destructive CTA |
| `--color-surface-error` | `#FCEAEA` | `#2F171A` | — | — | Error badge/toast/alert fill |
| `--color-chart-1` | `#2D52B8` | `#7AA2F7` | — | — | Series 1 (Cobalt, solid line) |
| `--color-chart-2` | `#0E7C7B` | `#3CC5BF` | — | — | Series 2 (Teal, dashed `4 3`) |
| `--color-chart-3` | `#B46500` | `#E5A93B` | — | — | Series 3 (Ochre, dotted `2 3`) |
| `--color-chart-4` | `#7A42A8` | `#B794F4` | — | — | Series 4 (Plum, dash-dot `6 2 2 2`) |
| `--color-chart-5` | `#C2272D` | `#F4706E` | — | — | Series 5 (Crimson, critical/threshold) |

- **Color-blind & map legibility**: `success` (`#0B6E4F`, teal-leaning green) vs `error` (`#C2272D`) vs `warning` (`#9A5B00`) maintain distinct luminance + hue separation for deuteranopia/protanopia; on MapLibre markers, pair color with stroke ring (`DOWN` gets double ring / icon shape) and in `StatusBadge` always pair with distinct icon (`CheckCircle2`, `AlertTriangle`, `XCircle`, `HelpCircle`).
- **Inverted surface (`--color-ink`)**: Keep `--color-ink: #131720` + `--color-ink-fg: #EEF0F4` for map tooltips/HUD pills so `.dark .on-ink` hack (`index.css:220-224`) is deleted.
- **Concentric radii** (from `tokens.css:23-27`, enforced everywhere): `rounded-chip` (`6px`, inner pills/segments/table buttons) → `rounded-ctl` (`8px`, buttons/inputs/selects/segmented track) → `rounded-note` (`10px`, callouts/toasts/alerts) → `rounded-card` (`14px`, cards/dialogs) → `rounded-frame` (`20px`, outer kiosk frames only). Zero `rounded-2xl`.
- **Typography weights**: Strictly `font-body` (500), `font-title` (600), `font-figure` (700). Zero `font-bold`/`<strong>`.

---

## 3. Target Primitive Set (`src/components/ui/`)

Create a single barrel `src/components/ui/index.ts` and move/consolidate all primitives under `src/components/ui/` (retiring `src/formwork/ui.tsx` + `src/formwork/styles.ts` + button/input/seg exports from `src/ui.ts`).

### 3.1 `Button` (`src/components/ui/Button.tsx`) — P0
Replaces `btn()`, `solidBtn`, `outlineBtn`, `smallBtn`, `Monitoring.tsx:btnOutline`, raw action buttons.
- **API**:
  ```ts
  export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent'
  export type ButtonSize = 'xs' | 'sm' | 'md'
  export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant      // default 'secondary'
    size?: ButtonSize            // default 'md'
    active?: boolean             // pressed/toggle state (replaces btn('on'))
    loading?: boolean            // disables + shows Loader2 spin
    asChild?: boolean            // or separate buttonCls(variant, size, active) helper for <a> links
  }
  export function buttonCls(opts?: { variant?: ButtonVariant; size?: ButtonSize; active?: boolean }): string
  ```
- **Variants & Tokens**:
  - `primary` (solid CTA, replaces `solidBtn` & `btn('primary')`): `bg-(--color-fg) text-(--color-bg) border-transparent hover:opacity-90` (Formwork contract: `--color-fg` fills solid CTAs).
  - `secondary` (replaces `outlineBtn` & `btn('default')`): `border-(--color-border) bg-(--color-bg) text-(--color-fg) hover:bg-(--color-surface) hover:border-(--color-border-strong)`.
  - `accent` (active tool / selection CTA): `border-(--color-accent) bg-(--color-accent) text-(--color-bg) hover:opacity-90`.
  - `ghost` (replaces `btn('ghost')`): `border-transparent bg-transparent text-(--color-muted) hover:bg-(--color-surface-2) hover:text-(--color-fg)`.
  - `danger` (replaces `btn('danger')`): `border-(--color-error)/40 bg-(--color-surface-error) text-(--color-error) hover:border-(--color-error)`.
  - `active=true` (replaces `btn('on')`): `border-(--color-accent)/40 bg-(--color-surface-accent) text-(--color-accent)`.
- **Sizes**:
  - `xs` (`h-6 px-2 text-caption rounded-chip`, replaces `smallBtn`, inline table/replay actions)
  - `sm` (`h-7 px-2.5 text-caption rounded-ctl`, replaces `btn(..., 'sm')`, dense sidebar/editor)
  - `md` (`h-8 px-3 text-body rounded-ctl`, replaces `solidBtn`/`outlineBtn`/`btn(..., 'md')`)
  - All sizes include `pointer-coarse:min-h-11` for 44px touch targets, `font-title`, `transition-[background-color,border-color,color,opacity,transform] duration-(--motion-dur-fast) active:scale-[0.98]`, instant `:focus-visible` ring `outline-2 outline-(--color-accent) outline-offset-2`.

### 3.2 `IconButton` (`src/components/ui/IconButton.tsx`) — P0
Replaces `iconBtn`, `mapBtn`, `MapPanel.tsx:ctl`, `Toolbar.tsx:TB`, `DeviceDetail.tsx:170,181`, `Toast.tsx:68`.
- **API**:
  ```ts
  export interface IconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
    'aria-label': string         // REQUIRED for a11y
    variant?: 'outline' | 'ghost' | 'floating' | 'tool'
    size?: 'sm' | 'md' | 'lg'
    active?: boolean             // sets aria-pressed
    shortcut?: string            // optional kbd hint in tooltip
  }
  ```
- **Variants**:
  - `outline` (replaces `iconBtn` in `Shell.tsx`, `MapPanel.tsx`): `border-(--color-border) bg-(--color-bg) text-(--color-fg) hover:bg-(--color-surface)`.
  - `ghost` (replaces panel collapse, copy IP/MAC, toast dismiss): `border-transparent bg-transparent text-(--color-muted) hover:bg-(--color-surface-2) hover:text-(--color-fg)`.
  - `floating` (replaces `mapBtn` in `MapView.tsx` & `MapPanel.tsx:Zoom`): `glass-bar border-(--color-border) text-(--color-fg) shadow-sm hover:bg-(--color-bg)`.
  - `tool` (replaces `Toolbar.tsx:TB`): `active` uses `bg-(--color-surface-accent) text-(--color-accent) border-(--color-accent)/40` (toggle) or `bg-(--color-accent) text-(--color-bg)` (selected draw tool).
- **Sizes**: `sm` (`size-7 rounded-chip`), `md` (`size-8 rounded-ctl`), `lg` (`size-10 rounded-ctl`, map overlays). All enforce `pointer-coarse:size-11`.

### 3.3 `Segmented` (`src/components/ui/Segmented.tsx`) — P0
Unifies `src/formwork/ui.tsx:81` (`Segmented`) and `src/ui.ts:76-78` (`seg`/`segBtn`).
- **API**:
  ```ts
  export interface SegmentedOption<T extends string> {
    value: T
    label: ReactNode
    tone?: 'default' | 'success' | 'error' // supports StatusSwitch UP/DOWN
    title?: string
    disabled?: boolean
  }
  export interface SegmentedProps<T extends string> {
    value: T
    options: readonly SegmentedOption<T>[]
    onChange: (v: T) => void
    label: string
    size?: 'sm' | 'md'
    fullWidth?: boolean          // replaces `flex w-full` in BuildingSection/SelectionInspector
  }
  ```
- **Behavior & Tokens**: Keeps WAI-ARIA `role="radiogroup"` + `role="radio"` + roving `tabIndex` + `ArrowLeft`/`ArrowRight`/`Home`/`End` from `formwork/ui.tsx:81-104`. Fixes height bug in `formwork/ui.tsx:99` where `sm` was `h-7` and `md` was `h-6.5` (inverted!) → `sm`: `h-6.5`, `md`: `h-7` inside `p-0.5 rounded-ctl bg-(--color-surface-2)` with active item `rounded-chip border-(--color-border) bg-(--color-bg) text-(--color-fg)` (or `bg-(--color-surface-success) text-(--color-success)` / `bg-(--color-surface-error) text-(--color-error)` when `tone` is set).

### 3.4 `Badge` & `StatusBadge` (`src/components/ui/Badge.tsx`) — P0
Unifies `BadgeDot` (`formwork/ui.tsx:31`), `StatusBadge` (`components/ui/StatusBadge.tsx:20`), `ConnectionStatus` pill (`ConnectionStatus.tsx:20`), and inline `Monitoring.tsx:24-25` pills.
- **API**:
  ```ts
  export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'error'
  export function Badge({ tone = 'neutral', dot, icon, size = 'md', children, className }: {
    tone?: Tone; dot?: boolean; icon?: ReactNode; size?: 'sm' | 'md'; children: ReactNode; className?: string
  })
  export type DeviceStatus = 'up' | 'down' | 'warning' | 'unknown' | 'maintenance'
  export function StatusBadge({ status, label, size = 'md', className }: {
    status: DeviceStatus; label?: string; size?: 'sm' | 'md'; className?: string
  })
  ```
- **Design**:
  - `Badge`: `rounded-chip px-2 py-0.5 text-caption font-body` (or `sm`: `px-1.5 py-px text-micro`), uses `bg-(--color-surface-${tone}) text-(--color-${tone}) border border-(--color-${tone})/25`. Sentence case, untracked (Hallmark Floor #9 — eliminates tracked uppercase `UP`/`DOWN`/`WARN`).
  - `StatusBadge`: Thin semantic wrapper over `Badge` with built-in Indonesian defaults (`Online`, `Down`, `Peringatan`, `Tidak diketahui`, `Maintenance`) and color-blind-safe Lucide icons (`CheckCircle2`, `XCircle`, `AlertTriangle`, `HelpCircle`, `Wrench`). Replaces both `BadgeDot` and legacy `StatusBadge`.

### 3.5 `Card` & `Panel` (`src/components/ui/Card.tsx`, `src/components/ui/Panel.tsx`) — P1
Unifies `formwork/ui.tsx:Card`, `Monitoring.tsx:37` (`card` + `CardHead`), `ui.ts:38` (`panel`), `ui.ts:28` (`floating`), and `Kiosk.tsx:55`.
- **`Card` API**: Keep `formwork/ui.tsx:10-27` API (`title`, `subtitle`, `meta`, `footer`, `children`, `id`, `className`) + add `padding?: 'sm' | 'md'` (`p-3.5` for dense sidebar cards like `components/DeviceDetail.tsx:128,163` vs `p-5` for dashboard bento) and `tone?: 'default' | 'subtle'` (`bg-(--color-bg)` vs `bg-(--color-surface)`). Always `rounded-card border border-(--color-border)` — zero shadow, zero nested card-in-card (Hallmark Floor #11).
- **`Panel` API**: For map/editor sidebars (`DevicePanel`, `EditorPanel`) and floating overlays (`Toolbar`, `MapPanel` legend/controls):
  - `variant?: 'sidebar' | 'floating'`
  - `sidebar`: `h-full w-full overflow-y-auto border-r border-(--color-border) bg-(--color-bg) text-(--color-fg)` (replaces `ui.ts:38`).
  - `floating`: `glass-bar rounded-card border border-(--color-border) shadow-sm text-(--color-fg)` (replaces `ui.ts:28` & `MapPanel.tsx:19`).

### 3.6 `Table` (`src/components/ui/Table.tsx`) — P1
Replaces 9 hand-rolled `<table>` implementations (`Access`, `Alarms` ×2, `Anomalies`, `DeviceDetail`, `Devices`, `Laporan`, `Monitoring`, `Overview`).
- **API** (composable thin wrappers — no heavy grid library):
  ```ts
  export function DataTable({ minWidth = 640, children, className }: { minWidth?: number; children: ReactNode; className?: string })
  export function Th({ align = 'left', children, className }: { align?: 'left' | 'right'; children?: ReactNode; className?: string })
  export function Tr({ tone, muted, children, className }: { tone?: 'warning' | 'error' | 'subtle'; muted?: boolean; children: ReactNode; className?: string })
  export function Td({ align = 'left', mono, numeric, children, className }: { align?: 'left' | 'right'; mono?: boolean; numeric?: boolean; children?: ReactNode; className?: string })
  ```
- **Tokens**: `border-b border-(--color-border)`, `Th` = `py-2 pr-3 text-caption font-body text-(--color-muted)` (sentence case, untracked), `Td` = `py-2.5 pr-3 text-body text-(--color-fg)` + `tabular-nums` when `numeric` + `font-mono text-caption` when `mono`. Enforces `overflow-x-auto print:overflow-visible` wrapper.

### 3.7 `Input`, `SearchInput`, `Select`, `Checkbox`, `Range` (`src/components/ui/Field.tsx`) — P1
Replaces `ui.ts:30-35` (`input`, `inputSm`, `select`, `check`, `range`, `label`, `chk`) and inline fields in `Alarms.tsx:66,89`, `Devices.tsx:64-66`, `Monitoring.tsx:282-288`, `MapPanel.tsx:46`.
- **API**:
  ```ts
  export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
    size?: 'sm' | 'md'
    invalid?: boolean
  }
  export interface SearchInputProps extends Omit<InputProps, 'type'> {
    onClear?: () => void         // adds accessible clear IconButton when value non-empty
  }
  export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
    size?: 'sm' | 'md'
    invalid?: boolean
  }
  export function Field({ label, hint, error, htmlFor, children, className }: { ... })
  ```
- **Tokens**: `rounded-ctl border border-(--color-border) bg-(--color-bg) text-(--color-fg) placeholder:text-(--color-subtle) focus:border-(--color-accent) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-1 disabled:bg-(--color-surface) disabled:text-(--color-subtle) pointer-coarse:min-h-11`. `sm` = `h-7 px-2 text-caption`, `md` = `h-8 px-2.5 text-body`. `invalid` swaps border to `border-(--color-error)`.

### 3.8 `Tabs` (`src/components/ui/Tabs.tsx`) — P1
Replaces ad-hoc `role="tablist"` in `DevicePanel.tsx:344-364` and `EditorPanel.tsx:47-65`.
- **API**:
  ```ts
  export interface TabItem<T extends string> {
    value: T
    label: string
    icon?: ReactNode
    badge?: number
    badgeTone?: 'error' | 'warning' | 'neutral'
  }
  export function Tabs<T extends string>({ value, items, onChange, label, layout = 'horizontal' }: {
    value: T; items: readonly TabItem<T>[]; onChange: (v: T) => void; label: string; layout?: 'horizontal' | 'stacked'
  })
  ```
- **A11y & Tokens**: Full WAI-ARIA `tablist`/`tab`, roving `tabIndex`, `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard nav. Track `rounded-ctl bg-(--color-surface-2) p-0.5`; active tab `rounded-chip border border-(--color-border) bg-(--color-bg) text-(--color-fg) font-title`; inactive `text-(--color-muted) hover:text-(--color-fg)`. Replaces `primary-700`/`slate-100` in both panels.

### 3.9 `Dialog` & `ConfirmDialog` (`src/components/ui/Dialog.tsx`, `src/components/ui/ConfirmDialog.tsx`) — P1
Unifies `<dialog>` in `ConfirmDialog.tsx:21`, `Toolbar.tsx:156`, `Shell.tsx:103` (drawer variant), and replaces native `confirm()` in `Alarms.tsx:158`.
- **API**:
  ```ts
  export function Dialog({ open, onClose, title, size = 'md', position = 'center', children, footer }: {
    open: boolean; onClose: () => void; title: string
    size?: 'sm' | 'md' | 'lg'    // 26rem / 36rem / 44rem
    position?: 'center' | 'drawer-left'
    children: ReactNode; footer?: ReactNode
  })
  ```
- **Tokens**: Uses native `<dialog>` `showModal()` (built-in focus trap, `Esc` close, focus return). `rounded-card border border-(--color-border) bg-(--color-bg) text-(--color-fg) shadow-md backdrop:bg-black/40` (removes banned `rounded-2xl shadow-2xl`). `ConfirmDialog` renders on top of `Dialog` using `Button` (`secondary` + `primary`/`danger`). Migrate `Alarms.tsx:158` from `window.confirm` to `confirmDialog()`.

### 3.10 `Toast` (`src/components/ui/Toast.tsx`) — P1
Keep Zustand store + `toast.success/error/info` API (`Toast.tsx:21-37`), add `toast.warning`.
- **Changes**:
  - Replace inline `style={{ backgroundColor: 'var(--status-*)' }}` (`Toast.tsx:54-60`) and `bg-white/95 text-slate-800` (`Toast.tsx:63`) with semantic tokens: `bg-(--color-surface-${tone}) border-(--color-${tone})/30 text-(--color-${tone})` for success/warning/error, and `bg-(--color-bg) border-(--color-border) text-(--color-fg)` for info.
  - Replace `rounded-xl shadow-lg backdrop-blur` (`Toast.tsx:62`) with `rounded-note shadow-md` (no unnecessary blur on opaque toasts).
  - Replace raw close button (`Toast.tsx:68-75`) with `<IconButton variant="ghost" size="sm" aria-label="Tutup notifikasi" />`.
  - Use `role="alert"` + `aria-live="assertive"` for `error` toasts, `role="status"` + `aria-live="polite"` for others.

### 3.11 `EmptyState` (`src/components/ui/EmptyState.tsx`) — P0
Merges `src/components/ui/EmptyState.tsx` and `src/formwork/ui.tsx:118-127`.
- **API**:
  ```ts
  export function EmptyState({ title, description, icon, action, align = 'start', className }: {
    title: string; description?: string; icon?: ReactNode; action?: ReactNode
    align?: 'start' | 'center'   // 'start' for page cards, 'center' for narrow sidebar/map panel
    className?: string
  })
  ```
- **Tokens**: `rounded-card border border-(--color-border) bg-(--color-surface) p-5` (or `p-4` when `align="center"`), `text-title font-title text-(--color-fg)`, `text-body text-(--color-muted)`. Callers pass `<Button>` in `action` (eliminates `actionLabel`/`onAction` prop duplication in `DevicePanel.tsx:422`).
- **Companion `ErrorState`**: Update `src/components/ui/ErrorState.tsx` to drop inline `--status-down-*` styles (`ErrorState.tsx:20-24`) in favor of `rounded-note border-(--color-error)/30 bg-(--color-surface-error) text-(--color-error)` and `<Button variant="secondary" size="sm">`.

### 3.12 `Skeleton` (`src/components/ui/Skeleton.tsx`) — P1
Unifies `src/components/ui/Skeleton.tsx` (`bg-slate-200/80`) and ad-hoc `animate-pulse` divs (`Overview.tsx:45,116`, `Anomalies.tsx:34`, `pages/DeviceDetail.tsx:147`, plus loading-as-EmptyState bugs in `Alarms.tsx:186` and `Laporan.tsx:65`).
- **API**:
  ```ts
  export function Skeleton({ className, rounded = 'ctl' }: { className?: string; rounded?: 'chip' | 'ctl' | 'card' })
  export function StatStripSkeleton({ count = 4 }: { count?: number })
  export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number })
  export function ChartSkeleton({ height = 220 }: { height?: number })
  export function PanelSkeleton({ label?: string })
  export function DeviceHistorySkeleton()
  ```
- **Tokens**: `animate-pulse bg-(--color-surface-2)` (respects `prefers-reduced-motion: reduce` from `index.css:87-89`).

---

## 4. Migration Map (Old → New) & Safe Execution Order

### 4.1 Old → New Mapping with File Counts

| Old Symbol / File | Files | New Target | Priority |
|---|---|---|---|
| `src/formwork/tokens.css` (`--fw-*`) | 1 (defs) + 19 consumers | `src/styles/tokens.css` (same `--color-*` Tailwind v4 names, new palette hexes) | P0 |
| `src/index.css` `--color-dash-*` | 2 (`index.css`, `Monitoring.tsx`: 73 refs) | `--color-*` tokens in `src/styles/tokens.css` | P0 |
| `src/index.css` `--status-*` | 5 (`index.css`, `StatusBadge`, `ConnectionStatus`, `ErrorState`, `Toast`) | `--color-success/warning/error` + `--color-surface-*` | P0 |
| `src/index.css` remapped `slate-*`/`primary-*` | 30 (`slate-*`), 16 (`primary-*`) | `--color-*` semantic tokens; delete `.dark` scale inversion + `.on-ink` hack | P1 |
| `src/formwork/styles.ts` (`solidBtn`, `outlineBtn`, `smallBtn`, `iconBtn`) | 10 files (47 calls) | `Button`, `buttonCls`, `IconButton` in `src/components/ui/` | P0 |
| `src/ui.ts` `btn()` | 19 files (102 calls) | `Button` (`variant`, `size`, `active`) | P0 |
| `src/ui.ts` `mapBtn` + `MapPanel.tsx:ctl` + `Toolbar.tsx:TB` | 3 files (`MapView`, `MapPanel`, `Toolbar`) | `IconButton` (`variant="floating" \| "tool"`) | P0 |
| `src/ui.ts` `seg`/`segBtn` + `formwork/ui.tsx:Segmented` | 5 (`seg`) + 8 (`Segmented`) = 13 files | Unified `src/components/ui/Segmented.tsx` | P0 |
| `src/components/ui/EmptyState.tsx` + `formwork/ui.tsx:EmptyState` | 2 + 4 = 6 files | Unified `src/components/ui/EmptyState.tsx` | P0 |
| `src/components/ui/StatusBadge.tsx` + `formwork/ui.tsx:BadgeDot` | 4 + 6 = 10 files | Unified `src/components/ui/Badge.tsx` (`Badge`, `StatusBadge`) | P0 |
| `src/formwork/ui.tsx:Card` + `Monitoring.tsx:card` + `ui.ts:panel/floating` | 15+ files | `Card` (`src/components/ui/Card.tsx`) + `Panel` (`src/components/ui/Panel.tsx`) | P1 |
| Hand-rolled `<table>` + `const th = ...` | 9 files | `DataTable`/`Th`/`Tr`/`Td` (`src/components/ui/Table.tsx`) | P1 |
| `src/ui.ts` `input`/`inputSm`/`select`/`check`/`range` + inline fields | 29 files + 4 pages | `Input`, `SearchInput`, `Select`, `Field` (`src/components/ui/Field.tsx`) | P1 |
| Hand-rolled `role="tablist"` (`DevicePanel`, `EditorPanel`) | 2 files | `Tabs` (`src/components/ui/Tabs.tsx`) | P1 |
| Ad-hoc `<dialog>` (`ConfirmDialog`, `Toolbar`, `Shell`) + `Alarms.tsx:158` `confirm()` | 4 files | `Dialog` + `ConfirmDialog` (`src/components/ui/Dialog.tsx`) | P1 |
| `src/components/ui/Skeleton.tsx` + inline `animate-pulse` | 5 + 4 = 9 files | Expanded `src/components/ui/Skeleton.tsx` | P1 |
| `src/components/DeviceDetail.tsx` + `src/pages/DeviceDetail.tsx` | 2 files | Shared sub-blocks in `src/components/device/` (keep 2 layout containers) | P2 |
| `src/ui.ts` remaining utilities (`cx`, `textOn`, `handle`, `DEV_DOT`/`dot`) | 46 files (`cx` alone) | Move `cx`/`textOn` to `src/lib/cn.ts`, `handle` to `src/components/editor/handles.ts`, delete `src/ui.ts` | P2 |

### 4.2 Safe Migration Order (Zero Broken Intermediate States)

Execute in **6 additive-then-delete waves**, verifying `tsc --noEmit` + visual check (light, dark, 390px) after each wave:

1. **Wave 1 — Canonical Tokens (`P0`)**: Introduce `src/styles/tokens.css` with the new light/dark palette and `--color-chart-1..5`. Temporarily alias `--color-dash-*` and `--status-*` to the new `--color-*` tokens in `src/index.css` so zero pages break while colors unify immediately.
2. **Wave 2 — Build & Export Unified Primitives (`P0`)**: Create `Button`, `IconButton`, `Segmented`, `Badge`/`StatusBadge`, `EmptyState`, `ErrorState`, `Card`, `Panel`, `Table`, `Field`, `Tabs`, `Dialog`, `Toast`, `Skeleton` in `src/components/ui/` + barrel `index.ts`. Re-export `Card`, `StatStrip`, `Meter`, `InfoRow`, `Sparkline` from `src/components/ui/` (or move out of `src/formwork/ui.tsx`).
3. **Wave 3 — Migrate Dashboard Pages (`P0`/`P1`)**: Migrate `Shell.tsx`, `Overview.tsx`, `Devices.tsx`, `Alarms.tsx` (replace `window.confirm` + loading `EmptyState`), `Anomalies.tsx`, `Laporan.tsx`, `Access.tsx`, `pages/DeviceDetail.tsx`, `MapPanel.tsx`, `Kiosk.tsx`, and `Monitoring.tsx` (deleting all 73 `dash-*` refs and local `btnOutline`/`card`/`Stat`/`Spark`). Delete `--color-dash-*` from `src/index.css`.
4. **Wave 4 — Migrate Map & Inspector Components (`P1`)**: Migrate `DigitalTwin.tsx`, `DevicePanel.tsx`, `components/DeviceDetail.tsx`, `Insights.tsx`, `StatusSwitch.tsx`, `ReplayBar.tsx` (removing hardcoded `sky-*`), `MapView.tsx` (`mapBtn`), `Topology.tsx` (`segBtn`, `rounded-2xl`), `ConnectionStatus.tsx`, `HistoryPanel.tsx`, `PlanPanel.tsx`. Delete `--status-*` from `src/index.css`.
5. **Wave 5 — Migrate Editor Subsystem (`P1`/`P2`)**: Migrate `EditorPanel.tsx`, `Toolbar.tsx` (`TB`, help `<dialog>`), and `src/components/editor/*` (`BuildingSection`, `SelectionInspector`, `StructureTab`, `ToolsTab`, `CheckTab`, `ListTab`, `DataPanel`, `shared.tsx`, `inspectors.tsx`). Extract shared `DeviceDetail` sub-blocks into `src/components/device/`.
6. **Wave 6 — Deletion Pass (`P2`)**: Delete `src/formwork/styles.ts`, `src/formwork/ui.tsx`, `src/formwork/tokens.css`, `src/ui.ts` (after moving `cx`/`textOn` and map `handle`), and strip the inverted `slate-*`/`primary-*`/`.on-ink` block from `src/index.css`. Run `node <anti-slop-formwork>/scripts/check-rules.mjs src/` to verify zero regressions.

---

## 5. Top 10 Actions in Order

1. **Create `src/styles/tokens.css`** with the unified light/dark hex palette, WCAG AA contrast-verified tokens, `--color-chart-1..5`, concentric radii, and weight tokens; alias `--color-dash-*` and `--status-*` temporarily in `src/index.css`. *(P0)*
2. **Build `Button` (`buttonCls`) and `IconButton`** in `src/components/ui/` with 5 variants, 3 sizes, `pointer-coarse:min-h-11`, and `:focus-visible`. *(P0)*
3. **Unify `Segmented`, `Badge`/`StatusBadge`, and `EmptyState`/`ErrorState`** in `src/components/ui/`, fixing `Segmented` inverted height (`formwork/ui.tsx:99`), adding icons to `StatusBadge` for color-blind safety, and removing inline `--status-*` styles. *(P0)*
4. **Build `Card`, `Panel`, `Table`, `Field` (`Input`/`SearchInput`/`Select`), `Tabs`, `Dialog`, and expanded `Skeleton`** in `src/components/ui/` and update `Toast.tsx` to semantic tokens. *(P1)*
5. **Rewrite `src/pages/Monitoring.tsx`** onto unified primitives + tokens, deleting its duplicate `card`/`Stat`/`Spark`/`btnOutline` and all 73 `dash-*` references, then remove `--color-dash-*` from `src/index.css`. *(P0)*
6. **Migrate remaining dashboard pages** (`Shell`, `Overview`, `Devices`, `Alarms`, `Anomalies`, `Laporan`, `Access`, `pages/DeviceDetail`, `MapPanel`, `Kiosk`), replacing `Alarms.tsx:158` `window.confirm()`, replacing loading `EmptyState`s with `Skeleton`, and removing `rounded-2xl` / emoji (`⚠`). *(P1)*
7. **Migrate Map & Topology surfaces** (`DigitalTwin`, `DevicePanel`, `components/DeviceDetail`, `MapView`, `Topology`, `StatusSwitch`, `ReplayBar`, `Insights`), eliminating `mapBtn`, `segBtn`, hardcoded `sky-*`, and `--status-*`. *(P1)*
8. **Migrate Editor panel & toolbar** (`EditorPanel`, `Toolbar`, `src/components/editor/*`), replacing `btn()`, `tb()`, ad-hoc `role="tablist"`, `rounded-2xl shadow-2xl` help dialog, and `👁` emoji. *(P1)*
9. **Extract shared device sub-blocks** (`DeviceHeader`, `DeviceMetaList`, `PortCapacityRow`) into `src/components/device/` used by both `components/DeviceDetail.tsx` and `pages/DeviceDetail.tsx`. *(P2)*
10. **Final deletion pass**: Remove `src/formwork/styles.ts`, `src/formwork/ui.tsx`, `src/formwork/tokens.css`, `src/ui.ts`, and the `.dark` Tailwind color-scale inversion + `.on-ink` hack in `src/index.css`; verify zero `rounded-2xl`, `shadow-2xl`, `font-bold`, or raw hex literals outside `tokens.css` and map/canvas data constants. *(P2)*

---

## 6. Open Questions for the Owner

1. **Primary CTA fill**: Formwork's contract uses high-contrast `--color-fg` (`#131720` light / `#EEF0F4` dark) for solid primary buttons (`solidBtn`) and reserves `--color-accent` (`#2D52B8` / `#7AA2F7`) for focus/links/selection. Legacy editor (`btn('primary')` in `EditorPanel.tsx:39` "Selesai") used blue accent fill. Confirm whether **all** solid primary CTAs (including Editor "Selesai") should unify on `--color-fg`, or keep `variant="accent"` for the Editor's primary finish button.
2. **Monitoring page vs Overview/Devices overlap**: `src/pages/Monitoring.tsx` (430 lines, `dash-*` tokens) duplicates `StatStrip`, device table, building list, and alarms from `Overview.tsx` and `Devices.tsx`. Should Wave 3 only swap its primitives/tokens in-place, or also trim duplicated widgets?
3. **MapLibre & Topology canvas colors**: `MapView.tsx` (33 hex refs) and `Topology.tsx` (9 hex refs) pass hex strings to WebGL/SVG layers where CSS `var(--color-*)` doesn't resolve directly. Should we expose a tiny typed `getThemeColors()` helper reading `getComputedStyle(document.documentElement)` from `tokens.css` so map/topology colors stay 100% synced with the new palette?

# Component System Consolidation Plan — Campus NetMap / NetTwin

- **Planner ID:** `agy-nadhif-hydrogen-components`
- **Lens:** Component System Consolidation
- **Target:** `/opt/campus-netmap-formwork` (`feat/formwork-dashboard`)
- **Constraint:** Planning only. Indonesian UI copy preserved.

---

## 1. Current Fragmentation Audit (with `file:line` & file counts)

### 1.1 Overlapping Token Sets (4 competing layers)
1. **`--fw-*` / `@theme inline` (`src/formwork/tokens.css:30-101`):** Defines `--color-bg`, `--color-surface`, `--color-surface-2`, `--color-fg`, `--color-muted`, `--color-subtle`, `--color-border`, `--color-accent`, `--color-success`, `--color-warning`, `--color-error`, `--color-surface-*`, `--radius-chip/ctl/note/card/frame`, `--text-micro/caption/body/title/value`. Used across `src/formwork/*`, `src/shell/Shell.tsx`, and 8 dashboard pages (`Overview`, `Devices`, `DeviceDetail`, `Alarms`, `Anomalies`, `Access`, `Laporan`, `MapPanel`).
2. **`--color-dash-*` (`src/index.css:13-26`, `src/index.css:180-193`):** Duplicates `--fw-*` with slightly different values (`--color-dash-success: #007a38` vs `--fw-success: #00863f`; `--color-dash-warning: #945e00` vs `--fw-warning: #ad7300`). Used **only** in `src/pages/Monitoring.tsx:22-298` alongside hardcoded `rounded-[14px]` (`Monitoring.tsx:37`) and `text-[15px]` (`Monitoring.tsx:38`).
3. **`--status-*` (`src/index.css:68-80`, `src/index.css:198-210`):** Separate CSS variables (`--status-up-bg/fg/border`, `--status-down-*`, `--status-warn-*`, `--status-unknown-*`) applied via inline `style={...}` in `src/components/ui/StatusBadge.tsx:13-18`, `src/components/ui/Toast.tsx:54-60`, `src/components/ui/ErrorState.tsx:20-24`, `src/components/ui/ConnectionStatus.tsx:21`.
4. **Remapped `slate-*` / `primary-*` + `.dark` inversion (`src/index.css:29-52`, `src/index.css:95-179`):** Remaps Tailwind's `slate-*`, `primary-*`, `red-*`, `emerald-*`, `amber-*`, `orange-*`, `violet-*`, `blue-*`, and `--color-white: #111316` in `.dark`, requiring `.dark .text-white` (`src/index.css:217`) and `.dark .on-ink` (`src/index.css:220-224`) escape hatches. Used by `src/ui.ts` and `30` files (`slate-`), `16` files (`primary-`).

### 1.2 Five Button Systems + Raw `<button>` Sprawl
| System | Source | Files | Examples |
|---|---|---|---|
| `btn(variant, size)` | `src/ui.ts:14-24` | **19 files** | `DeviceDetail.tsx:100`, `EditorPanel.tsx:40`, `ConfirmDialog.tsx:33-34`, `EmptyState.tsx:28`, `ErrorState.tsx:33` |
| `solidBtn` / `outlineBtn` / `smallBtn` / `iconBtn` | `src/formwork/styles.ts:5-10` | **10 files** | `Overview.tsx:40,81`, `Alarms.tsx:53,128`, `Devices.tsx:83`, `Shell.tsx:109,140,150` |
| `mapBtn` | `src/ui.ts:27` | **2 files** | `MapView.tsx:538,541` (floating map controls) |
| `segBtn` + `seg` | `src/ui.ts:76-78` | **5 files** | `StatusSwitch.tsx`, `Topology.tsx`, `BuildingSection.tsx`, `SelectionInspector.tsx` |
| Local `btnOutline` | `src/pages/Monitoring.tsx:40` | **1 file** | `Monitoring.tsx` (duplicates `outlineBtn`) |
| Raw `<button>` (unstandardized) | Inline `className` | **37 files** (total `<button` files; ~18 with ad-hoc styling) | `DevicePanel.tsx:341,345,373`, `EditorPanel.tsx:44,52`, `Toast.tsx:68`, `Toolbar.tsx` |

### 1.3 Duplicate Components & Functional UX Bugs
- **Two `EmptyState` components:**
  - `src/components/ui/EmptyState.tsx:5-34` (centered, dashed `border-slate-200`, `rounded-xl`, takes `actionLabel`/`onAction`; used in `DevicePanel.tsx:422`).
  - `src/formwork/ui.tsx:118-127` (left-aligned, solid `border-(--color-border)`, `bg-(--color-surface)`, `rounded-card`, takes `action?: ReactNode`; used in `App.tsx:47`, `Alarms.tsx:164,186,190`, `DeviceDetail.tsx:146`, `Laporan.tsx:64-66`).
- **Two `DeviceDetail` components:**
  - `src/components/DeviceDetail.tsx:28-253` (map sidebar inspector inside `DevicePanel.tsx:399` — uses `slate-*`, `btn()`, `StatusBadge`, `PortGrid`, `StatusSwitch`, clipboard copy, path/impact actions).
  - `src/pages/DeviceDetail.tsx:139-184` (full `/perangkat/:id` page — uses `Shell`, `Card`, `StatStrip`, `AreaChart`, `Meter`, `outlineBtn`, `InfoRow`). **Gap:** The page lacks quick IP/MAC copy, QR link, and direct "Cek dampak" / "Jalur dari sini" actions present in the drawer; the drawer uses legacy `slate-*` tokens.
- **Three Badge / Status systems:**
  - `StatusBadge` (`src/components/ui/StatusBadge.tsx:20-46`, uses `--status-*` inline styles, `rounded-full`).
  - `BadgeDot` & `Dot` (`src/formwork/ui.tsx:30-33`, uses `TONE_SURFACE`/`TONE_TEXT`, `rounded-chip`).
  - Ad-hoc `HEALTH_CLS` / `SEV_CLS` / `ST_DOT` (`src/pages/Monitoring.tsx:22-28`, uses `bg-dash-*`).
- **Toast & ConfirmHost mounting bug (P0):**
  - `Toaster` and `ConfirmHost` are mounted **only** in `src/pages/DigitalTwin.tsx:439` (not in `src/App.tsx`). Yet `src/pages/Monitoring.tsx:7` calls `toast.*`, which silently queues toasts with no visible `<Toaster />`! Meanwhile `src/pages/Alarms.tsx:158` falls back to native blocking `window.confirm(...)` instead of `confirmDialog(...)`.
- **Two Tab / Segmented systems:**
  - `Segmented` (`src/formwork/ui.tsx:81-105`) with proper `role="radiogroup"` + ArrowLeft/Right keyboard nav.
  - `segBtn` (`src/ui.ts:76-78`) without keyboard roving tabindex.
  - Ad-hoc `role="tablist"` in `DevicePanel.tsx:344-365` and `EditorPanel.tsx:47-65` without ArrowLeft/Right keyboard handling and hardcoded `bg-slate-100`/`bg-white`.
- **Ten unstandardized `<table` implementations:** `Access.tsx:62`, `Alarms.tsx:41,145`, `Anomalies.tsx:55`, `DeviceDetail.tsx:105`, `Devices.tsx:70`, `Laporan.tsx:69`, `Monitoring.tsx:292`, `Overview.tsx:201`, `Toolbar.tsx:162` — each repeating `th` class strings, `overflow-x-auto`, and `border-b border-(--color-border)`.
- **22 files with raw `<input>`, `<select>`, `<textarea>`:** Mixing `src/ui.ts:30-33` (`input`, `inputSm`, `select`), `Alarms.tsx:66,89` (`field`), `Devices.tsx:64-66` (inline search box), and raw unstyled controls (`DevicePanel.tsx:335-340`).

---

## 2. Consolidated Semantic Token Palette (WCAG AA Verified)

Consolidate `--fw-*`, `--color-dash-*`, `--status-*`, and `slate-*`/`primary-*` into one canonical semantic token layer in `src/tokens.css` (mapped in `@theme inline` to `--color-*`).

| Token | Light Hex | Dark Hex | Role & Notes |
|---|---|---|---|
| `bg` | `#F8FAFC` | `#0B0D11` | App canvas |
| `surface` | `#FFFFFF` | `#12151B` | Elevated card / panel / dialog |
| `surface-2` | `#F1F5F9` | `#1B2028` | Subtle inset / table hover / segmented track |
| `fg` | `#0F172A` | `#F1F5F9` | Primary text |
| `muted` | `#475569` | `#94A3B8` | Secondary text, labels |
| `subtle` | `#64748B` | `#7C8B9E` | Captions, placeholders, timestamps |
| `border` | `#E2E8F0` | `#242B35` | Default 1px hairline |
| `border-strong` | `#CBD5E1` | `#36404F` | Interactive control border, focusable edges |
| `accent` | `#2563EB` | `#60A5FA` | Primary action, active nav, chart series 1 |
| `accent-fg` | `#FFFFFF` | `#0B0D11` | Text on solid `accent` |
| `accent-surface` | `#EFF6FF` | `#172554` | Tinted accent surface (selected row, active chip) |
| `success` | `#047857` | `#34D399` | UP / Normal (emerald, distinct from blue/red) |
| `success-surface` | `#ECFDF5` | `#062E24` | Tinted success bg |
| `warning` | `#B45309` | `#FBBF24` | WARN / Degraded (amber, high luminance contrast) |
| `warning-surface` | `#FFFBEB` | `#2E2006` | Tinted warning bg |
| `error` | `#DC2626` | `#F87171` | DOWN / Critical (crimson) |
| `error-surface` | `#FEF2F2` | `#331012` | Tinted error bg |
| `chart-1..5` | `#2563EB`, `#0D9488`, `#D97706`, `#7C3AED`, `#64748B` | `#60A5FA`, `#2DD4BF`, `#FBBF24`, `#A78BFA`, `#94A3B8` | Okabe-Ito-inspired distinguishable series |

### WCAG AA Contrast Verification
- **Light (`bg: #F8FAFC` / `surface: #FFFFFF`):**
  - `fg` (`#0F172A`) on `bg`: **17.1:1** (AAA) | on `surface`: **17.9:1** (AAA)
  - `muted` (`#475569`) on `bg`: **7.2:1** (AAA) | on `surface`: **7.6:1** (AAA)
  - `subtle` (`#64748B`) on `bg`: **4.56:1** (AA) | on `surface`: **4.76:1** (AA)
  - `accent` (`#2563EB`) on `surface`: **5.17:1** (AA) | `accent-fg` (`#FFFFFF`) on `accent`: **5.17:1** (AA)
- **Dark (`bg: #0B0D11` / `surface: #12151B`):**
  - `fg` (`#F1F5F9`) on `bg`: **17.5:1** (AAA) | on `surface`: **16.2:1** (AAA)
  - `muted` (`#94A3B8`) on `bg`: **7.1:1** (AAA) | on `surface`: **6.6:1** (AAA)
  - `accent` (`#60A5FA`) on `surface`: **7.4:1** (AAA) | `accent-fg` (`#0B0D11`) on `accent`: **7.4:1** (AAA)
- **Color-blind & Map Safety:** Status indicators pair hue with distinct icons (`CheckCircle2`, `AlertTriangle`, `XCircle`, `HelpCircle`) and luminance separation (`success` emerald vs `warning` high-luminance amber vs `error` crimson).

---

## 3. Target Primitive Set (`src/components/ui/`)

All primitives live in `src/components/ui/` (replacing `src/formwork/ui.tsx`, `src/formwork/styles.ts`, and style helpers in `src/ui.ts`). Every interactive control enforces `pointer-coarse:min-h-11` (44px touch target on touch devices) and `:focus-visible` ring via `outline-(--color-accent)`.

| Primitive | Props / API | Variants & Sizes | Token Usage |
|---|---|---|---|
| **`Button`** | `variant?: 'primary' \| 'secondary' \| 'outline' \| 'ghost' \| 'danger'`<br>`size?: 'xs' \| 'sm' \| 'md'`<br>`loading?: boolean`, `as?: 'button' \| 'a'` (or `href?: string`), `...HTMLAttrs` | `primary` (`bg-(--color-accent) text-(--color-accent-fg)`), `secondary` (`bg-(--color-fg) text-(--color-bg)`), `outline` (`border-(--color-border-strong) bg-(--color-surface)`), `ghost` (`bg-transparent hover:bg-(--color-surface-2)`), `danger` (`border-(--color-error)/40 text-(--color-error) bg-(--color-error-surface)`).<br>Sizes: `xs` (`h-6 px-2 text-caption`), `sm` (`h-7 px-2.5 text-caption`), `md` (`h-8 px-3 text-body`). | `--color-accent`, `--color-fg`, `--color-bg`, `--color-surface`, `--color-border-strong`, `--color-error`, `--radius-ctl` |
| **`IconButton`** | `label: string` (**required** for `aria-label` + `title`), `icon: ReactNode`, `variant?: 'outline' \| 'ghost' \| 'floating'`, `size?: 'sm' \| 'md' \| 'lg'`, `active?: boolean` | `floating` replaces `mapBtn` (`bg-(--color-surface)/95 shadow-md border-(--color-border)`).<br>Sizes: `sm` (`size-7`), `md` (`size-8`), `lg` (`size-10` for map). | `--color-surface`, `--color-fg`, `--color-border`, `--radius-ctl` |
| **`Segmented`** | `value: T`, `options: readonly { value: T; label: ReactNode; tone?: Tone }[]`, `onChange: (v: T) => void`, `label: string`, `size?: 'sm' \| 'md'` | Absorbs both `formwork/ui.tsx` `Segmented` and `src/ui.ts` `seg`/`segBtn` (optional per-option `tone` for UP/DOWN `StatusSwitch`). Retains `role="radiogroup"` + ArrowLeft/Right wrapping. | `--color-surface-2` (track), `--color-surface` (active pill), `--color-border`, `--color-fg`, `--color-muted` |
| **`Badge` / `StatusBadge`** | `Badge`: `tone?: Tone`, `variant?: 'soft' \| 'outline' \| 'dot'`, `size?: 'sm' \| 'md'`, `children`<br>`StatusBadge`: `status: 'up' \| 'down' \| 'warning' \| 'unknown'`, `label?: string`, `compact?: boolean` | `Badge` unifies `BadgeDot` + `Monitoring.tsx` `SEV_CLS`/`HEALTH_CLS`. `StatusBadge` maps `status` -> `Tone` + mandatory status icon (color-blind safe). | `--color-{tone}`, `--color-{tone}-surface`, `--radius-chip` |
| **`Card` / `Panel`** | `Card`: `title?: ReactNode`, `subtitle?: ReactNode`, `meta?: ReactNode`, `footer?: ReactNode`, `padding?: 'sm' \| 'md'`, `children`<br>`Panel`: `side?: 'left' \| 'right'`, `children` (sidebar container replacing `src/ui.ts:38` `panel`) | `Card` unifies `formwork/ui.tsx:10` and `Monitoring.tsx:37` (`rounded-card border border-(--color-border) bg-(--color-surface)`). `Panel` standardizes `DevicePanel`/`EditorPanel` sidebar shell. | `--color-surface`, `--color-border`, `--color-fg`, `--color-muted`, `--radius-card` |
| **`Table`** | `columns: Column<T>[]` (`key`, `header`, `align?: 'left' \| 'right'`, `width?`, `render: (row: T) => ReactNode`), `rows: readonly T[]`, `rowKey: (row: T) => string \| number`, `rowClassName?`, `empty?: ReactNode`, `minWidth?: string`, `mobileCard?: (row: T) => ReactNode` | Standardizes sticky/hairline header (`text-caption text-(--color-muted)`), `tabular-nums` right-aligned numeric cells, `overflow-x-auto` wrapper, and optional `max-sm` mobile list fallback (`Devices.tsx:89`). | `--color-border`, `--color-surface-2`, `--color-fg`, `--color-muted` |
| **`Input` / `Select`** | `Input`: `label?: string`, `error?: string`, `leadingIcon?: ReactNode`, `size?: 'sm' \| 'md'`, `...InputHTMLAttrs`<br>`Select`: `label?: string`, `error?: string`, `size?: 'sm' \| 'md'`, `children` | Replaces `src/ui.ts` `input`/`inputSm`/`select`, `Alarms.tsx:89` `field`, and `Devices.tsx:64` search box. Includes built-in `Field` label + `aria-invalid` + `aria-describedby` error wiring. | `--color-surface`, `--color-border-strong`, `--color-fg`, `--color-subtle`, `--color-accent`, `--color-error`, `--radius-ctl` |
| **`Tabs`** | `value: T`, `onChange: (v: T) => void`, `items: readonly { id: T; label: string; icon?: ReactNode; badge?: ReactNode }[]`, `label: string`, `variant?: 'rail' \| 'underline'` | Replaces ad-hoc `role="tablist"` in `DevicePanel.tsx:344` and `EditorPanel.tsx:47`. Adds full WAI-ARIA `tablist`/`tab` + ArrowLeft/Right + Home/End keyboard navigation. | `--color-surface-2`, `--color-surface`, `--color-accent`, `--color-fg`, `--color-muted` |
| **`Dialog`** | `Dialog`: `open: boolean`, `onClose: () => void`, `title: string`, `variant?: 'modal' \| 'drawer-left'`, `size?: 'sm' \| 'md' \| 'lg'`, `children`<br>`confirmDialog` / `ConfirmHost` | Native `<dialog>` (`showModal()`, Esc, backdrop click, focus return). Unifies `ConfirmDialog.tsx:21`, `Toolbar.tsx:156` help modal, and `Shell.tsx:103` mobile drawer. `ConfirmHost` mounted once in `App.tsx`. | `--color-surface`, `--color-border`, `--color-fg`, `backdrop:bg-black/40` |
| **`Toast`** | `toast.success/error/info/warning(msg)`, `<Toaster />` | Mounted globally in `src/App.tsx` (fixing `Monitoring.tsx:7` silent failure). Uses `--color-{tone}-surface`, `--color-{tone}`, and `IconButton` for dismiss. | `--color-surface`, `--color-{tone}-surface`, `--color-{tone}`, `--shadow-lg` |
| **`EmptyState`** | `title: string`, `description?: string`, `icon?: ReactNode`, `action?: ReactNode`, `variant?: 'card' \| 'inline'`, `align?: 'start' \| 'center'` | Unifies `components/ui/EmptyState.tsx` and `formwork/ui.tsx:118`. Default `align="start"` for dashboard cards, `align="center"` for narrow sidebar/drawer (`DevicePanel.tsx:422`). | `--color-surface-2`, `--color-border`, `--color-fg`, `--color-muted`, `--radius-card` |
| **`Skeleton`** | `Skeleton` (`className`), `SkeletonGroup` (`variant: 'panel' \| 'monitoring' \| 'detail' \| 'history'`) | Replaces hardcoded `bg-slate-200/80` (`Skeleton.tsx:4`) with `bg-(--color-surface-2)` so dark mode skeletons are low-contrast rather than bright gray. | `--color-surface-2`, `--radius-ctl`, `--radius-card` |

---

## 4. Migration Map (`old -> new`) & Safe Phased Order

### 4.1 Old -> New Mapping
| Old Pattern / File | New Primitive / Token | Affected Files | Phase |
|---|---|---|---|
| `--fw-*`, `--color-dash-*`, `--status-*`, `.dark` `slate-*`/`primary-*` hacks (`index.css`, `tokens.css`) | Unified semantic `--color-*` tokens in `src/tokens.css` | `index.css`, `tokens.css`, `Monitoring.tsx`, `components/ui/*` | **P0** |
| `<Toaster />` & `<ConfirmHost />` in `DigitalTwin.tsx:439` | Mount once in `src/App.tsx` | `App.tsx`, `DigitalTwin.tsx`, `Alarms.tsx:158` (replace `window.confirm`) | **P0** |
| `solidBtn`, `outlineBtn`, `smallBtn`, `iconBtn` (`formwork/styles.ts`) + `btnOutline` (`Monitoring.tsx:40`) | `<Button>`, `<IconButton>` | 10 files (`Overview`, `Alarms`, `Devices`, `DeviceDetail`, `Laporan`, `MapPanel`, `DigitalTwin`, `Shell`, `ReplayBar`, `Monitoring`) | **P1** |
| `btn()` (`src/ui.ts:14-24`) | `<Button>` | 19 files (`components/editor/*`, `DeviceDetail.tsx`, `DevicePanel.tsx`, `PlanPanel.tsx`, `HistoryPanel.tsx`, `Topology.tsx`, `Insights.tsx`, `inspectors.tsx`, `ui/*`) | **P1** |
| `mapBtn` (`src/ui.ts:27`) | `<IconButton variant="floating" size="lg">` | 2 files (`MapView.tsx`, `ui.ts`) | **P1** |
| `seg` / `segBtn` (`src/ui.ts:76-78`) + `formwork/ui.tsx:81` `Segmented` | Unified `<Segmented>` | 10 files (`StatusSwitch`, `Topology`, `BuildingSection`, `SelectionInspector`, `Devices`, `Alarms`, `Overview`, `Laporan`, `MapPanel`, `ReplayBar`) | **P1** |
| `components/ui/EmptyState.tsx` + `formwork/ui.tsx:118` `EmptyState` | Unified `<EmptyState>` | 6 files (`App.tsx`, `Alarms.tsx`, `DeviceDetail.tsx`, `Laporan.tsx`, `DevicePanel.tsx`, `ui/EmptyState.tsx`) | **P1** |
| `StatusBadge` + `BadgeDot` + `Monitoring.tsx` `SEV_CLS`/`HEALTH_CLS` | `<Badge>` & `<StatusBadge>` | 8 files (`StatusBadge.tsx`, `formwork/ui.tsx`, `Monitoring.tsx`, `Alarms.tsx`, `Anomalies.tsx`, `Access.tsx`, `DeviceDetail.tsx`, `Shell.tsx`) | **P1** |
| Ad-hoc `role="tablist"` (`DevicePanel.tsx:344`, `EditorPanel.tsx:47`) | `<Tabs>` | 2 files | **P1** |
| Inline `<table` markup | `<Table>` | 9 pages/components (`Access`, `Alarms`, `Anomalies`, `DeviceDetail`, `Devices`, `Laporan`, `Monitoring`, `Overview`, `Toolbar`) | **P2** |
| `input`, `inputSm`, `select` (`src/ui.ts`) + `Alarms.tsx:89` + `Devices.tsx:64` | `<Input>`, `<Select>` | 22 files | **P2** |
| `ConfirmDialog.tsx` + `Toolbar.tsx:156` + `Shell.tsx:103` | `<Dialog>` + `<ConfirmHost>` | 3 files (+ callers unchanged via `confirmDialog()`) | **P2** |
| `components/DeviceDetail.tsx` vs `pages/DeviceDetail.tsx` | Keep both views (drawer vs full page), share `StatusBadge`, `Button`, `Badge`, `InfoRow`, and add copy/QR actions to page | 2 files | **P2** |
| `Skeleton.tsx` (`bg-slate-200/80`) | `Skeleton` on `--color-surface-2` | 4 files (`Skeleton.tsx`, `App.tsx`, `DigitalTwin.tsx`, `Monitoring.tsx`) | **P0/P1** |

### 4.2 Safe Migration Order
1. **P0 — Token & Global Host Foundation (zero visual breakage):** Define unified `--color-*` tokens in `src/tokens.css` while temporarily aliasing `--fw-*`, `--color-dash-*`, and `--status-*` to the new tokens so existing classes keep rendering. Fix `Skeleton.tsx` dark mode bg and mount `<Toaster />` + `<ConfirmHost />` in `App.tsx`.
2. **P1 — Leaf Primitives & Page Migrations:** Introduce `Button`, `IconButton`, `Badge`/`StatusBadge`, `Segmented`, `EmptyState`, `Tabs`, `Card`/`Panel` in `src/components/ui/`. Migrate `Monitoring.tsx` off `--color-dash-*`, then migrate `pages/*`, then `components/DevicePanel.tsx` + `components/DeviceDetail.tsx` + `components/editor/*`.
3. **P2 — Structural Primitives & Legacy Cleanup:** Migrate `Table`, `Input`/`Select`, `Dialog`. Remove `src/formwork/styles.ts`, `src/formwork/ui.tsx` (after moving `StatStrip`, `Meter`, `Sparkline`, `InfoRow` to `src/components/ui/`), and style helpers from `src/ui.ts` (keep pure utils `cx`, `textOn`, `handle`). Delete legacy `.dark .text-white` / `slate-*` inversion in `src/index.css`.

---

## 5. Top 10 Actions in Order

1. **P0:** Create unified semantic tokens in `src/tokens.css` (light + dark, WCAG AA verified) and alias `--fw-*`, `--color-dash-*`, `--status-*` during transition (`src/index.css`, `src/formwork/tokens.css`).
2. **P0:** Move `<Toaster />` and `<ConfirmHost />` from `src/pages/DigitalTwin.tsx:439` to `src/App.tsx` and replace `window.confirm` in `src/pages/Alarms.tsx:158` with `confirmDialog()`.
3. **P0:** Update `src/components/ui/Skeleton.tsx:4` from `bg-slate-200/80` to `bg-(--color-surface-2)` so dark mode loading states do not flash bright gray.
4. **P1:** Build `Button` and `IconButton` in `src/components/ui/Button.tsx` (with `pointer-coarse:min-h-11` and `loading` state) and migrate the 10 `formwork/styles.ts` files first, then the 19 `src/ui.ts` `btn()` files and 2 `mapBtn` usages.
5. **P1:** Unify `Badge` and `StatusBadge` (`src/components/ui/StatusBadge.tsx`), absorbing `BadgeDot` (`src/formwork/ui.tsx:31`) and `Monitoring.tsx:22-28` inline badge classes.
6. **P1:** Unify `EmptyState` (`src/components/ui/EmptyState.tsx`) with `align="start" | "center"` and `action?: ReactNode`, retiring `src/formwork/ui.tsx:118`.
7. **P1:** Consolidate `Segmented` (`src/formwork/ui.tsx:81` + `src/ui.ts:76-78` `segBtn`) and create `Tabs` with ArrowLeft/Right keyboard nav for `DevicePanel.tsx:344` and `EditorPanel.tsx:47`.
8. **P1:** Migrate `src/pages/Monitoring.tsx` off all `dash-*` tokens and local `card`/`btnOutline`/`Spark`/`Stat` duplicates onto `Card`, `StatStrip`, `Button`, and `Badge`.
9. **P2:** Introduce `Table`, `Input`/`Select`, and `Dialog` primitives in `src/components/ui/`, migrating the 9 `<table` pages, 22 form-control files, and 3 `<dialog>` implementations.
10. **P2:** Harmonize `src/components/DeviceDetail.tsx` (drawer) and `src/pages/DeviceDetail.tsx` (full page) on the shared primitives, then delete `src/formwork/styles.ts` and the `.dark` `slate-*`/`primary-*` CSS inversion block in `src/index.css:95-224`.

## 6. Open Questions for the Owner

1. **Accent Hue:** Do you prefer keeping the current indigo-blue accent (`#4766ca` / `#2563EB`) or shifting to another brand hue (e.g. slate-cobalt or teal) for the campus NetTwin identity?
2. **`DeviceDetail` Drawer vs Full Page:** Should `src/components/DeviceDetail.tsx` (map sidebar) and `src/pages/DeviceDetail.tsx` (`/perangkat/:id`) remain two distinct layouts sharing primitives, or should the sidebar drawer link/embed a compact mode of the same component?
3. **Editor Sidebar Palette:** The map editor (`src/components/editor/*`, `src/ui.ts`) still uses `slate-*` and `primary-*` extensively. Should it adopt the exact same dark/light surface tokens as the dashboard in this overhaul, or stay light-neutral on top of the map?

# UI/UX Overhaul Plan — Interaction States, Motion & Microcopy
**Planner:** `agy-nadhif-hydrogen` | **Repo:** `/opt/campus-netmap-formwork` (`feat/formwork-dashboard`) | **Lenses:** Interaction States, Motion, Microcopy

---

## 1. Audit Findings (by Priority)

### P0 — Broken / Inconsistent States & Accessibility Failures
1. **Native `window.confirm()` in Alarms** — [Alarms.tsx:158](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L158) calls `confirm(\`Hapus window "${w.title}"?\`)` instead of `confirmDialog(...)` from [ConfirmDialog.tsx:10](file:///opt/campus-netmap-formwork/src/components/ui/ConfirmDialog.tsx#L10). Blocks main thread, breaks dark mode, cannot be styled or tested reliably.
2. **Missing `:focus-visible` on interactive controls (Hallmark Floor #6 violation)**:
   - [AreaChart.tsx:79](file:///opt/campus-netmap-formwork/src/formwork/AreaChart.tsx#L79): `<g tabIndex={0} role="button">` has `outline-none` with no replacement focus ring.
   - [MapPanel.tsx:46](file:///opt/campus-netmap-formwork/src/pages/MapPanel.tsx#L46): `<select>` uses `outline-none` inside a `<label>` ([MapPanel.tsx:48](file:///opt/campus-netmap-formwork/src/pages/MapPanel.tsx#L48)) that lacks `focus-within:` styling (unlike [Devices.tsx:64](file:///opt/campus-netmap-formwork/src/pages/Devices.tsx#L64)).
   - [Monitoring.tsx:282](file:///opt/campus-netmap-formwork/src/pages/Monitoring.tsx#L282): `<select>` relies on browser default outline, while adjacent search wrapper ([Monitoring.tsx:285](file:///opt/campus-netmap-formwork/src/pages/Monitoring.tsx#L285)) uses `focus-within:ring-2`.
   - [PortGrid.tsx:37](file:///opt/campus-netmap-formwork/src/components/PortGrid.tsx#L37): uses `outline-2 outline-primary-600` for **selection** (`sel === n`), colliding with `:focus-visible` ([index.css:84](file:///opt/campus-netmap-formwork/src/index.css#L84)).
3. **Duplicate `EmptyState` components with conflicting APIs & visuals**:
   - [EmptyState.tsx:5-34](file:///opt/campus-netmap-formwork/src/components/ui/EmptyState.tsx#L5-L34): centered, dashed `border-slate-200`, `bg-slate-50/60`, props `actionLabel` + `onAction`, no `role="status"`.
   - [ui.tsx:118-127](file:///opt/campus-netmap-formwork/src/formwork/ui.tsx#L118-L127): left-aligned, solid `border-(--color-border)`, `bg-(--color-surface)`, `role="status"`, prop `action: ReactNode`.
4. **Misused `EmptyState` for Error and Loading states**:
   - [Laporan.tsx:64-65](file:///opt/campus-netmap-formwork/src/pages/Laporan.tsx#L64-L65): renders `<EmptyState>` for both `err` (`"Gagal memuat laporan"`) and `!rep` (`"Memuat laporan"`). Should use `<ErrorState>` (with `role="alert"` + retry button) and `<Skeleton>`.
   - [Alarms.tsx:186](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L186): renders `<EmptyState>` for `!ok` (`"Memuat alarm"`). Should render `<Skeleton>` when `!ok`.
5. **Ad-hoc inline error banners instead of `<ErrorState>`**:
   - [Overview.tsx:276](file:///opt/campus-netmap-formwork/src/pages/Overview.tsx#L276), [DeviceDetail.tsx:147](file:///opt/campus-netmap-formwork/src/pages/DeviceDetail.tsx#L147), [Access.tsx:51](file:///opt/campus-netmap-formwork/src/pages/Access.tsx#L51), [Alarms.tsx:40,129,142](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L40) each hand-roll error markup instead of using a unified `ErrorState` (inline/banner variant).

### P1 — Fragmented Motion, Slop Styling & Incomplete State Tokens
6. **Two disconnected CSS token & button systems**:
   - Legacy Tailwind (`slate-*`, `primary-*`, `duration-150`, `rounded-lg`/`rounded-2xl`) in [ui.ts:15-39](file:///opt/campus-netmap-formwork/src/ui.ts#L15-L39), [ConfirmDialog.tsx:25](file:///opt/campus-netmap-formwork/src/components/ui/ConfirmDialog.tsx#L25), [Toast.tsx:62-63](file:///opt/campus-netmap-formwork/src/components/ui/Toast.tsx#L62-L63), [Skeleton.tsx:4](file:///opt/campus-netmap-formwork/src/components/ui/Skeleton.tsx#L4), [Toolbar.tsx:12-13](file:///opt/campus-netmap-formwork/src/components/Toolbar.tsx#L12-L13), [EditorPanel.tsx:23-65](file:///opt/campus-netmap-formwork/src/components/EditorPanel.tsx#L23-L65).
   - Formwork (`--color-*`, `--motion-dur-fast`, `rounded-ctl`/`rounded-card`) in [styles.ts:5-10](file:///opt/campus-netmap-formwork/src/formwork/styles.ts#L5-L10), [ui.tsx:99-112](file:///opt/campus-netmap-formwork/src/formwork/ui.tsx#L99-L112), [Shell.tsx:45](file:///opt/campus-netmap-formwork/src/shell/Shell.tsx#L45).
7. **Unused/incomplete `motionTokens.ts` & hardcoded durations**:
   - [motionTokens.ts:1-19](file:///opt/campus-netmap-formwork/src/formwork/motionTokens.ts#L1-L19) defines `durations`, `easings`, and `springs`, but `springs` is unused (no Framer Motion) and `durations.instant` (`50ms`) / `durations.slow` (`320ms`) / `easings.inOut` are missing from [tokens.css:75-77](file:///opt/campus-netmap-formwork/src/formwork/tokens.css#L75-L77).
   - [ui.ts:15,27](file:///opt/campus-netmap-formwork/src/ui.ts#L15) hardcodes `duration-150`; many components omit `duration-*` altogether ([Shell.tsx:84](file:///opt/campus-netmap-formwork/src/shell/Shell.tsx#L84), [Toolbar.tsx:12](file:///opt/campus-netmap-formwork/src/components/Toolbar.tsx#L12), [Monitoring.tsx:40,245](file:///opt/campus-netmap-formwork/src/pages/Monitoring.tsx#L40)), falling back to Tailwind's default `150ms cubic-bezier(0.4, 0, 0.2, 1)`.
8. **`backdrop-blur` & `rounded-2xl` slop in UI primitives**:
   - [ConfirmDialog.tsx:25](file:///opt/campus-netmap-formwork/src/components/ui/ConfirmDialog.tsx#L25): uses `rounded-2xl bg-white ring-1 ring-slate-200`, no enter transition, no `prefers-reduced-motion` guard.
   - [Toast.tsx:62-63](file:///opt/campus-netmap-formwork/src/components/ui/Toast.tsx#L62-L63): uses `backdrop-blur` + `bg-white/95` for `info`, no enter/exit animation, no `warning` tone, `error` toast shares `role="status"` / `aria-live="polite"` instead of `role="alert"` / `aria-live="assertive"`.
9. **Ad-hoc Skeletons & `animate-pulse` in Dark Mode**:
   - [Skeleton.tsx:4](file:///opt/campus-netmap-formwork/src/components/ui/Skeleton.tsx#L4) uses `bg-slate-200/80` while [Overview.tsx:45,116,243](file:///opt/campus-netmap-formwork/src/pages/Overview.tsx#L45), [DeviceDetail.tsx:147](file:///opt/campus-netmap-formwork/src/pages/DeviceDetail.tsx#L147), and [Anomalies.tsx:34](file:///opt/campus-netmap-formwork/src/pages/Anomalies.tsx#L34) write raw `animate-pulse bg-(--color-surface)` divs (invisible when parent card is `bg-(--color-bg)` vs `bg-(--color-surface)`).
10. **Inconsistent `hover` / `active` / `disabled` feedback**:
    - [styles.ts:9](file:///opt/campus-netmap-formwork/src/formwork/styles.ts#L9) (`iconBtn`) lacks `active:scale-[0.98]` and `disabled:*` styles that `BTN` ([styles.ts:5](file:///opt/campus-netmap-formwork/src/formwork/styles.ts#L5)) has.
    - [Shell.tsx:45](file:///opt/campus-netmap-formwork/src/shell/Shell.tsx#L45) (sidebar nav links) has no `active:` state.
    - [DevicePanel.tsx:582](file:///opt/campus-netmap-formwork/src/components/DevicePanel.tsx#L582) transitions `box-shadow` and `background-color`, whereas [Topology.tsx:71](file:///opt/campus-netmap-formwork/src/components/Topology.tsx#L71) transitions `opacity,box-shadow` at `duration-150`.
    - [EditorPanel.tsx:29](file:///opt/campus-netmap-formwork/src/components/EditorPanel.tsx#L29) has a decorative glowing status dot (`shadow-[0_0_0_3px_rgb(16_185_129/0.2)]`) — violates Hallmark Floor #10 / ban list.

### P2 — Minor Polish & Microcopy Inconsistencies
11. **Reduced-motion gaps**: [index.css:87-89](file:///opt/campus-netmap-formwork/src/index.css#L87-L89) clamps `transition-duration` and `animation-duration` to `0.01ms !important`, which freezes `animate-spin` ([ConnectionStatus.tsx:24](file:///opt/campus-netmap-formwork/src/components/ui/ConnectionStatus.tsx#L24)) and `animate-pulse` ([Skeleton.tsx:4](file:///opt/campus-netmap-formwork/src/components/ui/Skeleton.tsx#L4)) awkwardly, and omits `scroll-behavior: auto !important`.
12. **Mixed English/Indonesian & robotic/colloquial microcopy** across pages, editor panels, and status indicators (see Section 5 for full `file:line` table).

---

## 2. Unified State & Motion Spec

### 2.1 CSS & TS Motion Tokens
Align [tokens.css:75-77](file:///opt/campus-netmap-formwork/src/formwork/tokens.css#L75-L77) and [motionTokens.ts:2-12](file:///opt/campus-netmap-formwork/src/formwork/motionTokens.ts#L2-L12) (drop unused `springs` in `motionTokens.ts` since `motion` is not installed):

| Token | Value | Use Case |
|---|---|---|
| `--motion-dur-instant` | `60ms` | Press feedback (`active:scale`), tooltip show |
| `--motion-dur-fast` | `120ms` | Hover bg/border/color, segmented switch, chevron rotate, focus ring |
| `--motion-dur-base` | `200ms` | Toast enter/exit, confirm dialog enter, meter `scaleX`, view transitions |
| `--motion-dur-slow` | `280ms` | Mobile drawer slide, panel collapse |
| `--motion-ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Entrances, state changes, drawer/dialog |
| `--motion-ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | Symmetric toggles, meter fills |

**Rules (Hallmark Floor #2):**
- Never `transition-all`. Whitelist properties: `transition-[background-color,border-color,color,opacity,transform]`.
- Animate **only** `transform`, `opacity`, and color properties (`background-color`, `border-color`, `color`, `fill`, `stroke`). Never animate `width`, `height`, `top`, `left`.
- Interactive controls (`BTN`, `iconBtn`, `mapBtn`, `Nav` links): `duration-(--motion-dur-fast) ease-(--motion-ease-out)`.

### 2.2 Reduced Motion (`prefers-reduced-motion: reduce`)
Update [index.css:87-89](file:///opt/campus-netmap-formwork/src/index.css#L87-L89):
- Keep `transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; scroll-behavior: auto !important;`.
- Replace `animate-pulse` on skeletons with a static muted surface (`motion-reduce:animate-none`) so reduced-motion users see steady placeholder blocks without flicker.
- Keep `animate-spin` on `ConnectionStatus` spinner or swap to static `Loader2` / `RefreshCw` with `motion-reduce:animate-none`.
- Keep `prefers-reduced-motion: reduce` view-transition rule in [tokens.css:123-129](file:///opt/campus-netmap-formwork/src/formwork/tokens.css#L123-L129) (`animation: none`).

### 2.3 Unified Interactive State Matrix
Apply across both [styles.ts](file:///opt/campus-netmap-formwork/src/formwork/styles.ts) and [ui.ts](file:///opt/campus-netmap-formwork/src/ui.ts) (until `ui.ts` is migrated to Formwork tokens):

| State | Visual & Behavior Rule |
|---|---|
| **Hover** | Gate with `enabled:hover:` on buttons so disabled buttons never shift on hover. Subtle surface shift (`bg-(--color-surface)` for outline/ghost, `opacity-90` for solid). |
| **Active / Press** | `enabled:active:scale-[0.98]` at `duration-(--motion-dur-instant)` on buttons, `iconBtn`, `mapBtn`, and `Segmented` items. |
| **Disabled** | `disabled:pointer-events-none disabled:opacity-45` (remove `disabled:cursor-default` inconsistency; `pointer-events-none` guarantees no hover/active flicker). |
| **Selected** | Use `border-(--color-accent)` + `bg-(--color-surface-accent)` or `ring-1 ring-inset ring-(--color-accent)` — **never** `outline-2` (reserve `outline` strictly for keyboard focus, fixing [PortGrid.tsx:37](file:///opt/campus-netmap-formwork/src/components/PortGrid.tsx#L37)). |
| **Loading (Button)** | Keep button width stable; swap icon to `<Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />`, set `disabled` and `aria-busy="true"`. |

---

## 3. Unified Focus Ring Style

- **Global rule** in [index.css:84](file:///opt/campus-netmap-formwork/src/index.css#L84):
  ```css
  :focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  ```
  (Use `--color-accent` instead of `--color-primary-500` so light `#4766ca` and dark `#82a0f6` both stay >= 3:1 contrast against `--color-bg` and `--color-surface`.)
- **Input / Select containers** with inner borderless `<input>` or `<select>` ([Overview.tsx:190](file:///opt/campus-netmap-formwork/src/pages/Overview.tsx#L190), [Devices.tsx:64](file:///opt/campus-netmap-formwork/src/pages/Devices.tsx#L64), [MapPanel.tsx:48](file:///opt/campus-netmap-formwork/src/pages/MapPanel.tsx#L48), [Monitoring.tsx:285](file:///opt/campus-netmap-formwork/src/pages/Monitoring.tsx#L285)):
  - Standardize on `focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-(--color-accent)` on the outer `<label>` + `outline-none` on the inner `<input>`/`<select>`.
- **Direct `<input>` / `<select>`** ([ui.ts:30](file:///opt/campus-netmap-formwork/src/ui.ts#L30), [Alarms.tsx:89](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L89)):
  - Remove `focus:border-primary-500` + `outline-offset-1` override; rely on global `:focus-visible` (`2px solid var(--color-accent)`, `outline-offset: 2px`).
- **SVG Chart interactive points** ([AreaChart.tsx:79](file:///opt/campus-netmap-formwork/src/formwork/AreaChart.tsx#L79)):
  - Remove `outline-none`; add `focus-visible:outline-2 focus-visible:outline-(--color-accent)` or render an explicit SVG `<circle>` focus indicator when focused.

---

## 4. Toast, Confirm, Skeleton, Empty & Error Patterns

### 4.1 Toast (`src/components/ui/Toast.tsx`)
- **Tokens:** Replace `bg-white/95 text-slate-800 border-slate-200 backdrop-blur` ([Toast.tsx:62-63](file:///opt/campus-netmap-formwork/src/components/ui/Toast.tsx#L62-L63)) with Formwork tokens: `bg-(--color-bg) text-(--color-fg) border-(--color-border) rounded-note shadow-md` (no `backdrop-blur`).
- **Tones:** Add `'warning'` alongside `'success' | 'error' | 'info'`, using `--color-surface-*` + `--color-*` border/icon.
- **Accessibility:**
  - Container stays `aria-live="polite"`, but individual `error` toasts get `role="alert"` (`aria-live="assertive"`) while `info`/`success` get `role="status"`.
  - Close button (`X`) gets explicit `focus-visible` ring and `size-7` (`pointer-coarse:size-11`).
- **Motion:** Enter with CSS `@keyframes toast-in` (`opacity: 0; transform: translateY(6px)` -> `opacity: 1; transform: translateY(0)`) at `var(--motion-dur-base) var(--motion-ease-out)`. Pause auto-dismiss timer on `onMouseEnter` / `onFocus`.

### 4.2 Confirm Dialog (`src/components/ui/ConfirmDialog.tsx`)
- **Tokens:** Replace `rounded-2xl bg-white text-slate-800 ring-1 ring-slate-200` ([ConfirmDialog.tsx:25](file:///opt/campus-netmap-formwork/src/components/ui/ConfirmDialog.tsx#L25)) with `rounded-card border border-(--color-border) bg-(--color-bg) text-(--color-fg) shadow-lg backdrop:bg-black/45`.
- **Buttons:** Use Formwork `solidBtn` / `outlineBtn` (plus a `dangerBtn` in [styles.ts](file:///opt/campus-netmap-formwork/src/formwork/styles.ts) using `--color-error`) instead of legacy `btn()` from `ui.ts`.
- **Motion:** Animate `[open]` state with `opacity` + `scale(0.98 -> 1)` over `var(--motion-dur-base) var(--motion-ease-out)` via `@starting-style` (progressive enhancement, instant fallback).
- **Wiring:** Replace native `confirm(...)` in [Alarms.tsx:158](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L158) with `await confirmDialog({ title: ..., body: ..., danger: true, confirmText: 'Hapus' })`.

### 4.3 Skeleton (`src/components/ui/Skeleton.tsx`)
- **Tokens:** Change `bg-slate-200/80` ([Skeleton.tsx:4](file:///opt/campus-netmap-formwork/src/components/ui/Skeleton.tsx#L4)) to `bg-(--color-surface-2) rounded-ctl animate-pulse motion-reduce:animate-none` so it has contrast on both `--color-bg` and `--color-surface` in light and dark modes.
- **Consolidate:** Replace raw `animate-pulse` divs in [Overview.tsx:45,116,243](file:///opt/campus-netmap-formwork/src/pages/Overview.tsx#L45), [DeviceDetail.tsx:147](file:///opt/campus-netmap-formwork/src/pages/DeviceDetail.tsx#L147), and [Anomalies.tsx:34](file:///opt/campus-netmap-formwork/src/pages/Anomalies.tsx#L34) with `<Skeleton>` or dedicated presets (`KpiStripSkeleton`, `ChartSkeleton`).

### 4.4 EmptyState & ErrorState
- **Consolidate `EmptyState`:** Delete [src/components/ui/EmptyState.tsx](file:///opt/campus-netmap-formwork/src/components/ui/EmptyState.tsx) or re-export [src/formwork/ui.tsx:118](file:///opt/campus-netmap-formwork/src/formwork/ui.tsx#L118). Update [DevicePanel.tsx:422-430](file:///opt/campus-netmap-formwork/src/components/DevicePanel.tsx#L422-L430) to pass `action={<button ...>}` to the single Formwork `EmptyState`.
- **Upgrade `ErrorState` ([ErrorState.tsx:4-39](file:///opt/campus-netmap-formwork/src/components/ui/ErrorState.tsx#L4-L39)):** Use Formwork tokens (`rounded-card border-(--color-error)/40 bg-(--color-surface-error) text-(--color-fg)`, icon in `text-(--color-error)`), `outlineBtn` for retry, and support `variant?: 'inline' | 'card'`. Use it in [Laporan.tsx:64](file:///opt/campus-netmap-formwork/src/pages/Laporan.tsx#L64), [Overview.tsx:276](file:///opt/campus-netmap-formwork/src/pages/Overview.tsx#L276), [DeviceDetail.tsx:147](file:///opt/campus-netmap-formwork/src/pages/DeviceDetail.tsx#L147), and [Access.tsx:51](file:///opt/campus-netmap-formwork/src/pages/Access.tsx#L51).

---

## 5. Indonesian Microcopy Rewrites (`file:line` old -> new)

Principles: natural, consistent Bahasa Indonesia; replace untranslated/mixed jargon (`basi`, `ack`, `di-ack`, `di-undo`, `window`, `dummy`, `State`, `Alert`) with clear operational Indonesian; consistent sentence-case and punctuation.

| Location | Old | New |
|---|---|---|
| [ConnectionStatus.tsx:13](file:///opt/campus-netmap-formwork/src/components/ui/ConnectionStatus.tsx#L13) | `'Status live terputus'` | `'Pemantauan live terputus'` |
| [ConnectionStatus.tsx:14](file:///opt/campus-netmap-formwork/src/components/ui/ConnectionStatus.tsx#L14) | `'Status live basi'` | `'Data live belum diperbarui'` |
| [Kiosk.tsx:27](file:///opt/campus-netmap-formwork/src/pages/Kiosk.tsx#L27) | `DATA BASI` | `DATA TIDAK TERBARU` |
| [Shell.tsx:76](file:///opt/campus-netmap-formwork/src/shell/Shell.tsx#L76) | `'Network monitoring'` | `'Pemantauan jaringan'` |
| [Shell.tsx:168](file:///opt/campus-netmap-formwork/src/shell/Shell.tsx#L168) | `Data dummy` | `Data simulasi` |
| [MapPanel.tsx:82](file:///opt/campus-netmap-formwork/src/pages/MapPanel.tsx#L82) | `Metrik dummy untuk prototipe` | `Menggunakan data simulasi` |
| [Overview.tsx:40](file:///opt/campus-netmap-formwork/src/pages/Overview.tsx#L40) | `busy ? 'Menyiapkan' : 'Ekspor laporan'` | `busy ? 'Menyiapkan…' : 'Ekspor laporan'` |
| [Overview.tsx:276](file:///opt/campus-netmap-formwork/src/pages/Overview.tsx#L276) | `Metrik gagal dimuat (${err}). Mencoba lagi tiap 30 detik.` | `Gagal memuat metrik (${err}). Mencoba ulang otomatis setiap 30 detik.` |
| [Alarms.tsx:43](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L43) | `State` | `Status` |
| [Alarms.tsx:61](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L61) | `title="Dikirim ulang ke Telegram karena belum di-ack"` | `title="Dikirim ulang ke Telegram karena belum ditangani"` |
| [Alarms.tsx:75](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L75) | `Ack` | `Tangani` |
| [Alarms.tsx:141](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L141) | `Selama window aktif, alarm perangkat yang tercakup diredam dan notifikasi Telegram tidak dikirim` | `Selama jadwal pemeliharaan aktif, alarm perangkat terkait diredam dan notifikasi Telegram dihentikan.` |
| [Alarms.tsx:158](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L158) | `confirm(\`Hapus window "${w.title}"?\`)` | `confirmDialog({ title: \`Hapus jadwal "${w.title}"?\`, body: 'Alarm perangkat terkait akan kembali aktif.', danger: true, confirmText: 'Hapus' })` |
| [Alarms.tsx:164](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L164) | `title="Tidak ada maintenance" description="Window aktif dan terjadwal muncul di sini."` | `title="Tidak ada jadwal pemeliharaan" description="Jadwal pemeliharaan aktif maupun mendatang akan tampil di sini."` |
| [Alarms.tsx:166](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L166) | `title="Buat window"` | `title="Buat jadwal pemeliharaan"` |
| [Alarms.tsx:182](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L182) | `label: 'Maintenance'` | `label: 'Pemeliharaan'` |
| [Alarms.tsx:184](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L184) | `Dibuka otomatis saat perangkat DOWN, ditutup otomatis saat UP lagi` | `Terbuka otomatis saat perangkat DOWN dan tertutup saat kembali UP.` |
| [Access.tsx:15](file:///opt/campus-netmap-formwork/src/pages/Access.tsx#L15) | `'ubah peta, simpan versi, ack alarm, atur maintenance'` | `'ubah peta, simpan versi, tangani alarm, atur pemeliharaan'` |
| [Access.tsx:23-24](file:///opt/campus-netmap-formwork/src/pages/Access.tsx#L23-L24) | `'meng-ack alarm'` / `'menjadwalkan maintenance'` / `'menghapus maintenance'` | `'menangani alarm'` / `'menjadwalkan pemeliharaan'` / `'menghapus pemeliharaan'` |
| [DataPanel.tsx:52](file:///opt/campus-netmap-formwork/src/components/editor/DataPanel.tsx#L52) | `'Seluruh data peta diganti dengan isi file. Bisa di-undo.'` | `'Seluruh data peta akan diganti dengan isi berkas. Perubahan masih dapat dibatalkan (Undo).'` |
| [EditorPanel.tsx:41](file:///opt/campus-netmap-formwork/src/components/EditorPanel.tsx#L41) | `'Urungkan semua perubahanmu?'` / `'Semua perubahan yang kamu buat sejak membuka peta ini diurungkan. Perubahan orang lain tidak ikut.'` | `'Batalkan semua perubahan Anda?'` / `'Semua perubahan Anda sejak membuka peta ini akan dibatalkan. Perubahan pengguna lain tetap aman.'` |
| [HistoryPanel.tsx:22,37,53](file:///opt/campus-netmap-formwork/src/components/HistoryPanel.tsx#L22) | `'Gagal memuat versi'` / `'Gagal menyimpan versi'` / `'Gagal mengembalikan versi'` | `'Gagal memuat riwayat versi.'` / `'Gagal menyimpan versi.'` / `'Gagal memulihkan versi.'` |
| [Laporan.tsx:64](file:///opt/campus-netmap-formwork/src/pages/Laporan.tsx#L64) | `Server tidak menjawab /api/sla. Coba muat ulang halaman.` | `Server tidak merespons (/api/sla). Coba muat ulang.` |
| [Monitoring.tsx:233](file:///opt/campus-netmap-formwork/src/pages/Monitoring.tsx#L233) | `label="Alert LibreNMS"` | `label="Peringatan LibreNMS"` |

---

## 6. Top 10 Actions (in Execution Order)

1. **Expand motion & focus tokens** in [tokens.css](file:///opt/campus-netmap-formwork/src/formwork/tokens.css), [motionTokens.ts](file:///opt/campus-netmap-formwork/src/formwork/motionTokens.ts), and [index.css](file:///opt/campus-netmap-formwork/src/index.css) (`--motion-dur-instant/slow`, `--motion-ease-in-out`, global `:focus-visible` using `--color-accent`, reduced-motion `scroll-behavior` + `motion-reduce:animate-none`).
2. **Fix focus-visible gaps** in [AreaChart.tsx:79](file:///opt/campus-netmap-formwork/src/formwork/AreaChart.tsx#L79), [MapPanel.tsx:48](file:///opt/campus-netmap-formwork/src/pages/MapPanel.tsx#L48), [Monitoring.tsx:282](file:///opt/campus-netmap-formwork/src/pages/Monitoring.tsx#L282), and decouple selection from focus in [PortGrid.tsx:37](file:///opt/campus-netmap-formwork/src/components/PortGrid.tsx#L37).
3. **Unify button/control states** in [styles.ts](file:///opt/campus-netmap-formwork/src/formwork/styles.ts) (`iconBtn` active/disabled, add `dangerBtn`, `enabled:hover:`, `disabled:pointer-events-none`) and align [ui.ts](file:///opt/campus-netmap-formwork/src/ui.ts) durations to `var(--motion-dur-fast)`.
4. **Replace native `confirm()`** in [Alarms.tsx:158](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L158) with `confirmDialog(...)`.
5. **Restyle `ConfirmDialog.tsx`** to Formwork tokens (`rounded-card`, `--color-bg`/`--color-border`, `solidBtn`/`outlineBtn`/`dangerBtn`, `@starting-style` enter motion).
6. **Upgrade `Toast.tsx`** to Formwork tokens (no `backdrop-blur`), add `warning` tone, `role="alert"` for error toasts, hover/focus timer pause, and `toast-in` keyframe motion.
7. **Consolidate `EmptyState`** to [formwork/ui.tsx:118](file:///opt/campus-netmap-formwork/src/formwork/ui.tsx#L118) (remove duplicate [components/ui/EmptyState.tsx](file:///opt/campus-netmap-formwork/src/components/ui/EmptyState.tsx), update [DevicePanel.tsx:422](file:///opt/campus-netmap-formwork/src/components/DevicePanel.tsx#L422)).
8. **Upgrade `Skeleton.tsx`** to `--color-surface-2` + `motion-reduce:animate-none` and replace inline `animate-pulse` divs in `Overview.tsx`, `DeviceDetail.tsx`, and `Anomalies.tsx`.
9. **Upgrade `ErrorState.tsx`** to Formwork tokens and replace `EmptyState` error/loading misuse in [Laporan.tsx:64-65](file:///opt/campus-netmap-formwork/src/pages/Laporan.tsx#L64-L65) and [Alarms.tsx:186](file:///opt/campus-netmap-formwork/src/pages/Alarms.tsx#L186), plus inline error `<p>` tags in `Overview.tsx`, `DeviceDetail.tsx`, `Access.tsx`.
10. **Apply Indonesian microcopy rewrites** from Section 5 across `ConnectionStatus.tsx`, `Kiosk.tsx`, `Shell.tsx`, `Alarms.tsx`, `Access.tsx`, `EditorPanel.tsx`, `DataPanel.tsx`, `HistoryPanel.tsx`, `Laporan.tsx`, `Monitoring.tsx`.

---

## 7. Open Questions for the Owner

1. **Terminology preference:** Should `"Maintenance"` and `"Ack"` be fully translated to `"Pemeliharaan"` and `"Tangani"` across `Alarms.tsx` / `Access.tsx`, or do campus NOC operators prefer keeping `"Maintenance"` / `"Ack"` as domain terms?
2. **Legacy `ui.ts` migration scope:** Should editor-only panels (`EditorPanel.tsx`, `DevicePanel.tsx`, `Toolbar.tsx`) be migrated to Formwork tokens (`styles.ts`) in this overhaul, or only `components/ui/*` + dashboard pages first?
3. **Toast placement on mobile:** Currently `Toaster` sits at `bottom-14` on `<700px` ([Toast.tsx:47](file:///opt/campus-netmap-formwork/src/components/ui/Toast.tsx#L47)) to clear the bottom HUD/bar; should it move to `top-16` (below the sticky header) on mobile so it never collides with `Hud.tsx` or `ReplayBar.tsx`?

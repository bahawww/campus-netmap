# plan-sonnet — FUNCTIONAL UX lens

Planner: sonnet. Scope: every route in `src/App.tsx:35-48` (`/`, `/digital-twin`, `/perangkat`, `/perangkat/:id`, `/pemantauan`, `/alarm`, `/laporan`, `/anomali`, `/akses`, `/dinding`, 404, legacy `/d/:id`) plus the shell and the map components they mount.
Method: code read only. I did not run the app, take screenshots, or run axe. Every finding below is inferred from source, and each one names its file:line.
Skills applied: ui-no-slop, accessibility-engineering (WCAG 2.2 AA checklist), and Hallmark/taste intent for the palette section.

Severity: **P0** = broken or misleading for a real user today. **P1** = confusing, inconsistent or an a11y failure. **P2** = polish.

---

## 0. Cross-cutting root causes

These four root causes produce most of the per-page findings below. Fix them first, and many page items close as a side effect.

| # | Root cause | Evidence | Fix |
|---|---|---|---|
| R1 | **Global hosts are mounted only on `/digital-twin`.** `<Toaster/>` and `<ConfirmHost/>` live inside `TwinBody`. | `src/pages/DigitalTwin.tsx:439-440`. The comment at `src/components/ui/ConfirmDialog.tsx:9` says "Pasang <ConfirmHost /> sekali di App", but it is not mounted there. | Move both hosts to `App.tsx`, outside `<Suspense>`, so they mount once for every route. Remove them from DigitalTwin. |
| R2 | **Three parallel color/token systems.** (1) Formwork `--color-*` tokens: Overview, Devices, Alarms, Laporan, Access, Anomalies. (2) `dash-*` tokens and raw `text-[13px]` / `rounded-[14px]`: `src/pages/Monitoring.tsx:22-40`. (3) Remapped Tailwind `slate-*` / `bg-white` / `amber` / `sky` / `red` / `violet` on the map chrome: `src/index.css:28-63`, `src/ui.ts:28`, plus DevicePanel (42 hits), Insights (43), Topology (26), DeviceDetail component (25). | Pages look like 3 different apps. Dark mode depends on overriding `--color-white`/`slate` (`src/index.css:95-110`). `amber-*` and `sky-*` are not inverted, so the Sim and Replay UI stays bright in dark mode (`src/pages/DigitalTwin.tsx:139,152,170`, `src/components/ReplayBar.tsx:67`). | Use one token set (§9). Codemod `slate-*`, `bg-white`, `dash-*` and raw hex to semantic tokens. Delete the slate inversion hack. |
| R3 | **Two definitions of "alarm" and two sources of truth for "online".** The nav badge counts server alarms (`src/shell/Shell.tsx:34`, from `/api/alarms`). Monitoring's "Alarm aktif" counts down devices from the ping live state (`src/pages/Monitoring.tsx:232`). Overview's "Perangkat online" comes from `/api/metrics`, which may be dummy (`src/pages/Overview.tsx:228`). Monitoring's "Perangkat online" comes from `/api/status` (`src/pages/Monitoring.tsx:229`). | The same screen session can show 3 different down/alarm numbers. | Pick one source per metric. Online/down comes from the live state (`useLiveDevices`). Alarms come from `/api/alarms`. Rename Monitoring's card to "Perangkat down" and make "Lihat semua alarm" link to `/alarm` (§5). |
| R4 | **No page state lives in the URL.** Filters, tabs, ranges and search are all `useState`: `src/pages/Devices.tsx:33`, `src/pages/Alarms.tsx:177`, `src/pages/Laporan.tsx:233`, `src/pages/Monitoring.tsx:135-138`, `src/pages/Overview.tsx:360`. | Back from `/perangkat/:id` resets the filters. Links cannot be shared ("down devices in gedung A"). Reload loses the tab. | Add a tiny `useQueryState(key, default)` hook in `src/router.ts`. It reads `useRoute.search` and writes with `history.replaceState`. Use it for every filter, tab and range. |

---

## 1. Shell (`src/shell/Shell.tsx`)

| P | file:line | Symptom | Fix |
|---|---|---|---|
| P0 | `Shell.tsx:167-173` + `DigitalTwin.tsx:194` | Below `lg`, `/digital-twin` puts ReplaySwitch ("Putar ulang"), SimSwitch ("Simulasi"), Segmented Peta/Topologi, the Live badge and ThemeToggle in one `shrink-0` row. At 375px that row is about 480px wide, so the Brand collapses to 0 and the header overflows horizontally. | On mobile, render Replay and Sim icon-only with an `aria-label`, or move them into an overflow menu ("Mode ▾"). Keep only the Peta/Topologi switch visible. |
| P1 | `Shell.tsx:135-176` | No skip link. A keyboard user tabs through 8 nav items, the collapse button, the account links and the header actions on every page. | Add `<a href="#main" class="sr-only focus:not-sr-only">Lewati ke konten</a>` and `id="main"` on `<main>` (line 175). |
| P1 | `Shell.tsx:175` + `DigitalTwin.tsx:418` | DigitalTwin renders a second `<main>` inside the Shell's `<main>`. That gives duplicate `main` landmarks, which axe flags as `landmark-no-duplicate-main`. | Change the DigitalTwin inner element to `<div role="region" aria-label="Peta">`. |
| P1 | `Shell.tsx:23`, `Access.tsx:351` | "Akses" shows in the nav for viewers and editors, then shows "Hanya admin", which is a dead end. | Filter NAV by role (`useMe().role === 'admin'`). Keep the server 403 as the guard. |
| P1 | `Shell.tsx:151-152` | Breadcrumbs are hidden below `lg`. On a device detail page, mobile users see only the page name and have no "back to Perangkat" link. | On mobile, show the parent crumb as a back link (`‹ Perangkat`) in place of the Brand when `crumbs.length > 2`. |
| P2 | `Shell.tsx:168-169` | The "Live/Offline" badge and the "Data dummy" chip are the only global status. Monitoring adds a third status chip (`Monitoring.tsx:207-209`), and the map adds ConnectionStatus (`ui/ConnectionStatus.tsx:18`). That is 3 indicators for one concept. | Make one `ConnectionStatus` in the header that merges collab sync, metrics and live. Remove the per-page chips. |
| P2 | `Shell.tsx:15-24` | `/dinding` (Kiosk) cannot be found from the UI. | Add "Layar dinding" to the user block or as a footer link in the rail. Open it in a new tab. |

## 2. Ringkasan `/` (`src/pages/Overview.tsx`)

| P | file:line | Symptom | Fix |
|---|---|---|---|
| P0 | `Overview.tsx:453,455` | `ExportButton` is passed only as desktop `actions`. Below 1024px there is no way to export the PDF. | Pass it in `mobileActions` too (icon-only), or move it to `/laporan` (see P1 duplication). |
| P0 | `Overview.tsx:212-221` | `exportPdf` failure: `try/finally` with no `catch` produces an unhandled rejection, gives the user no feedback, and leaves the button looking like it did nothing. `if (!d) return` fails silently. | `catch(() => toast.error('Gagal mengekspor PDF'))`, plus `toast.success` (needs R1). Disable the button while `!data`. |
| P0 | `MapPanel.tsx:527-531` + `MapView.tsx:84,537` | The preview map captures wheel and touch, so the page cannot scroll past the 510px (360px on mobile) map. That is a scroll trap on Overview and on DeviceDetail `:180-182`. The footer even says "scroll untuk zoom". | Pass `cooperativeGestures` to `<Map>` when `preview` (MapLibre: Ctrl/⌘+scroll, two-finger pan). Update the footer copy. |
| P1 | `Overview.tsx:236-263,266-281,301-321,430-448` | No loading state: Anomalies, Buildings, Links and Events render empty cards while `null`. Events has no empty state at all. "Hari ini" (`:433`) is hardcoded. | Use `PanelSkeleton`/`Skeleton` rows when `list === null`. Add an `EmptyState` when `[]`. Derive the meta from the data. |
| P1 | `Overview.tsx:456` | On metrics error, "Muat ulang" is an `<a href="/">` that does a full page reload. | Change it to a button that calls `refreshMetrics()`, which already exists in `src/metrics/client`. |
| P1 | `Overview.tsx:357-410` vs `Devices.tsx` vs `Monitoring.tsx:279-322` | **Three device tables** with different columns, page sizes (5/none/8), search fields and "Detail" targets. | Overview keeps a "Top 5 bermasalah" list (down/warning only) with a "Lihat semua" link to `/perangkat?status=down`. Delete the generic paginated table. |
| P1 | `Overview.tsx:212` vs `Laporan.tsx:251` vs `Monitoring.tsx:211` | Three exports in three places: PDF on Ringkasan, CSV on Laporan, XLSX on Pemantauan. Users can't find "the report". | Put all exports on `/laporan` in one "Ekspor ▾" menu (PDF / Excel / CSV). Other pages link there. |
| P2 | `Overview.tsx:463-465` | Grid hole: Devices(8)+Events(4), then Capacity(4) sits alone with 8 empty columns. | Put Capacity in the right column stack under Events, or make it span 8 beside a 4-col item. |
| P2 | `MapPanel.tsx:528` | Data load error shows "Memuat peta" forever. | Branch on `useDataStore.error` and show `ErrorState` with retry, as DigitalTwin does at `:289`. |
| P2 | `MapPanel.tsx:486-505,534` | After a building is picked, the floor select gives no way back to "Semua gedung". The selector is hidden below `sm`. | Add a "Semua gedung" option and a building select. Show it on mobile as a compact select. |

## 3. Digital twin `/digital-twin` (`src/pages/DigitalTwin.tsx`, map components)

| P | file:line | Symptom | Fix |
|---|---|---|---|
| P0 | `DigitalTwin.tsx:170`, `:430`, `ReplayBar.tsx:67` | **Overlap.** SimPanel, the Follow banner and ReplayBar are all `absolute bottom-18 left-1/2 z-6`. Follow+Sim or Follow+Replay stack on top of each other and hide buttons. When editing, Hud `bottom-7 left-3 right-3` (`Hud.tsx:38`) sits under them. | Use one bottom "status dock" (flex column, `bottom-3`, centered, gap-2) that renders these banners in order. A single container gives no z-fights. |
| P0 | `DigitalTwin.tsx:345,349,290,421`, `Topology.tsx:497`, `ui.ts:28` | Hardcoded `bg-white`/`bg-slate-50` panel, skeleton and topology overlay. Dark mode works only through the `--color-white` override hack. Amber and sky are not overridden, so sim/replay chips glare in dark mode. | Part of R2: `bg-(--color-surface)` everywhere. Delete `floating` glass (`bg-white/95 backdrop-blur`) and use `surface + border + shadow-sm`. |
| P1 | `DigitalTwin.tsx:430` | Emoji `👁` as an icon. The Stop button has no `type`. | Use Lucide `Eye` with `aria-hidden` and add `type="button"`. Put it in the status dock. |
| P1 | `ConnectionStatus.tsx:18`, `MapView.tsx:538-541`, `Toolbar.tsx:109` | ConnectionStatus `top-3 right-16 z-8` sits next to the home/compass buttons (`right-3 top-3/14.5`). Below 900px the editor Toolbar moves to `left-3` and can run under the "Panel" reopen button (`DigitalTwin.tsx:423`, `top-3 left-3 z-6`) when the panel is hidden. | Use a fixed overlay grid: top-left = panel toggle, top-center = toolbar, top-right = map controls stack (home, north, floor), header = connection status (R-shell P2). Write a z-index scale in tokens: map 0, overlays 10, dock 20, sheet 30, header 40, dialog 50, toast 60. |
| P1 | `DigitalTwin.tsx:272-287` | URL → state is read once (`node`, `b`, `floor`). State → URL never syncs. Selecting a device, switching floor or toggling Topologi does not change the URL, so the user can't share "this floor" or bookmark it. | `replaceState` with `?b=&floor=&node=&view=` on store change (debounced). MapPanel `twinHref()` already builds this format (`MapPanel.tsx:465-473`), so reuse it. |
| P1 | `DigitalTwin.tsx:247-254` | Escape clears selection only when not editing. When editing, Escape is handled elsewhere (editorShortcuts), but the sheet and inspector stay open with no keyboard close in view mode on mobile. | Check that Escape closes the inspector in every mode. Add a visible close button in the inspector header if one is missing. |
| P1 | `DevicePanel.tsx:344-365` | `role="tablist"` buttons have no arrow-key navigation, no `aria-controls`, and no `role="tabpanel"`. | Arrow/Home/End roving tabindex (copy the `Segmented` pattern at `formwork/ui.tsx:83-90`), plus tabpanel ids. |
| P1 | `DevicePanel.tsx` Live tab (`Insights.tsx:53 LiveTab`) vs `/pemantauan` | **Duplicate monitoring.** The Live tab in the map panel and the Pemantauan page both list down devices, impact and per-building health. | Keep the Live tab as a short "Down sekarang" list with impact count, plus a link "Dashboard pemantauan" to `/pemantauan`. Remove the charts from it. |
| P1 | `components/DeviceDetail.tsx` (panel inspector) vs `pages/DeviceDetail.tsx` | **Two device detail views** with different content: the panel has ports, QR, history and impact; the page has the AI reason, KPIs and recommendations. Users can't tell which one is canonical. | The panel inspector is a summary (status, location, impact, 3 actions). "Detail lengkap" links to `/perangkat/:id`. Move PortGrid and history into the page. |
| P1 | `DigitalTwin.tsx:356,425` | "DOWN" chip in English, `bg-red-600` raw. Color alone signals state. | "X mati" with a `ZapOff` icon, using the `--color-error` token. |
| P2 | `DigitalTwin.tsx:292` | "Belum ada gedung" state: `text-sm text-slate-600` raw `<p>`, button without `type`, and it shows to viewers who cannot create. | `EmptyState`, with the create button only when `canEdit(role)`. |
| P2 | `DigitalTwin.tsx:398-411` | The resize separator is keyboard-operable (good), but has no visible focus at rest and no `aria-valuetext`. | Add `aria-valuetext={`${width} px`}` and a 2px focus ring token. |
| P2 | `MapView.tsx:534` | "Memuat peta..." uses an inline style and a raw `<p>`. | Use `PanelSkeleton`. |

## 4. Perangkat `/perangkat` (`src/pages/Devices.tsx`)

| P | file:line | Symptom | Fix |
|---|---|---|---|
| P0 | `Devices.tsx:31-56,102` | No loading or error state. While `devs === null` the StatStrip shows "0", the inventory says "0 dari 0", and the "no match" message is suppressed. That reads as "no devices". A metrics error shows the same 0s. | `devs === null` → skeleton rows. `useMetrics.error` → `ErrorState` with retry. |
| P0 | `Devices.tsx:62` | The type filter has no **Server** option, although `TYPE`/`TF` include `server` (`:15-17`). Server devices can't be filtered. | Add `{ value: 'server', label: 'Server' }`. Better: build the options from `byType`. |
| P1 | `Devices.tsx:33` | Filters and search are lost on Back from detail (R4). | `useQueryState('status'|'jenis'|'port'|'q')`. |
| P1 | `Devices.tsx:105-125` | The "Per jenis" and "Per gedung" cards look like a breakdown but can't be clicked. There is no building filter at all. | Make the rows buttons that set the type or building filter. Add a `gedung` select to the filter bar. |
| P1 | `Devices.tsx:70-87` | No column sort. 780px of table, and you can't sort by latency, loss or AI score. | Sortable `<th>` with `aria-sort`, defaulting to health (down first), the same as Monitoring `:216`. |
| P2 | `Devices.tsx:24` | `⚠` glyph as an icon. | Lucide `TriangleAlert` with an sr-only label. |
| P2 | `Devices.tsx:55` | `lat.sort` mutates during render. | `[...lat].sort`. |
| P2 | `Devices.tsx:60-67` | 3 Segmented groups plus search wrap into 3–4 rows on mobile. | On mobile, collapse them into one "Filter (n)" button that opens a sheet. |

## 5. Detail perangkat `/perangkat/:id` (`src/pages/DeviceDetail.tsx`)

| P | file:line | Symptom | Fix |
|---|---|---|---|
| P1 | `DeviceDetail.tsx:278` | On error, the user sees red text "Mencoba lagi saat sinkron berikutnya" with no retry button and a single pulse box. | `ErrorState` with `onRetry` that bumps a local nonce. The skeleton should match the layout (strip, 8/4 cards). |
| P1 | `DeviceDetail.tsx:277` | Not found → "Kembali ke Ringkasan", but the crumb parent is Perangkat. | Change it to `navigate('/perangkat')`, "Kembali ke daftar perangkat". |
| P1 | `DeviceDetail.tsx:175` | **State leak.** Opening detail calls `useMapStore.select(...)` on the global map store. Overview's map preview and `/digital-twin` then open on that device's building, floor and popup, which the user did not ask for. | The detail mini-map needs local selection. Give `MapView preview` a `focusId` prop rather than writing the global store. Alternatively, save and restore the previous selection on unmount. |
| P1 | page has no alarm or maintenance context | Detail does not show this device's open alarm, ack state or maintenance window. The user has to go to `/alarm` and scan the list. The "Sorot dampak" action exists only in Alarms (`Alarms.tsx:31-37`). | Add an "Alarm" card: current alarm with state, an Ack button (editor), the note, a "Sorot dampak di peta" button, and active maintenance. Reuse `alarmAction` and `Table` row bits. |
| P2 | `DeviceDetail.tsx:155-169` | Refetch on every metrics tick (`at`). On a slow network the page flickers between states. | Keep the previous `d` while refetching (it already does). Add a subtle "memperbarui" indicator only. Fine as is, low priority. |

## 6. Pemantauan `/pemantauan` (`src/pages/Monitoring.tsx`)

| P | file:line | Symptom | Fix |
|---|---|---|---|
| P0 | `Monitoring.tsx:211` | `toast.success`/`toast.error` after Excel export **never show**, because Toaster is not mounted on this route (R1). | Fix R1. |
| P0 | `Monitoring.tsx:232,273` | "Alarm aktif" equals the down-device count, while the nav badge equals server alarms (R3). "Lihat semua alarm" filters the local table instead of going to `/alarm`. | Rename the card to "Perangkat down". Make the button "Buka halaman Alarm" link to `/alarm`. The table filter keeps the separate text "Tampilkan yang down". |
| P1 | `Monitoring.tsx:159,262,309` | The "Detail" button in this table opens `/digital-twin?node=`, while "Detail" on Overview and Devices opens `/perangkat/:id`. Same label, different destination. | "Detail" → `devicePath(id)`. Add a separate icon button "Lihat di peta". |
| P1 | `Monitoring.tsx:37-40,243-247,282-287` | A private design system: `rounded-[14px]`, `text-[13px]`, its own `btnOutline`, its own segmented control (aria-pressed buttons, no arrow keys), and a native `<select>` styled differently from Formwork. | Rebuild with `Card`, `Segmented`, `outlineBtn`, `StatStrip` from `src/formwork`. That is −150 lines. |
| P1 | `Monitoring.tsx:135-138` | Filter, search, page and chart mode are not in the URL (R4). | `useQueryState`. |
| P1 | `Monitoring.tsx:146-147` | If NMS or LibreNMS fail, `err` and `lErr` are set, but only the status chip changes. The charts silently show "Belum ada data". | Inline `ErrorState` in the affected card with retry. |
| P2 | `Monitoring.tsx:258` | The empty state "Semua perangkat yang dipantau online." is shown even while stats are still loading. | Gate it on the first load. |
| P2 | `Monitoring.tsx:343` | "CSV" button with no context. | "Ekspor CSV". Or move it to the Laporan export menu (§2). |

## 7. Alarm `/alarm` (`src/pages/Alarms.tsx`)

| P | file:line | Symptom | Fix |
|---|---|---|---|
| P0 | `Alarms.tsx:75` | Ack has no busy state, so double-click sends 2 requests. No success feedback: the row just changes later. | `pending` set keyed by alarm id, the button disabled with "Meng-ack…", and a toast on success (R1). |
| P0 | `Alarms.tsx:158` | Maintenance delete uses native `confirm()`, while the app has `confirmDialog`. ConfirmHost is not mounted here anyway (R1). A delete error just sets `err` at the card top, out of view. | `confirmDialog({ danger: true })` after R1, and a toast for the error. |
| P1 | `Alarms.tsx:98-103` | The maintenance form has no client validation: end ≤ start, the >7 days limit stated in the subtitle (`:166`), and target required when the scope changes. The server error appears below the form with no field association. Success is silent: only the title clears. | Validate before submit and put `aria-invalid` + `aria-describedby` on the end field. Toast "Window dijadwalkan" on success. |
| P1 | `Alarms.tsx:175,189-190` | `loadDone` swallows errors (`() => undefined`), so a failed history fetch shows "Belum ada riwayat", which is false. | Track an error, show `ErrorState` with retry. |
| P1 | `Alarms.tsx:186` | If `/api/alarms` fails, `ok` stays false and the page shows "Memuat alarm" forever. | Distinguish loading from error in the `useAlarms` store. |
| P1 | `Alarms.tsx:177` | The Alarm/Maintenance tab is not in the URL, so Telegram links can't deep-link to maintenance (R4). The tab uses a `radiogroup` Segmented as a tab control. | `?tab=maintenance`. A radiogroup is acceptable, but label it "Bagian". |
| P1 | `Alarms.tsx:41-83` | No filter (state, building, device search) and no sort on the alarm table. During an outage with 40 child alarms the list is unusable. | A search field plus a state filter. Children are already folded (good). |
| P2 | `Alarms.tsx:66` | Note input `h-6` (24px) is the minimum for SC 2.5.8. The Save/Cancel `smallBtn` buttons sit tightly together on touch. | `h-8`, plus `pointer-coarse:h-11`. |
| P2 | `Alarms.tsx:53` | `▾ ▸` glyphs in the button text are read aloud by screen readers. | Lucide `ChevronRight` with rotation, `aria-hidden`. |

## 8. Laporan, Anomali, Akses, Dinding, 404

| P | file:line | Symptom | Fix |
|---|---|---|---|
| P0 | `Anomalies.tsx:343` | **Fake data**: the MTTR delta is hardcoded `'-8 mnt'`. It is shown as fact. | Remove it, or compute it from `h`. |
| P1 | `Anomalies.tsx:331-386` | No loading or error state. While `h` is undefined the strip shows "0 / -", and the history table is empty with no message. | Skeleton, `ErrorState`, and an empty row "Belum ada anomali 7 hari terakhir". |
| P1 | `Laporan.tsx:260-261` | Error text says "Coba muat ulang halaman" with no button. Loading is an EmptyState with no skeleton. | `ErrorState onRetry` (refetch via a nonce). Use a table skeleton. |
| P1 | `Laporan.tsx:233` | The period is not in the URL (R4). It is also the natural home for all exports (§2). | `?hari=30`, plus a single "Ekspor ▾" menu. |
| P1 | `Access.tsx:340-352` | `data === null` renders a blank page, with no skeleton. Error says "Muat ulang halaman" with no button. | Skeleton and `ErrorState onRetry`. |
| P1 | `Access.tsx:361` | Subtitle "Kelola di halaman Pengguna (/admin)" is plain text, not a link. That is a navigation dead end. | Put `<a href="/admin">Kelola pengguna</a>` as a Card action. |
| P2 | `Anomalies.tsx:368-386`, `Access.tsx:394-407` | No filter on the history table or the audit log (100 rows). | Search plus filters for action type and state. |
| P2 | `Kiosk.tsx:98-104` | Rotation can't be paused. A visitor who wants to read a pane has to wait for it to come back. | Space or a click toggles pause, with a visible "Dijeda" chip. Respect `prefers-reduced-motion` and do not auto-rotate. |
| P2 | `App.tsx:47` | 404 offers only "Kembali ke Ringkasan". | Add the nav list or a search. Fine as is. |

---

## 9. Palette (required by the brief; functional lens: status must survive color-blindness and the map)

Direction: calm instrument-panel neutrals (warm grey, not blue-slate), one deep-teal accent, earthy status colors. No gradients and no glass. Status is never carried by color alone: down = ring + `✕`/ZapOff icon, warning = triangle, ok = filled dot, unknown = hollow dot. On the map, down devices get a 2px ring and a pulse (motion-safe only).

| token | light | dark |
|---|---|---|
| bg | `#F7F7F5` | `#111315` |
| surface | `#FFFFFF` | `#181B1E` |
| surface-2 | `#EFEFEC` | `#212529` |
| fg | `#1A1D21` | `#ECEDEE` |
| muted | `#5A6069` | `#A2A8AF` |
| subtle (non-text / ≥18px only) | `#80868F` | `#7A8189` |
| border | `#E2E2DE` | `#2A2F34` |
| border-strong | `#C9C9C3` | `#3A4047` |
| accent | `#1F6F78` | `#5FB8C0` |
| accent-surface | `#E3F0F1` | `#13292C` |
| success | `#2A7347` | `#5CC08A` |
| success-surface | `#E8F3EC` | `#15291E` |
| warning | `#9A5A00` | `#E3A43B` |
| warning-surface | `#FBF0DC` | `#2E2412` |
| error | `#B8322A` | `#F0786C` |
| error-surface | `#FBE9E7` | `#33191A` |
| chart 1–5 | `#1F6F78` `#C2702D` `#5B6BA8` `#7E8F2E` `#9A4F7A` | `#5FB8C0` `#E39A5C` `#8F9CD6` `#B5C462` `#D088B4` |

Contrast ratios (computed, WCAG relative luminance), written as bg / surface / surface-2:
- Light: fg 15.8 / 16.9 / 14.7. muted 5.9 / 6.3 / 5.5. accent 5.4 / 5.8 / 5.1. success 5.4 / 5.8 / 5.0. warning 5.1 / 5.5 / 4.75. error 5.6 / 6.0 / 5.2. subtle 3.4 / 3.7, so use subtle only for non-text or large text. White on accent: 5.8.
- Status text on its tinted surface (light): warning 4.85, error 5.08, success 5.07.
- Dark: fg 15.9 / 14.8 / 13.2. muted 7.8 / 7.2 / 6.4. accent 8.1 / 7.5 / 6.7. success 8.3 / 7.7. warning 8.6 / 7.9. error 6.8 / 6.3. subtle 4.7 / 4.4. Status on its tint: warning 7.0, error 5.9, success 6.8. Text on the accent button should be `#111315` (8.1).
- CVD (color-vision deficiency): success (teal-green, dark) and error (brick red, mid) also differ in lightness. Warning (ochre) differs from both in hue and lightness. Combined with the shape coding, the three stay distinct under deuteranopia and protanopia. Run a simulator check in the browser.

---

## 10. Top 10 actions (in order)

1. **R1**: mount `<Toaster/>` and `<ConfirmHost/>` once in `App.tsx`. This fixes silent export toasts on Pemantauan, and native `confirm()`/missing feedback on Alarm. It is a 2-line change and unblocks items 4 and 7.
2. **R3**: one source of truth. Online/down comes from live; alarms come from `/api/alarms`. Rename Monitoring's "Alarm aktif" to "Perangkat down" and link it to `/alarm`. "Detail" always goes to `/perangkat/:id`.
3. **Map scroll trap**: `cooperativeGestures` on preview maps (Overview `MapPanel`, DeviceDetail `Location`).
4. **Loading, error and empty states**, using shared `Skeleton`/`ErrorState`/`EmptyState`, on Devices, Anomalies, Access, Laporan, Overview cards, Alarm history and MapPanel. Remove the fake `-8 mnt`.
5. **Map overlay system**: one bottom status dock (Sim/Replay/Follow), fixed corner slots, and a z-index scale in tokens. This fixes the bottom-18 collisions and the ConnectionStatus/toolbar overlap.
6. **Mobile header on `/digital-twin`**: icon-only or overflow menu for Replay and Sim so the header doesn't overflow at 375px. Also pass the Overview export into `mobileActions`.
7. **Alarm actions**: Ack busy state and toast; maintenance form validation (end > start, ≤ 7 days) with field errors and a success toast; a history error state; search and state filter.
8. **R4 URL state**: `useQueryState` for Devices filters, Alarm tab, Laporan period, Monitoring filters, and Digital twin `b/floor/node/view`.
9. **De-duplicate**: one device table (`/perangkat`; Overview shows top-5 problems); one detail (the page; the panel inspector is a summary); one export menu on `/laporan`; the Live tab links to Pemantauan. Fix the DeviceDetail global-selection leak (`DeviceDetail.tsx:175`).
10. **R2 token unification and palette (§9)**: codemod `dash-*`, `slate-*`, `bg-white`, `amber`/`sky` and raw hex to semantic tokens. Delete the `floating` glass and the slate-inversion hack. Fix the a11y items that come with it: skip link, single `<main>`, roving tabs in DevicePanel, emoji/glyph icons replaced with Lucide, role-filtered nav.

## 11. Open questions for the owner

1. **Alarm vs down device.** Should "alarm" mean only server alarms (`/api/alarms`, with ack and escalation)? I assume yes, and Monitoring would then show "Perangkat down" separately.
2. **Overview scope.** Is the Ringkasan page an executive summary (KPIs, map, top problems), or should it keep the full device table and events? I recommend a summary only.
3. **Panel inspector vs the detail page.** Can the map's device inspector become a summary with a link to `/perangkat/:id`? Or do operators need ports and QR without leaving the map?
4. **Dummy metrics.** Should `/api/metrics` dummy data (KPIs, AI anomalies, ports on the detail page) stay visible in production with a "Data dummy" chip, or be hidden until SNMP exists?
5. **Exports.** Is one "Ekspor" menu on `/laporan` (PDF / Excel / CSV) acceptable, removing the buttons from Ringkasan and Pemantauan?
6. **Akses for non-admins.** Should the nav hide it entirely, or should viewers see their own role and permissions there?
7. **Kiosk.** Should `/dinding` be linked from the UI? Is pausing the rotation wanted?
8. **Mobile priority.** Which routes must be fully usable on a phone? The digital twin and alarm ack seem most likely for on-call staff.

_Not verified: runtime rendering, actual overlap pixel positions, axe results, CVD simulation. Run a browser pass at 375/768/1280 in light and dark before implementing._

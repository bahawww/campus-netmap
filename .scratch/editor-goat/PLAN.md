# Editor Peta GOAT: Implementation Plan

Repo `/opt/campus-netmap`. Base: `alpha` @ `018f5ac` (merge of `origin/beta` @ `dc603d3`). Date 2026-12-03. Plan author: Opus Plan agent.

## 0. Ground rules and branch model

- Phase 0 (P0) is a small serial commit on integration branch `editor-goat/int`, cut from `alpha`.
- Parallel slices S1–S7 branch from the **P0 commit SHA**, each in its own git worktree.
- S8 merges S1–S7 into `editor-goat/int`; then `editor-goat/int` merges into `alpha`.
- Nobody touches the alpha container or its SQLite DB during the swarm.
- **Data safety.** No slice adds a persisted field, a new Y.Map kind, or a migration. The server validator reverts any doc share not in `KINDS` (`server/validate.ts:268`). Per-user state lives in zustand or `localStorage`. `migrateDoc` (`src/dataStore.ts:172`) is not modified.
- **Graphify rule** (every slice): run `graphify query "<question>"` before the first grep/source read; use `graphify path` / `graphify explain`. Run `graphify update .` after edits. `graphify-out/` is gitignored.
- **Owner UX rules.** No new pages, no modals, no stacked overlays. New UI inline in editor side panel (`src/components/editor/*`), Hud chip row, or on the map. UI text Indonesian. Follow `docs/ui-radius.md`: controls `rounded-ctl`; cards/menus `rounded-card` with `p-1`; `rounded-full` only for non-interactive elements and round editor handles.
- **One user action = one undo step.** Use one `useDataStore` action where possible. Several actions in one tick merge via `captureTimeout` (`src/collab.ts:50`); bracket with `undoManager.stopCapturing()` like `src/editorStore.ts:600-602`.

## 1. Inventory and pain points

### 1.1 2D today
| Area | What | Anchor |
|---|---|---|
| Tools | select, rect, poly, device, link, brect, bpoly, ruler, door, stair, void, split, pin | `src/editorStore.ts:14` |
| Modes | rooms/building, shape building/floor | `src/editorStore.ts:15-16, 328-337` |
| Snapping | OSNAP, align guides (`snapBox`), grid, Alt=off, F3 | `src/editorStore.ts:175-291`, `src/guides.ts:7-29` |
| Wall magnet | devices 25 cm off walls; cable bends snap | `src/editorStore.ts:227-278` |
| Ortho/square | F8/Shift | `src/components/MapView.tsx:734-745` |
| Typed input drawing | `5x3`, `4`, `4a90` + Enter | `src/editorStore.ts:410-436`, `src/components/editorShortcuts.ts:18-21` |
| Handles | DOM Marker: move, resize, rotate, vertex drag, midpoint click = add vertex, dblclick = delete | `src/components/EditorLayer.tsx:80-213` |
| Body drag | device/room/cable drag | `src/components/MapView.tsx:851-1020` |
| Selection | click, Shift toggle, Shift marquee (enclosed, additive), Ctrl+A, Tab cycle, Ctrl+Shift+A similar | `src/components/Marquee.tsx`, `src/editorStore.ts:386-393, 460-466`, `src/editorSimilar.ts` |
| Transform | nudge 0.5/5 m, rotate, flip, arrange, match size, merge Ctrl+J, split S, lock L | `src/editorStore.ts:615-687` |
| Clipboard | copy/paste/duplicate, cross floor; cables NOT copied | `src/editorStore.ts:532-590` |
| Action registry | EditorAction → context menu, palette, help | `src/editorActions.ts`, `src/editorCoreActions.ts` |
| Extras | layers, auto-number, AP planner, auto-route, underlay, focus mode, dims, issues, pins, racks, diff, history | various |

### 1.2 3D today
Tools select/device/link/pin/ruler in rooms mode (`src/components/twin3dEdit.ts:8-13`); device drag on floor plane with single write at drop (`MapView.tsx:880-892, 933-942, 975-1003`); 3D ruler.

### 1.3 Pain points
- P1 draw tools drop to Select after every shape (`src/editorStore.ts:451, 508, 512, 529`).
- P2 align/distribute/match ignore devices (`src/editorStore.ts:636, 679`; `src/editorCoreActions.ts:20, 53-54`).
- P3 no bulk device edit (`SelectionInspector.tsx:57-125`).
- P4 slow 2D drag splits into several undo steps (per-frame writes, captureTimeout 500). Verify with a red test.
- P5 no PageUp/PageDown floor keys, no Ctrl+X, no "move to floor".
- P6 clipboard drops cables.
- P7 marquee Shift-only, enclosed-only, additive; ignores doors/cables; wrong in 3D.
- P8 no Δ/distance feedback while moving; no type-to-move.
- P9 no wall push (midpoint is click-only).
- P10 Ctrl+D fixed +2 m; no array.
- P11 cabling 2 clicks per cable; no auto-connect.
- P12 3D: no snapping, no cross-floor drop, no room select, context menu can't pick 3D devices.
- P13 shortcuts hard-coded if-chain + manual Help list.
- P14 nudge ignores grid.
- P15 no onion skin of floor below while editing rooms.

## 2. Features (ranked gain/risk)
| ID | Feature | Slice |
|---|---|---|
| F01 | Tool lock (Q) | S3 |
| F02 | Align/distribute for devices + mixed | S3 |
| F03 | Bulk device edit | S5 |
| F04 | One 2D drag = one undo | S1 |
| F05 | PageUp/Down floor; Alt+PageUp/Down move selection to floor | S7 |
| F06 | Copy selection to several floors | S7 |
| F07 | Ctrl+X, Ctrl+Shift+V paste in place, clipboard keeps cables | S3 |
| F08 | Stamps (built-in + save selection), G = stamp at cursor | S4 |
| F09 | Array N× + AP every X m along corridor | S4 |
| F10 | Auto-connect to nearest switch with free port + port fill | S6 |
| F11 | Cable fan-out (Shift+click target keeps source) | S3 |
| F12 | Spacing guides with distance labels, equal-gap snap, Δ readout | S1 |
| F13 | Type-to-move while dragging | S1 |
| F14 | Wall push via edge midpoint drag | S1 |
| F15 | Smart duplicate (repeat last offset) | S3 |
| F16 | Marquee crossing (R→L), Alt+Shift subtract, doors+cables, off in 3D | S3 |
| F17 | Invert selection Ctrl+I; select room contents | S3 |
| F18 | Nudge follows grid | S3 |
| F19 | 3D drag snapping + guides + Δ | S2 |
| F20 | 3D cross-floor drop | S2 |
| F21 | 3D room select + outline | S2 |
| F22 | 3D context menu picks | S2 |
| F23 | Onion skin floor below + snap | S7 |
| F24 | Editable polygon side lengths | S5 |
| F25 | Quick-fix buttons in Check tab | S5 |
| F26 | Category chips narrow selection; F2 rename | S5 |
| F27 | Bulk cable edit | S6 |
| F00 | Shortcuts + help driven by registry (seam) | P0 |

Rejected: minimap / radial menu (overlays), Alt+drag duplicate (Alt = snap off), lasso, shared-wall push (stretch only), 3D room reshape, server-side stamps.

### 2.1 Feature specs

**P0 data actions** in new pure `src/dataBulk.ts`, wrapped in `src/dataStore.ts`:
- `moveToLevel(items: {id, pt?}[], level): {moved, skipped}` — devices and non-stair rooms of one building; doors follow their room (incl. door `level`); recompute `device.room` via `roomAt`; skip locked rooms (inv 16) and stairs; all-or-nothing per item vs target `floorShape` (inv 20); cables intact (inv 28); one `edit()`.
- `updateDevices(entries: [id, Partial<DeviceProps>][])` — one `edit()`.
- `addLinks(items: {a,b,kind,portA?,portB?,via?}[]): string[]` — one `edit()`; skip a===b and missing endpoints.
- Tests `tests/dataBulk.test.ts` + `tests/properties/dataBulk.prop.test.ts`: one undo each; containment; locked/stair skipped; no orphan links; `migrateDoc` emits no follow-up transaction.

**F01 Tool lock (S3)**: `Q` or Toolbar toggle keeps rect/poly/void/stair/door/split active after each shape; new shape stays selected; Hud chip "Alat terkunci"; default off. Files `src/editorStore.ts` (`toolLock`), Toolbar, Hud, registry `keys:['q']` in `src/editorCoreActions.ts`. Test: lock on → two rects, tool stays rect.

**F02 Arrange for devices (S3)**: align/distribute use room bboxes + device point boxes; devices in a selected room carried; enabled ≥2 (≥3 distribute). Match size rooms-only. Test: 3 APs distributed equal spacing; mixed left-align; one undo.

**F03 Bulk device edit (S5)**: multi-select inspector section for ≥2 devices: type, status(sim), model, band, channel, txPower, poeDrawW, rack; mixed shows "— campuran —"; commit via `updateDevices`; validate with bounds of `server/validate.ts:67-70`. New `src/components/editor/BulkDevice.tsx`.

**F04 One drag = one undo (S1)**: `beginDragUndo()/endDragUndo()` in new `src/dragAssist.ts`: begin = `stopCapturing()` + `captureTimeout = Infinity`; end restores 500 + `stopCapturing()`; idempotent; on mouseup, touchend, touchcancel, Esc, blur, visibilitychange, unmount. Wire into MapView grab (`:865-1019`) and EditorLayer marker drag. Tests: red first (fake timers, 600 ms gap → +2 without, +1 with); timeout restored; collabUndo green.

**F05 Floor keys (S7)**: PageUp/PageDown switch floor (keep tool, cancel draft); Alt+PageUp/Down `moveToLevel` selection, switch floor, reselect; notice lists skipped; works in 3D. New `src/floorOps.ts`, `src/floorActions.ts`.

**F06 Copy to floors (S7)**: inline "Salin ke lantai…" checkboxes → "Salin ke N lantai"; same XY; stairs excluded; cables recreated via `addLinks`; one undo; "x dari y dilewati". New `src/components/editor/FloorCopySection.tsx`. Test: 3 floors → 3× items, fresh IPs (inv 26), one undo.

**F07 Cut / paste in place / cables in clipboard (S3)**: Mod+X; Mod+Shift+V zero offset; clipboard `links:{ai,bi,kind,portA?,portB?,via?}[]`, via translated; paste via `addLinks`.

**F08 Stamps (S4)**: built-ins (Kelas 8×9 m + AP + pintu; Lab komputer 10×12 m + switch + 2 AP; Ruang server 4×5 m + rak; Koridor 3×20 m; Toilet 3×4 m); "Simpan pilihan sebagai stamp" → localStorage `netmap.editor.stamps.v1` (versioned, parse-guarded); card click arms; `G` places at cursor (`usePointer`); double click = view centre; reject outside floorShape. New `src/stamps.ts`, `src/stampActions.ts`, `src/components/editor/StampsSection.tsx`.

**F09 Array (S4)**: "Ulangi" N, dx/dy m; one undo. "AP tiap X m di koridor": longest side axis, every X m along centreline (margin X/2), inside polygon only. New `src/editorArray.ts`, `src/components/editor/ArraySection.tsx`.

**F10 Auto-connect (S6)**: "Sambung ke switch terdekat" for selected devices w/o uplink; candidates switches (routers for switches) same building, same floor first, `distM` + floor-height term; port capacity via `DeviceProps.ports`/`portUsage` (`src/ports.ts`); preview list "AP 3 → SW-L1-01 port 7"; commit `addLinks` (+ optional `autoRouteLinks` same tick). New `src/autoConnect.ts`, `src/cablingActions.ts`, `src/components/editor/CablingSection.tsx`.

**F11 Fan-out (S3)**: link tool Shift+click target keeps `linkFrom`.

**F12 Spacing guides + Δ (S1)**: pure `spacingGuides(moving, others, m)` in `src/guides.ts`; labelled gap guide "1,50 m"; equal-gap snap; Δ in `snapLabel` chip.

**F13 Type-to-move (S1)**: during active drag, capture-phase keydown (`stopImmediatePropagation`, pattern `MapView.tsx:994-1019`) collects `[0-9.,xa-]` into `numInput`; Enter applies exact offset (`3`, `3x-2`, `3a45`); digits never reach device keys 1–4 mid-drag. `parseMove` in `src/dragAssist.ts`.

**F14 Wall push (S1)**: edge-midpoint drag >4 px pushes edge along normal; click still adds vertex; snaps grid/OSNAP; clamp like `EditorLayer.tsx:127-136`; rects stay rects. `pushEdge(pts,i,offsetM)` in `src/dragAssist.ts`.

**F15 Smart duplicate (S3)**: Ctrl+D after moving copy repeats offset.

**F16 Marquee modes (S3)**: L→R enclosed, R→L crossing (dashed vs solid); Shift+Alt subtract; doors+cables included; off in 3D (`getTwinPicker()` non-null) with notice. Pure `marqueeIds(box, mode)`.

**F17 (S3)**: Mod+I invert; "Pilih isi ruangan".

**F18 (S3)**: nudge = grid step (Shift 10×) when grid on.

**F19 3D snapping (S2)**: `drag3dFrame` runs lead device through `devicePt(raw, zoom, ids)` (`src/editorStore.ts:244-252`); guides → `setEditGuides(segments|null, level)` one preallocated LineSegments, ≤32 segs (like `guideBuf` `twin3dScene.ts:109-119`); Δ via `snapLabel`.

**F20 3D cross-floor drop (S2)**: drag over another level's slab retargets level; preview on target + vertical drop line; commit via `moveToLevel`.

**F21 3D room select (S2)**: Select tool click on slab inside room selects room (Shift toggle); switch active floor first if needed; selected room outline at slab height (layer subscribes in onAdd, unsubscribes onRemove).

**F22 3D context menu (S2)**: `pickUnder` uses twin picker when registered (`ContextMenu.tsx:41-52`).

**F23 Onion skin (S7)**: new `src/components/OnionLayer.tsx` (useMap + 1 Source + 1 dashed line Layer) floor below while editing 2D; registry toggle; registers P0 snap provider with floor-below boxes/corners.

**F24 Side lengths (S5)**: polygon sides as NumField; commit moves end vertex along side; reject non-simple / not fitting. `src/components/editor/SideLengths.tsx`.

**F25 Quick fixes (S5)**: "Perbaiki" on fixable issues (dup/invalid IP → `freeIp`; nameless room → focus name). New `src/checkFixes.ts`, `CheckTab.tsx`.

**F26 Chips + F2 (S5)**: multi-select summary chips narrow selection; F2 focuses `[data-rename]` input (store like `useAutoNumberOpen` in `src/components/editor/ctx.ts:42-44`).

**F27 Bulk cable edit (S6)**: kind, route (`routeLinks`), fill free ports; one undo.

## 3. Work breakdown

### 3.0 P0 seams (serial)
Branch `editor-goat/int` from `alpha`. Zero visible change. Gate + `scripts/e2e-interact.sh` green.
1. Registry keys: `EditorAction.keys?: string[]` (`'q'`, `'Mod+x'`, `'Alt+PageUp'`, `'F2'`); `matchKeys(e, keys)` by `e.code` for letters/digits, exact modifiers. Dispatcher in `editorShortcuts.ts` after draft numeric branch and F3/F8, before hard-coded chain; fires only if `enabled()`. Export `RESERVED` (hard-coded keys + Shift variants, `e`, `[`, `]`, `Mod+\`, `/`, `Mod+k`, `Shift+F10`, `ContextMenu`). Test `tests/editorKeys.test.ts`: matchKeys + no overlap with RESERVED.
2. HelpPanel appends auto table of registry actions with `shortcut` not in static list.
3. `Guide.label?` in `src/geo.ts:54`; MapView `draftData` emits `k:'dim'` midpoint for labelled guides reusing `draft-dim`; exported `guideFeatures(guides)` in `src/guides.ts` + test.
4. 3D drag seam: move per-frame dev3d body (`MapView.tsx:933-942`) into `drag3dFrame({layer, point, g, building, toLngLat})` → `{entries, valid, level, guides}` and drop body (`:981-990`) into `drag3dCommit(g)` in `twin3dEdit.ts`; identical behaviour.
5. `setTwinPicker(fn|null)` / `getTwinPicker()` in `twin3dEdit.ts`; MapView sets on twin layer add, clears on remove.
6. `snapProviders: {boxes(): Box[]; points(): {p,label}[]}[]` exported from `editorStore.ts`, consulted in `alignTargets` (`:152`) and `osnapTargets` (`:207`).
7. `src/dataBulk.ts` + wrappers `moveToLevel`, `updateDevices`, `addLinks` in `dataStore.ts`.

### 3.1 File ownership (during fan-out)
| File | Owner |
|---|---|
| `MapView.tsx` `aim` (`:733-745`) and grab region (`:851-1020` + `grab.current` line in `onMouseMove`) | S1 |
| `MapView.tsx` everything else | S8 |
| `EditorLayer.tsx`, `src/guides.ts`, `src/dragAssist.ts` | S1 |
| `twin3dEdit.ts`, `twin3dScene.ts`, `twin3dGeom.ts`, `editor/ContextMenu.tsx` | S2 |
| `editorStore.ts`, `editorCoreActions.ts`, `editorSimilar.ts`, `Marquee.tsx`, `editorShortcuts.ts`, `Hud.tsx`, `Toolbar.tsx` | S3 |
| `stamps.ts`, `stampActions.ts`, `editorArray.ts`, `editor/StampsSection.tsx`, `editor/ArraySection.tsx` | S4 |
| `editor/SelectionInspector.tsx`, `inspectors.tsx`, `editor/ctx.ts`, `editor/CheckTab.tsx`, `editor/shared.tsx`, `BulkDevice.tsx`, `SideLengths.tsx`, `checkFixes.ts` | S5 |
| `autoConnect.ts`, `cablingActions.ts`, `editor/CablingSection.tsx`, `cableRouteActions.ts` | S6 |
| `floorOps.ts`, `floorActions.ts`, `OnionLayer.tsx`, `editor/FloorCopySection.tsx` | S7 |
| `editorActions.ts` (`ALL`), `editor/ToolsTab.tsx`, `EditorPanel.tsx`, HelpPanel FEATURES, `pages/DigitalTwin.tsx`, `dataStore.ts`, `docs/invariants.md` | S8 |
| `src/geo.ts` | nobody after P0 |

Seam rules: features exposed as `export const <slice>Actions: EditorAction[]` with id prefixes `drag-`, `twin-`, `sel-`, `stamp-`, `insp-`, `cable-`, `floor-` and `keys`; panels as self-contained components taking `{ ctx: EditorCtx }`; S8 wires `ALL` + mounts. Slices never edit files they don't own; they list needs in their report.

### 3.2 Slices
- **S1 Precise 2D drag**: F04, F12, F13, F14. Tests `tests/dragAssist.test.ts`, `tests/guides.test.ts`, `tests/properties/dragAssist.prop.test.ts`.
- **S2 3D edit parity**: F19–F22. No per-mousemove allocations, ≤ +2 draw calls. Tests extend `tests/properties/twin3dEdit.prop.test.ts`, add `tests/twin3dEditRooms.test.ts`, `tests/contextMenu3d.test.tsx`.
- **S3 Selection/clipboard/keyboard**: must F01, F02, F07, F11, F16, F18; stretch F15, F17. Tests `tests/editorSelect.test.ts`, `tests/editorClipboard.test.ts`.
- **S4 Stamps/arrays**: F08, F09. Tests `tests/stamps.test.ts`, `tests/editorArray.test.ts`, `tests/properties/editorArray.prop.test.ts`.
- **S5 Inspector bulk/validation**: F03, F24, F25, F26. Tests `tests/bulkDevice.test.tsx`, `tests/sideLengths.test.ts`, `tests/checkFixes.test.ts`.
- **S6 Fast cabling**: F10, F27. Tests `tests/autoConnect.test.ts`, `tests/properties/autoConnect.prop.test.ts`.
- **S7 Floor workflow**: F05, F06, F23. Tests `tests/floorOps.test.ts`, `tests/properties/floorOps2.prop.test.ts` (name `floorOps.prop.test.ts` already exists).
- **S8 Integration**: merge order S3 → S1 → S2 → S5 → S7 → S4 → S6; wire `ALL`; mount panels (Stamps, Cabling, Onion toggle in ToolsTab; BulkDevice, Array, FloorCopy, Cabling-for-selection in SelectionInspector; OnionLayer next to UnderlayLayer in MapView); HelpPanel FEATURES; invariants rows; full gate + e2e + visual; code review; browser smoke 2D/3D desktop + coarse.

### 3.3 Common slice rules
- Own worktree: `git -C /opt/campus-netmap worktree add -b editor-goat/sN <wt> <P0-SHA>`; `ln -s /opt/campus-netmap/node_modules <wt>/node_modules`. Never `npm install`, push, deploy, or touch the alpha container.
- Graphify rule. Edit only owned files. No `src/geo.ts`, `src/dataStore.ts`, `src/editorActions.ts` edits.
- No persisted schema change; one undo per user action.
- Short Indonesian "why" comments; Indonesian UI; `docs/ui-radius.md`; no modals/pages.
- Commit `feat(editor): <ringkas>`, no AI trailers.
- Report PASS / ISSUES / BLOCKED, SHA, files, wiring requests for S8, test count, unverified items.

## 4. Risks and guards
Must not break: vitest suite + `scripts/check-topology.mts`; invariants in `docs/invariants.md` (2, 3/19/20, 14/24/39, 16, 23, 26, 28, 34, 35, 10); tests editor, editorActions, floorEditor, coarsePointer, collabUndo, inlineConfirm, regressA11y, tests/properties/*. Imported live map: no migration, `migrateDoc` untouched.

Perf: 2D +1 source +1 layer max; ≤1 Yjs txn per frame; 3D ≤ +2 draw calls, preallocated buffers, no per-mousemove allocation, unsubscribe in onRemove.

Collab: captureTimeout change is local only; restore on every exit path; two-client test for `moveToLevel` vs concurrent edit.

A11y: keyboard/inline alternative per gesture; `aria-pressed`; `pointer-coarse:min-h-11`; reduced motion. Touch: tool lock toolbar button; long-press context menu 500 ms kept.

## 5. Verification gate
Scripts: `typecheck`, `lint` (oxlint), `test` (vitest + check-topology), `build`, `test:visual`.

Per-slice gate (from worktree root):
```sh
WT="$(pwd)"
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e NETMAP_USER=x -e NETMAP_PASS=x \
  -v /opt/campus-netmap/node_modules:/opt/campus-netmap/node_modules \
  -v "$WT":"$WT" -w "$WT" node:22-alpine \
  sh -c "npm run typecheck && npm run lint && npm test && npx vite build --outDir /tmp/dist --emptyOutDir"
```
Integration: same + `npm run build`, `scripts/e2e-interact.sh`, `npm run test:visual`.

## COMMON RULES (apply to every worker)
REPO & ISOLATION
- Work ONLY in your worktree (path given in your slice). First command: `cd <your worktree>`. Never edit /opt/campus-netmap (production) or any other worktree.
- Base commit 21d1e6a. node_modules is a symlink, already installed: never npm install. No docker, deploy, git push, or PR.
- When done, commit on your branch. Message style like the repo: `feat(editor): <ringkas, Bahasa Indonesia>`. NO Co-Authored-By or any AI attribution trailer. Before committing, `git merge-base --is-ancestor 21d1e6a HEAD` must succeed.
PROJECT
- React 19 + TS + Vite, MapLibre via react-map-gl/maplibre, zustand stores, Yjs collab, Tailwind v4 tokens. UI text: Bahasa Indonesia. Code comments short, Indonesian, explain only "why".
- Data edits go through `useDataStore` actions (src/dataStore.ts). Each action calls the internal `edit(fn)` = ONE `ydoc.transact(..., LOCAL)` = ONE undo step. Your user action must be exactly one undo step: add ONE new dataStore action that does the whole change in a single `edit()`. Add a test: run the action, call `undo()` from src/collab, assert data is fully restored (see tests/editor.test.ts for test setup of stores).
- Coordinates are [lng, lat] degrees. Use src/geo.ts helpers (distM, mPerDeg, areaM2, fitsBuilding, pointInRing, polysOverlap, center, bbox, …) for meter math.
- Editor state: src/editorStore.ts (`useEditor`). Shortcuts: src/components/editorShortcuts.ts. Help sheet: src/components/editor/HelpPanel.tsx (SHORTCUTS + FEATURES). Grep both for key collisions before choosing any key. Add your shortcut rows + one FEATURES row.
- Action registry: src/editorActions.ts defines the frozen `EditorAction` interface. Export your feature's actions as `export const <name>Actions: EditorAction[]` from YOUR module. Do not edit src/editorActions.ts (only W1 may; integrator registers the rest).
- UI rules: read docs/ui-radius.md (controls rounded-ctl; cards/menus rounded-card with p-1 and items rounded-ctl; never rounded-full on interactive things). Reuse primitives in src/components/ui (Button, IconButton, Field, Segmented…) and class strings in src/ui.ts (section, summary, hint, input, select, row, chk…). Colors only via --color-* tokens. Icons only via src/icons.ts (Solar linear icons; add an export there if needed, same pattern).
- Owner rule: no new pages, no modal dialogs/overlays. New UI goes inline in the editor side panel (src/components/editor/*) or on the map. Only W1's context menu is a popover.
- Accessible: labels/aria, keyboard operable, focus-visible, touch targets `pointer-coarse:min-h-11`.
- Not slop: no placeholder/TODO code, no fake data, no unused exports, no generic marketing copy. Short precise Indonesian labels like the existing editor.
SHARED FILES
- Shared with 5 parallel workers: src/editorStore.ts, src/components/MapView.tsx, src/components/Toolbar.tsx, src/components/editor/SelectionInspector.tsx, src/components/editor/HelpPanel.tsx, src/dataStore.ts, src/components/editorShortcuts.ts, src/components/editor/ToolsTab.tsx. Edit them ONLY at the hook points your slice lists, small and additive. Put all logic in your own new modules.
GATE (green before commit)
- `npm run typecheck && npm run lint && npm test` (baseline: 291 tests pass, lint 0 errors).
- Unit tests (vitest, tests/<feature>.test.ts) for every pure function you add, plus the undo test.
REPORT (your final message)
- PASS / ISSUES / BLOCKED, commit SHA, files changed, EXACT shared-file hunks touched (file:line + purpose), test count, decisions you made, and what you could not verify (you cannot drive a browser: say so).

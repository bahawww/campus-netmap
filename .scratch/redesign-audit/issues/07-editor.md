# Editor correctness

Status: resolved

- EditorPanel.tsx:619 quick-add at building centroid; dropped if centroid outside/in hole but success toast fires.
- dataStore.ts:497 moveDevices skips devices leaving building while rest move: group drag distorts (needs repro).
- dataStore.ts:446 updateRoom ignores locked; UI still edits locked rooms.
- editorStore.ts:546 setPts all-or-nothing; one locked room silently blocks nudge/rotate/flip.
- EditorLayer.tsx:11 module-level rot reset only onDragEnd (needs repro).
- inspectors.tsx:122 device form autosaves per keystroke without validation.
- EditorPanel.tsx:666 Number(v)||0.9 resets typing '0.5'.
- editorShortcuts.ts:49 Enter finishes poly only; bpoly hint promises Enter.
- Marquee always additive; no Esc to cancel drag.
- EditorPanel.tsx:30 CSV export does not neutralize leading = + - @ (formula injection).

## Comments

- Resolved (audit 07). Verified from code, fixed:
  1. Quick-add now uses `pointInBuilding` (geo.ts: centre, else nearest grid point inside outline minus holes); error toast when nothing was added.
  2. `moveDevices` is all-or-nothing and returns boolean; callers set a notice. Test in tests/editor.test.ts.
  3. `updateRoom` refuses any patch on a locked room except `locked` itself; room inspector fields wrapped in `<fieldset disabled>`. Tested.
  4. nudge/rotate/flip skip locked rooms and set "N ruangan terkunci dilewati". Tested (nudge).
  5. `rot` stays module-level (hook order: rotate is defined after early returns) but is reset on drag start as well as end, so an unmount mid-drag cannot leave it stale.
  6. Autosave kept (Yjs). New `CheckedField` commits name/IP/MAC only when valid, keeps the typed text + error otherwise. Removed the redundant "Simpan perubahan" button; form onSubmit stays for WebMCP and rejects invalid values.
  7. Door width uses `NumField` (commit on blur/Enter).
  8. Enter now finishes `bpoly` too (`finishPoly` already handled it).
  10. Esc during a device/room drag restores the start position and ends the drag (link/plan drags not covered).
  11. EditorPanel CSV reuses `csvCell` from report.ts.
  12. `RotateFlip` component used in room, multi-select and building tab.
- Not a bug (item 9): marquee only starts with Shift held, and Shift = add-to-selection everywhere else, so additive is consistent. Left as is.
- Skipped: keyboard selection of map objects; EditorPanel split (issue 09). Link/plan drag Esc cancel.

## Follow-up (2026-11-27)

- Paste: per-destination counter. Another floor or building: the first paste lands at the source position, later pastes shift 2 m each. Before this, pastes on another floor of the same building were shifted 2 m. Pasted devices get a fresh IP (the copied IP collided with the original). Tested.
- Not a bug: pasted devices get `room` = name of the room at their new position (`roomAt`), copied rooms included. Tested.
- Esc now also cancels link-bend and floor-plan drags (MapView.tsx esc handler).
- Keyboard selection: Tab / Shift+Tab cycles rooms+devices on the current floor when focus is on the map canvas or body; panel Tab focus is untouched. Listed in the shortcut help. Tested (`selectNext`).
- DevicePanel footer live dot now has a text label (`Live` / `N DOWN` / `Tidak melapor` / `Ping mati` / `Pemantau mati`) and sits after the user name, so it no longer reads as user status.

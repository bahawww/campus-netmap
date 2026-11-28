# Redesign audit: campus-netmap (2026-11-27)

Source: 5-slice read-only swarm (haiku, low effort, code reading only) plus parent spot-checks.
Baseline: typecheck clean, vitest 53/53, check-topology 1200/1200.
No runtime or browser check yet. "verified" = parent read the cited code; "needs repro" = inferred only.

Themes, ranked: security, data loss, correctness, a11y/UX, structure.

| NN | Theme | Verified |
|----|-------|----------|
| 01 | Auth and collab hardening | yes |
| 02 | Data integrity: deletes, IDs, log | yes |
| 03 | Data loss: export compact, backup, snapshot | needs repro |
| 04 | One status model (up/down/unmonitored/stale) | yes |
| 05 | Monitoring and report correctness | yes |
| 06 | Topology logic and UX | partial |
| 07 | Editor correctness | partial |
| 08 | Shell UX: ConfirmDialog, error states, a11y | yes |
| 09 | Perf and structure: selectors, splits, shared helpers | yes |

Dropped after check: Topology dark mode (`.dark` remaps `--color-white`, index.css:108).
Docs drift: docs/ui-audit.md Esc-help item is already fixed (editorShortcuts.ts:48).

Follow-up from browser smoke (2026-11-27): DevicePanel footer live dot (DevicePanel.tsx:185) is colour-only and overlaps the new ConnectionStatus pill; label it or drop it. Event persistence (05), topology floor grouping/SVG export (06), store/MapView/layout splits (09) still open.

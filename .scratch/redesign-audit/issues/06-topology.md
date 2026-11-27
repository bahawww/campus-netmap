# Topology logic and UX

Status: resolved

- classify.ts:36 assumes every simple-cycle block is a findRings ring; findRings (layout.ts:80) splits router vs non-router by design, so a ring containing a router is reported as nothing. Write failing test first.
- Topology.tsx:240 edges memo omits floor heights read from module global (links.ts:126): stale cable lengths.
- Topology.tsx:272 fitView effect depends on devices: remote edit yanks camera.
- layout.ts degree per cable vs classify per neighbor; parallel cables diverge.
- UX: node click jumps to map; hover-only inspection, no touch; no keyboard/aria on nodes; no trace-path/impact action though useAnalysis exists; no floor grouping, no export.
- layout.ts 547 lines; recursive biconnected DFS.

## Comments

2026-11-27 (Claude Sonnet 5.5): resolved for scope below.
- Verified true: classify skipped simple-cycle blocks containing a router (findRings splits router/non-router). Failing test first (tests/classify.test.ts), classify now reports them as ring; layout output unchanged.
- Verified true: edges memo missed floor heights (now depends on data.buildings); fitView effect depended on devices (now hot key + ready, devices via ref).
- Verified true: layout deg counted cables, classify counts neighbors. Layout deg now counts unique neighbors (leaf/comb detection no longer broken by parallel cables). check-topology green + deterministic.
- UX: click selects + info card (Buka di peta, Jejak jalur = shortest path to nearest router via useAnalysis, Dampak jika mati); dblclick/"Buka di peta" navigates; Esc/pane click clears. aria-label on nodes, aria-pressed on toggles, active pattern text visible, legend collapsible below sm.
- Follow-ups (skipped): floor grouping, SVG export, splitting layout.ts, iterative biconnected DFS, keyboard Enter-to-select on focused node (elementsSelectable=false).

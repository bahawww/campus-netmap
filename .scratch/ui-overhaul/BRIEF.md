# Brief: UI/UX overhaul plan — Campus NetMap / NetTwin (branch feat/formwork-dashboard)

Repo: /opt/campus-netmap-formwork (git worktree). React 19 + TS + Vite + Tailwind v4, MapLibre (react-map-gl), @xyflow topology, Zustand.
Key UI files: src/shell/Shell.tsx, src/pages/*.tsx (Overview, Monitoring, Alarms, Anomalies, Devices, DeviceDetail, DigitalTwin, MapPanel, Laporan, Access, Kiosk),
src/components/** (map, editor, panels, ui primitives), src/formwork/{tokens.css,ui.tsx,styles.ts,AreaChart.tsx,BarChart.tsx,motionTokens.ts}, src/index.css, src/theme.ts.
Light + dark mode via `.dark` class. UI copy is Indonesian — keep it Indonesian.

Owner goal: big UI overhaul ("rombak besar-besaran"), fix display AND functional UX problems, NO AI slop,
and replace ALL colors with an elegant, coherent palette (light + dark, status colors included).

Rules for every planner:
- PLANNING ONLY. Read code. Do NOT edit source, run builds, start servers, commit, or deploy.
- Write exactly one file: .scratch/ui-overhaul/plan-<your-id>.md (Indonesian or English, terse). Nothing else.
- Use the installed design skills: `hallmark` (owner explicitly names Hallmark → use it on this existing design),
  `taste-skill:design-taste-frontend` (app-screen/dashboard rules), `ui-no-slop` / `anti-slop-formwork`,
  plus `ui-ux-pro-max` and `accessibility-engineering` where useful. If your runtime lacks a skill, apply its intent.
- Every finding must cite file:line. Every proposal must be concrete (what changes, where, why), ranked P0/P1/P2.
- Palette proposals: give exact hex for light + dark: bg, surface, surface-2, fg, muted, subtle, border, border-strong,
  accent, success, warning, error (+ their tinted surfaces), chart series 1-5. State contrast ratios for fg/muted/accent
  on bg and surface (WCAG AA). Status colors must stay distinguishable for color-blind users and on the map.
- Ban list (slop): purple-blue gradients, glassmorphism everywhere, neon glows, emoji icons, generic KPI-card grids,
  everything-rounded-2xl, Inter-by-default, centered hero sections in an app, fake data decorations.
- End your file with: top 10 actions in order, and open questions for the owner.

# Monitoring and report correctness

Status: resolved

- Monitoring.tsx:119,313 RTT column reads useLiveDevices() (stable map, changes only on status flip): latency frozen. Use useLiveFull().
- report.ts:136 per-building PDF filter matches table text by prefix ('Gedung A' matches 'Gedung AB'); cables with B end in building dropped. Filter on building id.
- report.ts:16 exported Status uses static p.status, not live.
- PortGrid.tsx:7 port number = trailing digits; Gi1/0/1 and Gi2/0/1 both port 1 -> false BENTROK.
- DeviceDetail.tsx:43 clipboard write not awaited; success toast fires on http where nothing copied.
- Hud.tsx:134 getState().buildingId inside selector is not reactive.
- Insights.tsx:23 average RTT unweighted by n; Monitoring.tsx:144,202 LibreNMS errors swallowed, L.stale never read.
- Feature gap: events in-memory only (live.ts:15, 30 events); no alarm history, filter, CSV.

## Comments

- Fixed: Monitoring RTT column now reads useLiveFull(); report.ts per-building PDF filter uses building id (cables kept when either end matches); report Status uses effStatus with live passed from Insights/Monitoring; PortGrid conflict (BENTROK) only for identical normalized port labels (portKey/portConflict in links.ts, tested in tests/portgrid.test.ts); DeviceDetail clipboard awaited, textarea+execCommand fallback, error toast; Hud subscribes to buildingId; hourly RTT means weighted by n (Insights, Monitoring); misleading per-link "~ms" (mean of two device pings to server) removed from Insights backbone list; Monitoring surfaces LibreNMS fetch error and L.stale, Live badge shows "Ping dimatikan" when disabled, unknown alert severity ranks last with neutral style; CSV export of current events (formula-neutralized) in the Kejadian card.
- False/not changed: none.
- Skipped: PortGrid still maps slot by trailing digits (slots of different modules share a cell, shown green with both peers in tooltip; the detail panel for that cell lists both). Full per-module grid is a larger redesign.
- Follow-up (not built): events are in-memory only (live.ts, 30 events, lost on server restart). Needs persistence (SQLite table), alarm history view, and filters. CSV exports only the current in-memory list.

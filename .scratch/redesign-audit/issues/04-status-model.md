# One status model

Status: resolved

- src/live.ts:49 effStatus falls back to d.status which defaults 'up' (dataStore.ts:485): unmonitored devices count UP in DevicePanel, Insights, Topology, while Monitoring says 'Tidak dipantau'.
- Monitoring.tsx:187 patternHealth treats unmonitored as not-up; Topology.tsx:350 treats them as up.
- live.ts:42 poll failure keeps last-known devices with ok:false; banner says status shown is manual, which is false. Fix copy or mark stale.
- live.ts:45 no in-flight guard; slow response can overwrite newer.
Fix: one helper returning up|down|unmonitored|stale used everywhere, with a unit test.

## Comments

- Model: `effStatus(d, live)` di src/live.ts kini `'up' | 'down' | 'none'` (tipe `St`). sim = status manual; ada data live = status live; selain itu `none` (tidak dipantau, termasuk ping dimatikan). Status statis (default 'up') tidak lagi bocor.
- Stale / server mati: status terakhir yang diketahui tetap tampil; penandanya `stale` / `ok` di useLive (banner yang sudah ada). Salinan banner Insights diperbaiki ("status terakhir yang diterima", bukan "manual"); "Status manual" diganti "Ping dimatikan".
- Aturan 'none': hitungan dipisah UP / DOWN / tidak dipantau (Insights, DevicePanel per gedung, Monitoring); titik kartu topologi abu-abu; popup peta "Tidak dipantau"; warna gedung di peta hanya dari perangkat terpantau (tanpa perangkat terpantau = netral); filter/halo DOWN di peta hanya dari status efektif.
- patternHealth(p, edges, statusOf): Health + 'unknown'. 'none' = bukan UP, bukan DOWN, dianggap masih tersambung; semua anggota none = 'unknown' (tidak pernah 'ok'); ok dengan anggota none memberi detail "N tidak dipantau". Ring di Topology.tsx memakai aturan sama.
- Poll: nomor urut `seq/applied`; respons lebih lama tidak menimpa yang lebih baru (kegagalan lama juga tak men-set ok:false).
- Caller diubah: live.ts, topology/classify.ts, Monitoring, Topology, Insights, DeviceDetail, DevicePanel, MapView. Caller `=== 'down'` (App, SidebarRail, Topology link) sudah benar dan tak diubah. Hud tidak memakai status.
- Tes: tests/status.test.ts (4), classify.test.ts diperluas.

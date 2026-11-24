import { useEffect, useMemo, useState } from 'react'
import type { Data } from '../dataStore'
import { buildGraph, impactOf } from '../analysis'
import { SOURCE_NAME, fmtAgo, librenms as fetchLnms, nms as fetchNms, useLive, type HourPoint, type Lnms, type Nms } from '../live'
import { useMe } from '../collab'
import { useMapStore } from '../store'
import { KIND_NAME, classifyTopology, patternHealth, type Health, type Pattern } from '../topology/classify'
import type { DeviceProps, DeviceType } from '../types'
import { cx, input, select as selectCls } from '../ui'

// Dashboard monitoring (NMS): ringkasan kondisi jaringan dari data peta + pemantau server/probe.
// Semua angka berasal dari /api/status (status terkini, kejadian) dan /api/nms (agregat per jam di SQLite).
const TYPE_LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'AP', server: 'Server' }
const TIER: Record<DeviceType, number> = { router: 0, switch: 1, server: 1, ap: 2 }
type St = 'up' | 'down' | 'none' // none = tidak dipantau (tanpa IP valid / belum ada hasil ping)
const ST_TEXT: Record<St, string> = { up: 'UP', down: 'DOWN', none: 'Tidak dipantau' }
const ST_ICON: Record<St, string> = { up: '▲', down: '▼', none: '–' }
const ST_CLS: Record<St, string> = { up: 'text-emerald-700', down: 'text-red-700', none: 'text-slate-500' }
const HEALTH_TEXT: Record<Health, string> = { ok: 'Normal', degraded: 'Sebagian DOWN', split: 'Terputus', down: 'Mati' }
const HEALTH_CLS: Record<Health, string> = { ok: 'bg-emerald-50 text-emerald-800', degraded: 'bg-amber-50 text-amber-800', split: 'bg-red-50 text-red-800', down: 'bg-red-100 text-red-900' }
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${(v * 100).toFixed(v >= 0.9995 ? 0 : 1)}%`)
const ms = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`)
const HOUR = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' })
const TIME = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
const SEV_CLS: Record<string, string> = { critical: 'bg-red-50 text-red-800', warning: 'bg-amber-50 text-amber-800', ok: 'bg-emerald-50 text-emerald-800' }
const SEV_ICON: Record<string, string> = { critical: '✖', warning: '⚠', ok: '✔' }
const dur = (sec: number | null) => { if (sec === null) return '–'; const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600); return d ? `${d} hari ${h} jam` : h ? `${h} jam ${Math.floor((sec % 3600) / 60)} mnt` : `${Math.floor(sec / 60)} mnt` }
const bps = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(1)} Gb/s` : v >= 1e6 ? `${(v / 1e6).toFixed(1)} Mb/s` : v >= 1e3 ? `${(v / 1e3).toFixed(0)} kb/s` : `${Math.round(v)} b/s`)
const card = 'min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-xs' // min-w-0: isi lebar (tabel) tidak melebarkan kolom grid
const h2 = 'mb-3 text-sm font-semibold text-slate-900'

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'bad' | 'warn' }) {
  return (
    <div className="min-w-0 bg-white p-4">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={cx('mt-1 text-2xl font-semibold tabular-nums', tone === 'bad' ? 'text-red-700' : tone === 'warn' ? 'text-amber-700' : 'text-slate-900')}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  )
}

// Availability per jam (24 batang). Satu seri: judul kartu menamainya, tanpa legenda. Hover = tooltip jam, %, RTT.
function AvailabilityChart({ hours }: { hours: HourPoint[] }) {
  const [hot, setHot] = useState<number | null>(null)
  const W = 480, H = 140, L = 34, B = 20, T = 8
  const bw = (W - L) / hours.length
  const y = (v: number) => T + (1 - v) * (H - T - B)
  const h = hot === null ? null : hours[hot]
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Availability jaringan per jam, 24 jam terakhir" onMouseLeave={() => setHot(null)}>
        {[0, 0.5, 1].map((v) => <g key={v}><line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeWidth={1} /><text x={L - 6} y={y(v) + 3} textAnchor="end" fontSize={10} fill="#64748b">{v * 100}%</text></g>)}
        {hours.map((p, i) => {
          const v = p.n ? p.up / p.n : null, x = L + i * bw
          return (
            <g key={p.t} onMouseEnter={() => setHot(i)}>
              <rect x={x} y={T} width={bw} height={H - T - B} fill="transparent" />
              {v !== null && <rect x={x + 1} y={y(v)} width={Math.max(1, bw - 2)} height={Math.max(1, H - B - y(v))} rx={2} fill={hot === i ? '#134fe1' : '#3381ff'} />}
              {i % 6 === 0 && <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize={10} fill="#64748b">{HOUR.format(p.t)}</text>}
            </g>
          )
        })}
      </svg>
      {h && hot !== null && (
        <div className="pointer-events-none absolute top-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs whitespace-nowrap shadow-md" style={(L + hot * bw) / W > 0.5 ? { right: `${100 - ((L + hot * bw) / W) * 100}%` } : { left: `${((L + (hot + 1) * bw) / W) * 100}%` }}>
          <span className="font-semibold text-slate-900">{HOUR.format(h.t)}</span> · {h.n ? `${pct(h.up / h.n)} UP` : 'tanpa data'}{h.avg !== null ? ` · RTT ${ms(h.avg)}` : ''}
        </div>
      )}
      {!hours.some((p) => p.n) && <p className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">Belum ada data pemantauan 24 jam terakhir.</p>}
    </div>
  )
}

// Sparkline RTT 24 jam: garis 2px, jam tanpa RTT = celah
function Spark({ series, now }: { series: HourPoint[] | undefined; now: number }) {
  const pts = (series ?? []).filter((p) => p.avg !== null)
  if (pts.length < 2) return <span className="text-xs text-slate-400">–</span>
  const W = 90, H = 22, t0 = now - 24 * 3_600_000, max = Math.max(...pts.map((p) => p.avg!)) || 1
  const x = (t: number) => ((t - t0) / (24 * 3_600_000)) * W
  const d = pts.map((p, i) => `${i && pts[i - 1].t === p.t - 3_600_000 ? 'L' : 'M'}${x(p.t).toFixed(1)},${(H - 2 - (p.avg! / max) * (H - 4)).toFixed(1)}`).join('')
  return <svg width={W} height={H} className="block" role="img" aria-label={`RTT 24 jam, maksimum ${ms(max)}`}><title>{`RTT 24 jam · maks ${ms(max)}`}</title><path d={d} fill="none" stroke="#3381ff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></svg>
}

export default function Monitoring({ data }: { data: Data }) {
  const live = useLive((s) => s.devices)
  const isAdmin = useMe((s) => s.role === 'admin')
  const { events, source, stale, seen, ok } = useLive()
  const { select, setView } = useMapStore()
  const [stats, setStats] = useState<Nms | null>(null)
  const [lnms, setLnms] = useState<Lnms | null>(null)
  const [err, setErr] = useState(false)
  const [q, setQ] = useState('')
  const [fSt, setFSt] = useState<'all' | St>('all')
  const [fType, setFType] = useState<'all' | DeviceType>('all')

  useEffect(() => {
    let on = true
    const load = () => {
      if (document.hidden) return
      fetchNms().then((s) => { if (on) { setStats(s); setErr(false) } }, () => { if (on) setErr(true) })
      fetchLnms().then((x) => { if (on) setLnms(x) }, () => undefined)
    }
    load()
    const t = setInterval(load, 30_000)
    return () => { on = false; clearInterval(t) }
  }, [])

  const { devices: devFc, links } = data
  const devs = useMemo(() => devFc.features.map((f) => f.properties), [devFc])
  const stOf = (d: DeviceProps): St => (d.sim ? d.status : live[d.id]?.status ?? 'none')
  const bName = (id: string) => data.buildings.find((b) => b.id === id)?.name ?? id
  const where = (d: DeviceProps) => { const b = data.buildings.find((x) => x.id === d.building); return `${b?.name ?? '?'} · ${b?.floors.find((f) => f.level === d.level)?.name.trim() ?? d.level + 1}${d.room ? ` · ${d.room}` : ''}` }
  const open = (d: DeviceProps) => { select(d.id, d.level, d.building); setView('peta') }

  const down = devs.filter((d) => stOf(d) === 'down')
  const up = devs.filter((d) => stOf(d) === 'up')
  const none = devs.length - up.length - down.length
  const g = useMemo(() => buildGraph(devFc, links), [devFc, links])
  // dampak tiap alarm (perangkat yang ikut terputus bila perangkat ini mati) dan dampak gabungan semua alarm; murah (BFS per alarm)
  const ids = down.map((d) => d.id)
  const impact = { each: new Map(ids.map((id) => [id, impactOf(g, devFc, [id]).affected.length])), all: ids.length ? impactOf(g, devFc, ids).affected.filter((x) => !ids.includes(x)).length : 0 }
  const alarms = [...down].sort((a, b) => (impact.each.get(b.id) ?? 0) - (impact.each.get(a.id) ?? 0) || (live[a.id]?.since ?? 0) - (live[b.id]?.since ?? 0))

  const hours = stats?.hours ?? []
  const tot = hours.reduce((s, h) => ({ n: s.n + h.n, up: s.up + h.up }), { n: 0, up: 0 })
  const rtts = hours.filter((h) => h.avg !== null)
  const avgRtt = rtts.length ? rtts.reduce((s, h) => s + h.avg!, 0) / rtts.length : null

  const perBuilding = data.buildings.map((b) => {
    const ds = devs.filter((d) => d.building === b.id)
    const u = ds.map((d) => stats?.devices[d.id]?.up24).filter((v): v is number => v !== null && v !== undefined)
    return { b, n: ds.length, up: ds.filter((d) => stOf(d) === 'up').length, down: ds.filter((d) => stOf(d) === 'down').length, avail: u.length ? u.reduce((s, v) => s + v, 0) / u.length : null }
  }).filter((r) => r.n).sort((a, b) => b.down - a.down || a.b.name.localeCompare(b.b.name))

  const cls = useMemo(() => classifyTopology(devs.map((d) => ({ id: d.id, name: d.name, tier: TIER[d.type] })), links.map((l) => ({ id: l.id, a: l.a, b: l.b }))), [devs, links])
  const nameOf = (id: string) => devs.find((d) => d.id === id)?.name ?? id
  const patterns = cls.patterns.map((p) => ({ p, h: patternHealth(p, data.links, (id) => { const d = devs.find((x) => x.id === id); return !!d && stOf(d) === 'up' }) }))
    .sort((a, b) => ['down', 'split', 'degraded', 'ok'].indexOf(a.h.health) - ['down', 'split', 'degraded', 'ok'].indexOf(b.h.health))
  const describe = (p: Pattern) => (p.kind === 'star' ? `hub ${nameOf(p.hub!)} · ${p.members.length - 1} cabang` : `${p.members.length} perangkat · ${p.members.slice(0, 4).map(nameOf).join(', ')}${p.members.length > 4 ? ', …' : ''}`)

  // LibreNMS (bila dikonfigurasi di server): alert aktif, port, uptime, tautan, dan pencocokan perangkat
  const L = lnms?.enabled ? lnms : null
  const lAlerts = L ? [...L.alerts].sort((a, b) => ['critical', 'warning', 'ok'].indexOf(a.severity) - ['critical', 'warning', 'ok'].indexOf(b.severity) || b.timestamp.localeCompare(a.timestamp)) : []
  const lMatched = L ? Object.keys(L.devices).length : 0

  const ql = q.trim().toLowerCase()
  const rows = devs.filter((d) => (fSt === 'all' || stOf(d) === fSt) && (fType === 'all' || d.type === fType) && (!ql || `${d.name} ${d.ip} ${d.mac ?? ''} ${d.model ?? ''} ${where(d)}`.toLowerCase().includes(ql)))
    .sort((a, b) => ['down', 'up', 'none'].indexOf(stOf(a)) - ['down', 'up', 'none'].indexOf(stOf(b)) || a.name.localeCompare(b.name))

  return (
    <div className="absolute inset-0 z-5 overflow-y-auto bg-slate-50 px-4 pt-16 pb-16 text-slate-800">
      <div className="mx-auto max-w-7xl space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">Monitoring jaringan</h1>
            <p className="text-xs text-slate-500">
              Sumber status: {SOURCE_NAME[source]}{seen && source !== 'server' ? `, data terakhir ${fmtAgo(seen)} lalu` : ''}{L ? <> · <a href={L.url} target="_blank" rel="noreferrer" className="font-medium text-primary-700 hover:underline">buka LibreNMS ↗</a></> : ''} · diperbarui tiap 10 dtk (status) dan 30 dtk (statistik)
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            {(!ok || err) && <span className="rounded-md bg-red-50 px-2 py-1 font-medium text-red-800">▼ Server pemantau tidak merespons</span>}
            <a href="/account" className="font-medium text-primary-700 hover:underline">Akun</a>
            {isAdmin && <a href="/admin" className="font-medium text-primary-700 hover:underline">Pengguna</a>}
            <a href="/logout" className="font-medium text-primary-700 hover:underline">Keluar</a>
          </div>
        </header>
        {stale && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">⚠ {source === 'librenms' ? 'LibreNMS tidak bisa diakses' : 'Probe kampus tidak melapor'}{seen ? ` sejak ${fmtAgo(seen)} lalu` : ''}. Status live tidak diketahui; yang tampil adalah status manual.</p>}
        {L?.error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">▼ Gagal mengambil data LibreNMS: {L.error}</p>}

        <section className="grid gap-4 lg:grid-cols-3" aria-label="Ringkasan">
          <div className={cx(card, 'flex flex-col justify-between gap-4 p-5')}>
            <div>
              <div className="text-xs font-medium text-slate-500">Kondisi jaringan</div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className={cx('text-5xl leading-none font-semibold tabular-nums', down.length ? 'text-red-600' : 'text-emerald-600')}>{down.length || up.length}</span>
                <span className="text-sm text-slate-600">{down.length ? 'alarm aktif' : 'perangkat UP, tidak ada alarm'}</span>
              </div>
              {down.length > 0 && <p className="mt-1.5 text-xs text-slate-500">{impact.all} perangkat lain ikut terputus</p>}
            </div>
            <div>
              <div className="flex h-2 overflow-hidden rounded-full bg-slate-200" role="img" aria-label={`${up.length} UP, ${down.length} DOWN, ${none} tidak dipantau dari ${devs.length} perangkat`}>
                <span className="bg-emerald-500" style={{ width: `${devs.length ? (up.length / devs.length) * 100 : 0}%` }} />
                <span className="bg-red-500" style={{ width: `${devs.length ? (down.length / devs.length) * 100 : 0}%` }} />
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                <span><span className="mr-1.5 inline-block size-2 rounded-full bg-emerald-500" />{up.length} UP{devs.length ? ` (${pct(up.length / devs.length)})` : ''}</span>
                <span><span className="mr-1.5 inline-block size-2 rounded-full bg-red-500" />{down.length} DOWN</span>
                {none > 0 && <span><span className="mr-1.5 inline-block size-2 rounded-full bg-slate-300" />{none} tidak dipantau</span>}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-200 shadow-xs ring-1 ring-slate-200 lg:col-span-2 [&>:last-child:nth-child(odd)]:col-span-2">
            <Tile label="Perangkat" value={String(devs.length)} sub={`${devs.length - none} dipantau`} />
            <Tile label="Availability 24 jam" value={pct(tot.n ? tot.up / tot.n : null)} tone={!tot.n ? undefined : tot.up / tot.n < 0.9 ? 'bad' : tot.up / tot.n < 0.99 ? 'warn' : undefined} sub="semua hasil ping" />
            <Tile label="RTT rata-rata 24 jam" value={ms(avgRtt)} />
            <Tile label="Tidak dipantau" value={String(none)} sub={L ? 'tidak cocok dengan LibreNMS' : 'tanpa IP valid / belum di-ping'} />
            {L && <Tile label="Alert LibreNMS" value={String(lAlerts.length)} tone={lAlerts.some((a) => a.severity === 'critical') ? 'bad' : lAlerts.length ? 'warn' : undefined} sub={`${lAlerts.filter((a) => a.severity === 'critical').length} critical`} />}
          </div>
        </section>

        <div className="grid items-start gap-4 lg:grid-cols-5">
          <section className={cx(card, 'lg:col-span-3')} aria-label="Alarm aktif">
            <h2 className={h2}>Alarm aktif ({alarms.length})</h2>
            {!alarms.length && <p className="text-sm text-slate-500">▲ Semua perangkat yang dipantau UP.</p>}
            {alarms.length > 0 && (
              <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm">
                <thead><tr className="text-left text-xs text-slate-500"><th className="pb-2 font-medium">Perangkat</th><th className="pb-2 font-medium">Lokasi</th><th className="pb-2 text-right font-medium">Dampak</th><th className="pb-2 text-right font-medium">Sejak</th><th className="pb-2"><span className="sr-only">Aksi</span></th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {alarms.slice(0, 12).map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="py-2 pr-3"><span className="flex items-center gap-2"><span className="size-2 flex-none rounded-full bg-red-500" aria-hidden="true" /><span className="font-semibold text-slate-900">{d.name}</span><span className="text-xs text-slate-500">{TYPE_LABEL[d.type]}</span></span><span className="ml-4 block font-mono text-xs text-slate-500">{d.ip || 'tanpa IP'}</span></td>
                      <td className="py-2 pr-3 text-xs text-slate-600">{where(d)}</td>
                      <td className="py-2 pr-3 text-right">{(impact.each.get(d.id) ?? 0) > 0 ? <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-700 tabular-nums">{impact.each.get(d.id)} perangkat</span> : <span className="text-xs text-slate-400">–</span>}</td>
                      <td className="py-2 pr-3 text-right text-xs whitespace-nowrap text-slate-600 tabular-nums">{live[d.id] ? fmtAgo(live[d.id].since) : 'manual'}</td>
                      <td className="py-2 text-right"><button className="cursor-pointer text-xs font-medium text-primary-700 hover:underline" onClick={() => open(d)}>Lihat di peta</button></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
            {alarms.length > 12 && <p className="mt-1 text-xs text-slate-500">+{alarms.length - 12} lainnya di tabel perangkat.</p>}
          </section>
          <section className={cx(card, 'lg:col-span-2')} aria-label="Availability 24 jam">
            <h2 className={h2}>Availability per jam · 24 jam</h2>
            <AvailabilityChart hours={hours} />
          </section>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <section className={card} aria-label="Per gedung">
            <h2 className={h2}>Per gedung</h2>
            <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="pb-2 font-medium">Gedung</th><th className="pb-2 text-right font-medium">Perangkat</th><th className="pb-2 text-right font-medium">UP</th><th className="pb-2 text-right font-medium">DOWN</th><th className="pb-2 text-right font-medium">Avail. 24 jam</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {perBuilding.map((r) => (
                  <tr key={r.b.id}>
                    <td className="py-1.5 font-medium text-slate-900">{r.b.name}</td>
                    <td className="py-1.5 text-right tabular-nums">{r.n}</td>
                    <td className="py-1.5 text-right tabular-nums">{r.up}</td>
                    <td className={cx('py-1.5 text-right tabular-nums', r.down && 'font-semibold text-red-700')}>{r.down ? `▼ ${r.down}` : 0}</td>
                    <td className="py-1.5 text-right tabular-nums">{pct(r.avail)}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </section>
          <section className={card} aria-label="Pola topologi">
            <h2 className={h2}>Topologi: {cls.overall}</h2>
            {!patterns.length && <p className="text-sm text-slate-500">Belum ada pola (tambahkan kabel di mode edit).</p>}
            <ul className="divide-y divide-slate-100">
              {patterns.map(({ p, h }) => (
                <li key={p.id} className="flex items-center gap-3 py-1.5 text-sm">
                  <span className="w-28 flex-none font-medium text-slate-900">{KIND_NAME[p.kind]}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{describe(p)}</span>
                  <span className={cx('flex-none rounded-md px-1.5 py-0.5 text-xs font-medium', HEALTH_CLS[h.health])}>{HEALTH_TEXT[h.health]}{h.detail ? ` · ${h.detail}` : ''}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {L && (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <section className={card} aria-label="Alert LibreNMS">
              <h2 className={h2}>Alert LibreNMS ({lAlerts.length}) <a href={`${L.url}/alerts`} target="_blank" rel="noreferrer" className="ml-1 text-xs font-medium text-primary-700 hover:underline">semua ↗</a></h2>
              {!lAlerts.length && <p className="text-sm text-slate-500">✔ Tidak ada alert aktif.</p>}
              <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                {lAlerts.map((a) => {
                  const d = a.netmap ? devs.find((x) => x.id === a.netmap) : undefined
                  return (
                    <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                      <span className={cx('rounded-md px-1.5 py-0.5 text-xs font-semibold', SEV_CLS[a.severity] ?? SEV_CLS.critical)}>{SEV_ICON[a.severity] ?? '✖'} {a.severity}</span>
                      <span className="min-w-0 flex-1"><b className="font-medium text-slate-900">{a.name}</b> <span className="text-xs text-slate-500">· {d?.name ?? a.hostname}{d ? '' : ' (tidak ada di peta)'}</span></span>
                      <span className="text-xs text-slate-500 tabular-nums">{a.timestamp}</span>
                      {d && <button className="cursor-pointer text-xs font-medium text-primary-700 hover:underline" onClick={() => open(d)}>Peta</button>}
                    </li>
                  )
                })}
              </ul>
            </section>
            <section className={card} aria-label="Pencocokan LibreNMS">
              <h2 className={h2}>Pencocokan LibreNMS · {lMatched} dari {devs.length} perangkat peta</h2>
              <p className="mb-2 text-xs text-slate-500">Dicocokkan lewat kolom "LibreNMS" di editor perangkat, lalu IP, lalu nama (sysName/hostname).</p>
              {L.unmatchedLnms.length > 0 && <>
                <h3 className="mt-2 mb-1 text-xs font-semibold text-slate-700">Ada di LibreNMS, belum ada di peta ({L.unmatchedLnms.length})</h3>
                <ul className="max-h-36 divide-y divide-slate-100 overflow-y-auto text-xs">{L.unmatchedLnms.map((d) => <li key={d.device_id} className="flex gap-2 py-1"><span className={d.up ? 'text-emerald-700' : 'text-red-700'}>{d.up ? '▲' : '▼'}</span><b className="font-medium">{d.sysName || d.hostname}</b><span className="text-slate-500">{d.ip ?? d.hostname}{d.os ? ` · ${d.os}` : ''}</span></li>)}</ul>
              </>}
              {L.unmatchedNet.length > 0 && <>
                <h3 className="mt-3 mb-1 text-xs font-semibold text-slate-700">Ada di peta, tidak ditemukan di LibreNMS ({L.unmatchedNet.length})</h3>
                <ul className="max-h-36 divide-y divide-slate-100 overflow-y-auto text-xs">{L.unmatchedNet.map((id) => { const d = devs.find((x) => x.id === id); return d ? <li key={id} className="flex gap-2 py-1"><b className="font-medium">{d.name}</b><span className="text-slate-500">{d.ip || 'tanpa IP'}</span></li> : null })}</ul>
              </>}
              {!L.unmatchedLnms.length && !L.unmatchedNet.length && <p className="text-sm text-slate-500">✔ Semua perangkat cocok.</p>}
            </section>
          </div>
        )}

        <section className={card} aria-label="Perangkat">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-sm font-semibold text-slate-900">Perangkat ({rows.length})</h2>
            <input className={cx(input, 'w-56')} type="search" placeholder="Cari nama, IP, MAC, lokasi…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cari perangkat" />
            <select className={cx(selectCls, 'w-auto')} value={fSt} onChange={(e) => setFSt(e.target.value as 'all' | St)} aria-label="Filter status"><option value="all">Semua status</option><option value="down">DOWN</option><option value="up">UP</option><option value="none">Tidak dipantau</option></select>
            <select className={cx(selectCls, 'w-auto')} value={fType} onChange={(e) => setFType(e.target.value as 'all' | DeviceType)} aria-label="Filter jenis"><option value="all">Semua jenis</option>{(Object.keys(TYPE_LABEL) as DeviceType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select>
          </div>
          <div className="overflow-x-auto">
            <table className={cx('w-full text-sm', L ? 'min-w-[1100px]' : 'min-w-[820px]')}>
              <thead><tr className="text-left text-xs text-slate-500">
                <th className="pb-2 font-medium">Status</th><th className="pb-2 font-medium">Perangkat</th><th className="pb-2 font-medium">IP</th><th className="pb-2 font-medium">Lokasi</th>
                <th className="pb-2 text-right font-medium">RTT</th><th className="pb-2 font-medium">RTT 24 jam</th><th className="pb-2 text-right font-medium">Uptime 24 jam</th><th className="pb-2 text-right font-medium">7 hari</th><th className="pb-2 text-right font-medium">Status sejak</th>{L && <><th className="pb-2 pl-3 text-right font-medium">Port</th><th className="pb-2 text-right font-medium">Trafik</th><th className="pb-2 text-right font-medium">Uptime</th><th className="pb-2" /></>}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((d) => {
                  const st = stOf(d), l = live[d.id], s = stats?.devices[d.id]
                  return (
                    <tr key={d.id} className="cursor-pointer hover:bg-slate-50" onClick={() => open(d)} title="Buka di peta">
                      <td className={cx('py-1.5 pr-2 text-xs font-semibold whitespace-nowrap', ST_CLS[st])}>{ST_ICON[st]} {ST_TEXT[st]}{d.sim ? ' (manual)' : ''}</td>
                      <td className="py-1.5 pr-2"><b className="font-medium text-slate-900">{d.name}</b> <span className="text-xs text-slate-500">{TYPE_LABEL[d.type]}</span></td>
                      <td className="py-1.5 pr-2 font-mono text-xs">{d.ip || '–'}</td>
                      <td className="max-w-56 truncate py-1.5 pr-2 text-xs text-slate-600">{where(d)}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{st === 'up' ? ms(l?.rtt) : '–'}</td>
                      <td className="py-1.5 pr-2"><Spark series={s?.series} now={stats?.now ?? 0} /></td>
                      <td className={cx('py-1.5 pr-2 text-right tabular-nums', s?.up24 !== null && s?.up24 !== undefined && s.up24 < 0.99 && 'font-semibold text-amber-700')}>{pct(s?.up24)}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{pct(s?.up7)}</td>
                      <td className="py-1.5 text-right text-xs whitespace-nowrap text-slate-600">{l ? fmtAgo(l.since) : '–'}</td>
                      {L && (() => {
                        const x = L.devices[d.id], pt = x?.ports
                        return <>
                          <td className={cx('py-1.5 pl-3 text-right text-xs whitespace-nowrap tabular-nums', pt?.down ? 'font-semibold text-red-700' : 'text-slate-600')} title={pt?.down ? `Port DOWN: ${pt.downNames.join(', ')}` : undefined}>{pt ? `${pt.up}/${pt.total}${pt.down ? ` · ▼${pt.down}` : ''}` : '–'}</td>
                          <td className="py-1.5 text-right text-xs whitespace-nowrap text-slate-600 tabular-nums">{pt ? `↓${bps(pt.inBps)} ↑${bps(pt.outBps)}` : '–'}</td>
                          <td className="py-1.5 text-right text-xs whitespace-nowrap text-slate-600" title={x ? [x.hardware, x.os].filter(Boolean).join(' · ') : undefined}>{x ? dur(x.uptime) : '–'}</td>
                          <td className="py-1.5 pl-2 text-right">{x && <a href={x.url} target="_blank" rel="noreferrer" className="text-xs font-medium text-primary-700 hover:underline" onClick={(e) => e.stopPropagation()}>LibreNMS ↗</a>}</td>
                        </>
                      })()}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className={card} aria-label="Kejadian">
          <h2 className={h2}>Kejadian terbaru</h2>
          {!events.length && <p className="text-sm text-slate-500">Belum ada perubahan status.</p>}
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto text-sm">
            {[...events].reverse().slice(0, 100).map((e, i) => {
              const d = devs.find((x) => x.id === e.id)
              return (
                <li key={`${e.t}-${e.id}-${i}`} className="flex items-center gap-3 py-1.5">
                  <span className="w-28 flex-none text-xs text-slate-500 tabular-nums">{TIME.format(e.t)}</span>
                  <span className={cx('w-16 flex-none text-xs font-semibold', e.status === 'up' ? 'text-emerald-700' : 'text-red-700')}>{e.status === 'up' ? '▲ UP' : '▼ DOWN'}</span>
                  <span className="min-w-0 flex-1 truncate">{e.name}{d ? <span className="text-xs text-slate-500"> · {bName(d.building)}</span> : ''}</span>
                  {d && <button className="flex-none cursor-pointer text-xs font-medium text-primary-700 hover:underline" onClick={() => open(d)}>Peta</button>}
                </li>
              )
            })}
          </ul>
        </section>
      </div>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Download, Ellipsis, Search } from 'lucide-react'
import type { Data } from '../dataStore'
import { buildGraph, impactOf } from '../analysis'
import { SOURCE_NAME, effStatus, fmtAgo, librenms as fetchLnms, nms as fetchNms, useLive, useLiveDevices, useLiveFull, type HourPoint, type Lnms, type Nms, type St } from '../live'
import { useMe } from '../collab'
import { exportEventsCsv, exportXlsx } from '../report'
import { useMapStore } from '../store'
import ThemeToggle from './ThemeToggle'
import { toast } from './ui/Toast'
import { KIND_NAME, classifyTopology, patternHealth, type Health, type Pattern } from '../topology/classify'
import type { DeviceProps, DeviceType } from '../types'
import { cx } from '../ui'

// Dashboard monitoring (NMS), mengikuti desain Figma "Formwork Dashboard" (NetTwin / Desktop 1440 / Light).
// Semua angka berasal dari /api/status (status terkini, kejadian) dan /api/nms (agregat per jam di SQLite).
const TYPE_LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'AP', server: 'Server' }
const TIER: Record<DeviceType, number> = { router: 0, switch: 1, server: 1, ap: 2 }
const ST_TEXT: Record<St, string> = { up: 'Online', down: 'Down', none: 'Tidak dipantau' }
const ST_DOT: Record<St, string> = { up: 'bg-dash-success', down: 'bg-dash-error', none: 'bg-dash-neutral' }
const HEALTH_TEXT: Record<Health, string> = { ok: 'Normal', degraded: 'Sebagian down', split: 'Terputus', down: 'Mati', unknown: 'Tidak dipantau' }
const HEALTH_CLS: Record<Health, string> = { ok: 'bg-dash-success/10 text-dash-success', degraded: 'bg-dash-warning/10 text-dash-warning', split: 'bg-dash-error/10 text-dash-error', down: 'bg-dash-error/15 text-dash-error', unknown: 'bg-dash-neutral/10 text-dash-neutral' }
const SEV_CLS: Record<string, string> = { critical: 'bg-dash-error/10 text-dash-error', warning: 'bg-dash-warning/10 text-dash-warning', ok: 'bg-dash-success/10 text-dash-success' }
// Severity di luar daftar ini (mis. 'info') diurutkan paling akhir dan bergaya netral, bukan dianggap critical
const SEV_RANK = (s: string) => { const i = ['critical', 'warning', 'ok'].indexOf(s); return i < 0 ? 3 : i }
const SEV_NEUTRAL = 'bg-dash-neutral/10 text-dash-neutral'
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${(v * 100).toFixed(v >= 0.9995 ? 0 : 1).replace('.', ',')}%`)
const ms = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${(v < 10 ? v.toFixed(1) : String(Math.round(v))).replace('.', ',')} ms`)
const hhmm = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
const dur = (sec: number | null) => { if (sec === null) return '–'; const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600); return d ? `${d} hari ${h} jam` : h ? `${h} jam ${Math.floor((sec % 3600) / 60)} mnt` : `${Math.floor(sec / 60)} mnt` }
const bps = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(1)} Gb/s` : v >= 1e6 ? `${(v / 1e6).toFixed(1)} Mb/s` : v >= 1e3 ? `${(v / 1e3).toFixed(0)} kb/s` : `${Math.round(v)} b/s`)
const PAGE = 8

// Kartu: bg, garis 1px, radius 14, padding 20 (token Figma)
const card = 'min-w-0 rounded-[14px] border border-dash-border bg-dash-bg p-5'
const title = 'text-[15px] leading-[22px] font-semibold text-dash-fg'
const sub = 'text-[13px] leading-5 text-dash-muted'
const btnOutline = 'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dash-border bg-dash-bg px-3 text-[13px] leading-5 font-semibold text-dash-fg transition-colors hover:bg-dash-surface disabled:cursor-default disabled:opacity-50'

function CardHead({ heading, note, meta }: { heading: string; note?: string; meta?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><h2 className={title}>{heading}</h2>{note && <p className={sub}>{note}</p>}</div>
      {meta && <div className="flex-none text-[13px] leading-5 text-dash-muted">{meta}</div>}
    </div>
  )
}

// Sparkline 72x28 di samping angka KPI: garis 1,5px dan titik di ujung
function Spark({ values, color = 'var(--color-dash-accent)' }: { values: (number | null)[]; color?: string }) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null)
  if (pts.length < 2) return <div className="h-7 w-[72px] flex-none" />
  const W = 72, H = 28, lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1])), span = hi - lo || 1
  const xy = pts.map(([i, v]) => [(i / (values.length - 1)) * (W - 4) + 1, H - 4 - ((v - lo) / span) * (H - 8)])
  const last = xy[xy.length - 1]
  return (
    <svg width={W} height={H} className="flex-none" aria-hidden="true">
      <polyline points={xy.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.5} fill={color} />
    </svg>
  )
}

function Stat({ label, value, note, noteCls, spark, tone }: { label: string; value: string; note?: string; noteCls?: string; spark?: React.ReactNode; tone?: 'bad' }) {
  return (
    <div className="flex min-w-0 items-end justify-between gap-3 border-r border-b border-dash-border p-4 last:border-r-0 max-lg:odd:border-r max-lg:even:border-r-0 lg:border-b-0">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[13px] leading-5 text-dash-muted">{label}</span>
        <span className={cx('text-[26px] leading-8 font-bold tabular-nums', tone === 'bad' ? 'text-dash-error' : 'text-dash-fg')}>{value}</span>
        {note && <span className={cx('text-xs leading-4', noteCls ?? 'text-dash-subtle')}>{note}</span>}
      </div>
      {spark && <div className="max-sm:hidden">{spark}</div>}
    </div>
  )
}

// Grafik per jam (24 titik): area tipis di bawah garis, sumbu Y mulai dari 0, label langsung di ujung, tooltip saat hover
function HourChart({ hours, mode }: { hours: HourPoint[]; mode: 'avail' | 'rtt' }) {
  const [hot, setHot] = useState<number | null>(null)
  const W = 720, H = 250, L = 44, R = 78, T = 12, B = 26
  const val = (p: HourPoint) => (mode === 'avail' ? (p.n ? p.up / p.n : null) : p.avg)
  const vs = hours.map(val)
  const max = mode === 'avail' ? 1 : Math.max(10, Math.ceil(Math.max(0, ...vs.filter((v): v is number => v !== null)) / 5) * 5)
  const x = (i: number) => L + (i / Math.max(1, hours.length - 1)) * (W - L - R)
  const y = (v: number) => T + (1 - v / max) * (H - T - B)
  const ticks = mode === 'avail' ? [0, 0.25, 0.5, 0.75, 1] : [0, max / 2, max]
  const fmt = (v: number) => (mode === 'avail' ? `${Math.round(v * 100)}%` : `${Math.round(v)}`)
  const seg: [number, number][][] = []
  vs.forEach((v, i) => { if (v === null) { seg.push([]); return } if (!seg.length) seg.push([]); seg[seg.length - 1].push([x(i), y(v)]) })
  let lastI = -1
  vs.forEach((v, i) => { if (v !== null) lastI = i })
  const color = 'var(--color-dash-accent)'
  const h = hot === null ? null : hours[hot]
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={mode === 'avail' ? 'Availability jaringan per jam, 24 jam terakhir' : 'Rata-rata latensi per jam, 24 jam terakhir'} onMouseLeave={() => setHot(null)}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--color-dash-border)" strokeWidth={1} /><text x={L - 8} y={y(t) + 3.5} textAnchor="end" fontSize={11} fill="var(--color-dash-subtle)">{fmt(t)}</text></g>)}
        {seg.filter((s) => s.length > 1).map((s, k) => (
          <g key={k}>
            <path d={`M${s[0][0]},${y(0)}L${s.map((p) => p.join(',')).join('L')}L${s[s.length - 1][0]},${y(0)}Z`} fill={color} fillOpacity={0.08} />
            <path d={`M${s.map((p) => p.join(',')).join('L')}`} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
          </g>
        ))}
        {hours.map((p, i) => (i % 2 === 0 ? <text key={p.t} x={x(i)} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--color-dash-subtle)">{String(new Date(p.t).getHours()).padStart(2, '0')}</text> : null))}
        {lastI >= 0 && <><circle cx={x(lastI)} cy={y(vs[lastI]!)} r={3} fill="var(--color-dash-bg)" stroke={color} strokeWidth={1.5} /><text x={x(lastI) + 9} y={y(vs[lastI]!) + 4} fontSize={12} fill="var(--color-dash-fg)">{mode === 'avail' ? pct(vs[lastI]) : ms(vs[lastI])}</text></>}
        {hot !== null && vs[hot] !== null && <line x1={x(hot)} x2={x(hot)} y1={T} y2={H - B} stroke="var(--color-dash-border-strong)" strokeWidth={1} strokeDasharray="3 3" />}
        {hours.map((p, i) => <rect key={p.t} x={x(i) - (W - L - R) / hours.length / 2} y={T} width={(W - L - R) / hours.length} height={H - T - B} fill="transparent" onMouseEnter={() => setHot(i)} />)}
      </svg>
      {h && hot !== null && (
        <div className="pointer-events-none absolute top-0 rounded-lg border border-dash-border bg-dash-bg px-2.5 py-1.5 text-xs leading-4 whitespace-nowrap shadow-md" style={x(hot) / W > 0.55 ? { right: `${100 - (x(hot) / W) * 100 + 1}%` } : { left: `${(x(hot) / W) * 100 + 1}%` }}>
          <div className="font-semibold text-dash-fg">{hhmm(h.t)}</div>
          <div className="text-dash-muted">{h.n ? `${pct(h.up / h.n)} UP` : 'tanpa data'}{h.avg !== null ? `, RTT ${ms(h.avg)}` : ''}</div>
        </div>
      )}
      {!hours.some((p) => p.n) && <p className="absolute inset-0 flex items-center justify-center text-xs text-dash-subtle">Belum ada data pemantauan 24 jam terakhir.</p>}
    </div>
  )
}

export default function Monitoring({ data }: { data: Data }) {
  const live = useLiveDevices()
  const liveFull = useLiveFull() // RTT berubah tiap poll; `live` (stable) hanya berganti saat status berubah
  const enabled = useLive((s) => s.enabled)
  const isAdmin = useMe((s) => s.role === 'admin')
  const events = useLive((s) => s.events)
  const source = useLive((s) => s.source)
  const stale = useLive((s) => s.stale)
  const seen = useLive((s) => s.seen)
  const ok = useLive((s) => s.ok)
  const select = useMapStore((s) => s.select)
  const setView = useMapStore((s) => s.setView)
  const setBuilding = useMapStore((s) => s.setBuilding)
  const [stats, setStats] = useState<Nms | null>(null)
  const [lnms, setLnms] = useState<Lnms | null>(null)
  const [err, setErr] = useState(false)
  const [lErr, setLErr] = useState(false)
  const [q, setQ] = useState('')
  const [fSt, setFSt] = useState<'all' | St>('all')
  const [page, setPage] = useState(0)
  const [mode, setMode] = useState<'avail' | 'rtt'>('avail')
  const [busy, setBusy] = useState(false)
  const tableRef = useRef<HTMLElement>(null)

  useEffect(() => {
    let on = true
    const load = () => {
      if (document.hidden) return
      fetchNms().then((s) => { if (on) { setStats(s); setErr(false) } }, () => { if (on) setErr(true) })
      fetchLnms().then((x) => { if (on) { setLnms(x); setLErr(false) } }, () => { if (on) setLErr(true) })
    }
    load()
    const t = setInterval(load, 30_000)
    return () => { on = false; clearInterval(t) }
  }, [])

  const { devices: devFc, links } = data
  const devs = useMemo(() => devFc.features.map((f) => f.properties), [devFc])
  const stOf = (d: DeviceProps) => effStatus(d, live)
  const bName = (id: string) => data.buildings.find((b) => b.id === id)?.name ?? id
  const where = (d: DeviceProps) => { const b = data.buildings.find((x) => x.id === d.building); return `${b?.name ?? '?'}, ${b?.floors.find((f) => f.level === d.level)?.name.trim() ?? d.level + 1}${d.room ? `, ${d.room}` : ''}` }
  const open = (d: DeviceProps) => { select(d.id, d.level, d.building); setView('peta') }

  const g = useMemo(() => buildGraph(devFc, links), [devFc, links])
  const { down, up, none, impact, alarms } = useMemo(() => {
    const downList = devs.filter((d) => effStatus(d, live) === 'down')
    const upList = devs.filter((d) => effStatus(d, live) === 'up')
    const ids = downList.map((d) => d.id)
    const imp = {
      each: new Map(ids.map((id) => [id, impactOf(g, devFc, [id]).affected.length])),
      all: ids.length ? impactOf(g, devFc, ids).affected.filter((x) => !ids.includes(x)).length : 0,
    }
    const sortedAlarms = [...downList].sort((a, b) => (imp.each.get(b.id) ?? 0) - (imp.each.get(a.id) ?? 0) || (live[a.id]?.since ?? 0) - (live[b.id]?.since ?? 0))
    return { down: downList, up: upList, none: devs.length - upList.length - downList.length, impact: imp, alarms: sortedAlarms }
  }, [devs, live, g, devFc])

  const hours = stats?.hours ?? []
  const tot = hours.reduce((s, h) => ({ n: s.n + h.n, up: s.up + h.up }), { n: 0, up: 0 })
  // rata-rata berbobot jumlah sampel (n) per jam
  const rtts = hours.filter((h) => h.avg !== null && h.n > 0)
  const rttN = rtts.reduce((s, h) => s + h.n, 0)
  const avgRtt = rttN ? rtts.reduce((s, h) => s + h.avg! * h.n, 0) / rttN : null
  const availSeries = hours.map((h) => (h.n ? h.up / h.n : null))
  const downSeries = hours.map((h) => (h.n ? (h.n - h.up) / h.n : null))
  const worst = hours.reduce<HourPoint | null>((a, h) => (h.n && (!a || h.up / h.n < a.up / a.n) ? h : a), null)
  const peakRtt = hours.reduce<HourPoint | null>((a, h) => (h.avg !== null && (!a || h.avg > a.avg!) ? h : a), null)

  const perBuilding = data.buildings.map((b) => {
    const ds = devs.filter((d) => d.building === b.id)
    return { b, n: ds.length, up: ds.filter((d) => stOf(d) === 'up').length, down: ds.filter((d) => stOf(d) === 'down').length }
  }).filter((r) => r.n).sort((a, b) => b.down - a.down || a.b.name.localeCompare(b.b.name))

  const cls = useMemo(() => classifyTopology(devs.map((d) => ({ id: d.id, name: d.name, tier: TIER[d.type] })), links.map((l) => ({ id: l.id, a: l.a, b: l.b }))), [devs, links])
  const nameOf = (id: string) => devs.find((d) => d.id === id)?.name ?? id
  const patterns = cls.patterns.map((p) => ({ p, h: patternHealth(p, data.links, (id) => { const d = devs.find((x) => x.id === id); return d ? stOf(d) : 'none' }) }))
    .sort((a, b) => ['down', 'split', 'degraded', 'unknown', 'ok'].indexOf(a.h.health) - ['down', 'split', 'degraded', 'unknown', 'ok'].indexOf(b.h.health))
  const describe = (p: Pattern) => (p.kind === 'star' ? `hub ${nameOf(p.hub!)}, ${p.members.length - 1} cabang` : `${p.members.length} perangkat: ${p.members.slice(0, 4).map(nameOf).join(', ')}${p.members.length > 4 ? ', …' : ''}`)

  // LibreNMS (bila dikonfigurasi di server): alert aktif, port, uptime, tautan, dan pencocokan perangkat
  const L = lnms?.enabled ? lnms : null
  const lAlerts = L ? [...L.alerts].sort((a, b) => SEV_RANK(a.severity) - SEV_RANK(b.severity) || b.timestamp.localeCompare(a.timestamp)) : []
  const lMatched = L ? Object.keys(L.devices).length : 0

  const ql = q.trim().toLowerCase()
  const rows = devs.filter((d) => (fSt === 'all' || stOf(d) === fSt) && (!ql || `${d.name} ${d.ip} ${d.mac ?? ''} ${d.model ?? ''} ${where(d)}`.toLowerCase().includes(ql)))
    .sort((a, b) => ['down', 'up', 'none'].indexOf(stOf(a)) - ['down', 'up', 'none'].indexOf(stOf(b)) || a.name.localeCompare(b.name))
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), cur = Math.min(page, pages - 1)
  const shown = rows.slice(cur * PAGE, cur * PAGE + PAGE)

  const live_ = !enabled ? { t: 'Ping dimatikan', c: 'bg-dash-neutral/10 text-dash-neutral', d: 'bg-dash-neutral' } : !ok || err ? { t: 'Terputus', c: 'bg-dash-error/10 text-dash-error', d: 'bg-dash-error' } : stale ? { t: 'Data lama', c: 'bg-dash-warning/10 text-dash-warning', d: 'bg-dash-warning' } : { t: 'Live', c: 'bg-dash-success/10 text-dash-success', d: 'bg-dash-success' }
  const showDown = () => { setFSt('down'); setPage(0); tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }

  return (
    <div className="absolute inset-0 z-5 overflow-y-auto bg-dash-bg pt-16 font-dash text-[13px] leading-5 font-medium text-dash-fg lg:pt-12">
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-dash-border px-6 py-2">
        <nav aria-label="Lokasi halaman" className="flex items-center gap-2 text-dash-muted">
          <span>Jaringan kampus</span><ChevronRight className="size-3.5" aria-hidden="true" /><span className="font-semibold text-dash-fg">Ringkasan</span>
        </nav>
        <div className="flex items-center gap-2">
          <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs leading-4 font-semibold', live_.c)} role="status"><span className={cx('size-1.5 rounded-full', live_.d)} />{live_.t}</span>
          <button type="button" className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-dash-fg px-3 text-[13px] leading-5 font-semibold text-dash-bg transition-opacity hover:opacity-90 disabled:opacity-50" disabled={busy} onClick={() => { setBusy(true); exportXlsx(data, live).then(() => toast.success('Laporan Excel berhasil diunduh.')).catch(() => toast.error('Gagal mengekspor laporan Excel.')).finally(() => setBusy(false)) }}>
            <Download className="size-4" aria-hidden="true" />{busy ? 'Menyiapkan…' : 'Ekspor Excel'}
          </button>
          <ThemeToggle className="flex size-8 cursor-pointer items-center justify-center rounded-lg border border-dash-border text-dash-fg hover:bg-dash-surface" />
          <details className="relative">
            <summary className="flex size-8 cursor-pointer list-none items-center justify-center rounded-lg border border-dash-border text-dash-fg hover:bg-dash-surface [&::-webkit-details-marker]:hidden" aria-label="Menu lainnya"><Ellipsis className="size-4" /></summary>
            <div className="absolute right-0 z-10 mt-1.5 flex w-44 flex-col rounded-[10px] border border-dash-border bg-dash-bg p-1 shadow-lg">
              <a href="/account" className="rounded-md px-2.5 py-1.5 hover:bg-dash-surface">Akun</a>
              {isAdmin && <a href="/admin" className="rounded-md px-2.5 py-1.5 hover:bg-dash-surface">Pengguna</a>}
              <a href="/logout" className="rounded-md px-2.5 py-1.5 hover:bg-dash-surface">Keluar</a>
            </div>
          </details>
        </div>
      </header>

      <div className="flex flex-col gap-4 p-6">
        {(stale || L?.error || L?.stale || lErr) && (
          <p className="rounded-[10px] border border-dash-warning/30 bg-dash-warning/10 px-3 py-2 text-dash-warning" role="alert">
            {L?.error ? `Gagal mengambil data LibreNMS: ${L.error}` : stale ? `${source === 'librenms' ? 'LibreNMS tidak bisa diakses' : 'Probe kampus tidak melapor'}${seen ? ` sejak ${fmtAgo(seen)} lalu` : ''}. Status live tidak diketahui; yang tampil adalah status manual.` : lErr ? 'Gagal memuat data LibreNMS dari server; yang tampil bisa sudah lama.' : 'Data LibreNMS sudah lama (server gagal menyegarkan).'}
          </p>
        )}

        <section aria-label="Ringkasan" className={cx('grid grid-cols-2 border-y border-dash-border bg-dash-bg', L ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
          <Stat label="Perangkat online" value={`${up.length}/${devs.length - none}`} note={down.length ? `${down.length} perangkat offline` : 'tidak ada yang offline'} noteCls={down.length ? 'text-dash-error' : 'text-dash-success'} spark={<Spark values={availSeries} color="var(--color-dash-success)" />} />
          <Stat label="Availability 24 jam" value={pct(tot.n ? tot.up / tot.n : null)} note="semua hasil ping" tone={tot.n && tot.up / tot.n < 0.9 ? 'bad' : undefined} spark={<Spark values={availSeries} />} />
          <Stat label="Rata-rata latensi" value={ms(avgRtt)} note={peakRtt ? `puncak ${ms(peakRtt.avg)} pukul ${hhmm(peakRtt.t)}` : 'belum ada data'} spark={<Spark values={hours.map((h) => h.avg)} color="var(--color-dash-chart2)" />} />
          <Stat label="Alarm aktif" value={String(down.length)} note={down.length ? `${impact.all} perangkat ikut terputus` : 'tidak ada alarm'} tone={down.length ? 'bad' : undefined} spark={<Spark values={downSeries} color="var(--color-dash-error)" />} />
          {L && <Stat label="Alert LibreNMS" value={String(lAlerts.length)} note={`${lAlerts.filter((a) => a.severity === 'critical').length} critical`} tone={lAlerts.some((a) => a.severity === 'critical') ? 'bad' : undefined} />}
        </section>

        <div className="grid items-start gap-4 lg:grid-cols-3">
          <section className={cx(card, 'flex flex-col gap-4 lg:col-span-2')} aria-label="Grafik per jam">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className={title}>{mode === 'avail' ? 'Availability jaringan' : 'Latensi jaringan'}</h2>
                <p className={sub}>{mode === 'avail' ? 'Persen hasil ping UP per jam, 24 jam terakhir' : 'Rata-rata RTT (ms) per jam, 24 jam terakhir'}</p>
              </div>
              <div className="flex gap-1 rounded-lg border border-dash-border bg-dash-surface p-0.5" role="group" aria-label="Pilih grafik">
                {([['avail', 'Availability'], ['rtt', 'Latensi']] as const).map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={mode === k} className={cx('h-[26px] cursor-pointer rounded-md px-3 text-xs leading-4 font-semibold transition-colors', mode === k ? 'border border-dash-border bg-dash-bg text-dash-fg' : 'border border-transparent text-dash-muted hover:text-dash-fg')} onClick={() => setMode(k)}>{l}</button>
                ))}
              </div>
            </div>
            <HourChart hours={hours} mode={mode} />
            <div className="flex flex-wrap justify-between gap-x-4 border-t border-dash-border pt-2.5 text-xs leading-4 text-dash-muted">
              <span>{mode === 'avail' ? (worst ? `Terendah ${pct(worst.up / worst.n)} pukul ${hhmm(worst.t)}` : 'Belum ada data') : (peakRtt ? `Puncak ${ms(peakRtt.avg)} pukul ${hhmm(peakRtt.t)}` : 'Belum ada data')}</span>
              <span className="text-dash-subtle">Sumbu Y mulai dari 0</span>
            </div>
          </section>

          <section className={cx(card, 'flex flex-col gap-3')} aria-label="Alarm aktif">
            <CardHead heading="Alarm aktif" note="Diurutkan menurut dampak" meta={`${alarms.length} aktif`} />
            {!alarms.length ? <p className="py-6 text-center text-dash-success">Semua perangkat yang dipantau online.</p> : (
              <ul className="m-0 list-none divide-y divide-dash-border p-0">
                {alarms.slice(0, 5).map((d) => (
                  <li key={d.id}>
                    <button type="button" className="flex w-full cursor-pointer items-start justify-between gap-3 py-2.5 text-left hover:bg-dash-surface/60" onClick={() => open(d)} title="Lihat di peta">
                      <span className="flex min-w-0 items-start gap-2.5">
                        <span className="mt-[7px] size-1.5 flex-none rounded-full bg-dash-error" aria-hidden="true" />
                        <span className="min-w-0"><span className="block truncate">{d.name}</span><span className="block truncate text-xs leading-4 text-dash-subtle">{where(d)}, {live[d.id] ? `${fmtAgo(live[d.id].since)} lalu` : 'status manual'}</span></span>
                      </span>
                      {(impact.each.get(d.id) ?? 0) > 0 && <span className="flex flex-none flex-col items-end"><span className="tabular-nums text-dash-error">{impact.each.get(d.id)} perangkat</span><span className="text-[11px] leading-[14px] text-dash-subtle">ikut terputus</span></span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {alarms.length > 0 && <button type="button" className={cx(btnOutline, 'h-9 w-full')} onClick={showDown}>Lihat semua alarm{alarms.length > 5 ? ` (${alarms.length})` : ''}</button>}
          </section>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-3">
          <section ref={tableRef} className={cx(card, 'flex flex-col gap-3 lg:col-span-2')} aria-label="Perangkat jaringan">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className={title}>Perangkat jaringan</h2>
              <div className="flex flex-wrap items-center gap-2">
                <select className="h-9 cursor-pointer rounded-lg border border-dash-border bg-dash-bg px-2.5 text-[13px] text-dash-fg" value={fSt} onChange={(e) => { setFSt(e.target.value as 'all' | St); setPage(0) }} aria-label="Filter status">
                  <option value="all">Semua status</option><option value="down">Down</option><option value="up">Online</option><option value="none">Tidak dipantau</option>
                </select>
                <label className="flex h-9 w-56 items-center gap-2 rounded-lg border border-dash-border bg-dash-bg px-2.5 text-dash-subtle focus-within:border-dash-accent focus-within:ring-2 focus-within:ring-primary-500/30">
                  <Search className="size-4 flex-none" aria-hidden="true" />
                  <input type="search" className="min-w-0 flex-1 bg-transparent text-[13px] text-dash-fg outline-none placeholder:text-dash-subtle" placeholder="Cari hostname atau IP" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} aria-label="Cari perangkat" />
                </label>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className={cx('w-full text-left', L ? 'min-w-[820px]' : 'min-w-[620px]')}>
                <thead><tr className="border-b border-dash-border text-dash-muted">
                  <th className="py-2.5 pr-3 font-medium">Hostname</th><th className="py-2.5 pr-3 font-medium">IP</th><th className="py-2.5 pr-3 font-medium">Status</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Latensi</th><th className="py-2.5 pr-3 text-right font-medium">Uptime 24 jam</th>
                  {L && <th className="py-2.5 pr-3 text-right font-medium">Port</th>}<th className="py-2.5"><span className="sr-only">Aksi</span></th>
                </tr></thead>
                <tbody>
                  {shown.map((d) => {
                    const st = stOf(d), l = liveFull[d.id], s = stats?.devices[d.id], x = L?.devices[d.id], pt = x?.ports
                    return (
                      <tr key={d.id} className="border-b border-dash-border last:border-b-0">
                        <td className="py-3 pr-3"><span>{d.name}</span> <span className="text-xs text-dash-subtle">{TYPE_LABEL[d.type]}</span></td>
                        <td className="py-3 pr-3 font-mono text-xs">{d.ip || '–'}</td>
                        <td className="py-3 pr-3"><span className="inline-flex items-center gap-2"><span className={cx('size-1.5 rounded-full', ST_DOT[st])} aria-hidden="true" />{ST_TEXT[st]}{d.sim ? ' (manual)' : ''}</span></td>
                        <td className="py-3 pr-3 text-right tabular-nums">{st === 'up' ? ms(l?.rtt) : st === 'down' ? 'timeout' : '–'}</td>
                        <td className={cx('py-3 pr-3 text-right tabular-nums', s?.up24 !== null && s?.up24 !== undefined && s.up24 < 0.99 && 'text-dash-warning')}>{pct(s?.up24)}</td>
                        {L && <td className={cx('py-3 pr-3 text-right tabular-nums', pt?.down && 'text-dash-error')} title={pt?.down ? `Port down: ${pt.downNames.join(', ')}` : x ? `Uptime ${dur(x.uptime)}${pt ? `, masuk ${bps(pt.inBps)}, keluar ${bps(pt.outBps)}` : ''}` : undefined}>{pt ? `${pt.up}/${pt.total}` : '–'}</td>}
                        <td className="py-3 text-right"><button type="button" className="min-h-7 cursor-pointer rounded-md border border-dash-border px-2.5 text-xs leading-4 font-semibold hover:bg-dash-surface" onClick={() => open(d)}>Detail</button></td>
                      </tr>
                    )
                  })}
                  {!shown.length && <tr><td colSpan={L ? 7 : 6} className="py-8 text-center text-dash-subtle">Tidak ada perangkat yang cocok.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dash-border pt-3 text-xs leading-4 text-dash-muted">
              <span className="tabular-nums">{rows.length ? `Menampilkan ${cur * PAGE + 1}-${cur * PAGE + shown.length} dari ${rows.length} perangkat` : 'Tidak ada perangkat'}</span>
              <span className="flex gap-2">
                <button type="button" className={btnOutline} disabled={cur === 0} onClick={() => setPage(cur - 1)}>Sebelumnya</button>
                <button type="button" className={btnOutline} disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Berikutnya</button>
              </span>
            </div>
          </section>

          <div className="flex flex-col gap-4">
            <section className={cx(card, 'flex flex-col gap-3')} aria-label="Status per gedung">
              <CardHead heading="Status per gedung" meta={`${perBuilding.length} gedung`} />
              <ul className="m-0 list-none divide-y divide-dash-border p-0">
                {perBuilding.map((r) => (
                  <li key={r.b.id}>
                    <button type="button" className="flex w-full cursor-pointer items-center justify-between gap-3 py-2.5 text-left hover:bg-dash-surface/60" onClick={() => { setBuilding(r.b.id); setView('peta') }} title="Buka di peta">
                      <span className="flex min-w-0 items-center gap-2.5"><span className={cx('size-2 flex-none', r.down === 0 ? 'bg-dash-success' : r.down === r.n ? 'bg-dash-error' : 'bg-dash-warning')} aria-hidden="true" /><span className="truncate">{r.b.name}</span></span>
                      <span className="flex-none tabular-nums text-dash-muted">{r.up}/{r.n} online</span>
                    </button>
                  </li>
                ))}
                {!perBuilding.length && <li className="py-4 text-center text-dash-subtle">Belum ada perangkat.</li>}
              </ul>
            </section>

            <section className={cx(card, 'flex flex-col gap-3')} aria-label="Kejadian terbaru">
              <CardHead heading="Kejadian terbaru" meta={<>{events.length > 0 && <button type="button" className={btnOutline} onClick={() => exportEventsCsv(events)}>CSV</button>}</>} note="Sesi server ini, maks. 30 kejadian" />
              {!events.length ? <p className="text-dash-subtle">Belum ada perubahan status.</p> : (
                <ul className="m-0 flex max-h-96 list-none flex-col gap-3.5 overflow-y-auto p-0">
                  {[...events].reverse().slice(0, 30).map((e, i) => {
                    const d = devs.find((x) => x.id === e.id)
                    return (
                      <li key={`${e.t}-${e.id}-${i}`} className="flex items-start gap-3">
                        <span className="w-10 flex-none pt-px font-mono text-xs leading-4 text-dash-subtle">{hhmm(e.t)}</span>
                        <span className={cx('mt-[7px] size-1.5 flex-none rounded-full', e.status === 'up' ? 'bg-dash-success' : 'bg-dash-error')} aria-hidden="true" />
                        <span className="min-w-0"><span className="block">{e.name} {e.status === 'up' ? 'kembali online' : 'tidak merespons'}</span>{d && <span className="block text-xs leading-4 text-dash-subtle">{bName(d.building)}</span>}</span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>

        <div className={cx('grid items-start gap-4', L ? 'lg:grid-cols-3' : 'lg:grid-cols-2')}>
          <section className={cx(card, 'flex flex-col gap-3')} aria-label="Pola topologi">
            <CardHead heading="Pola topologi" note={cls.overall} />
            {!patterns.length && <p className="text-dash-subtle">Belum ada pola (tambahkan kabel di mode edit).</p>}
            <ul className="m-0 list-none divide-y divide-dash-border p-0">
              {patterns.map(({ p, h }) => (
                <li key={p.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-24 flex-none">{KIND_NAME[p.kind]}</span>
                  <span className="min-w-0 flex-1 truncate text-xs leading-4 text-dash-subtle">{describe(p)}</span>
                  <span className={cx('flex-none rounded-md px-1.5 py-0.5 text-xs leading-4 font-semibold', HEALTH_CLS[h.health])}>{HEALTH_TEXT[h.health]}{h.detail ? `: ${h.detail}` : ''}</span>
                </li>
              ))}
            </ul>
          </section>

          {L && (
            <>
              <section className={cx(card, 'flex flex-col gap-3')} aria-label="Alert LibreNMS">
                <CardHead heading="Alert LibreNMS" meta={<a href={`${L.url}/alerts`} target="_blank" rel="noreferrer" className="font-semibold text-dash-accent hover:underline">semua ↗</a>} note={`${lAlerts.length} aktif`} />
                {!lAlerts.length && <p className="text-dash-success">Tidak ada alert aktif.</p>}
                <ul className="m-0 max-h-80 list-none divide-y divide-dash-border overflow-y-auto p-0">
                  {lAlerts.map((a) => {
                    const d = a.netmap ? devs.find((x) => x.id === a.netmap) : undefined
                    return (
                      <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                        <span className={cx('rounded-md px-1.5 py-0.5 text-xs leading-4 font-semibold', SEV_CLS[a.severity] ?? SEV_NEUTRAL)}>{a.severity}</span>
                        <span className="min-w-0 flex-1"><span className="block">{a.name}</span><span className="block text-xs leading-4 text-dash-subtle">{d?.name ?? a.hostname}{d ? '' : ' (tidak ada di peta)'}, {a.timestamp}</span></span>
                        {d && <button type="button" className="h-6 cursor-pointer rounded-md border border-dash-border px-2 text-xs leading-4 font-semibold hover:bg-dash-surface" onClick={() => open(d)}>Peta</button>}
                      </li>
                    )
                  })}
                </ul>
              </section>
              <section className={cx(card, 'flex flex-col gap-3')} aria-label="Pencocokan LibreNMS">
                <CardHead heading="Pencocokan LibreNMS" note={`${lMatched} dari ${devs.length} perangkat peta`} />
                <p className="text-xs leading-4 text-dash-subtle">Dicocokkan lewat kolom "LibreNMS" di editor perangkat, lalu IP, lalu nama (sysName/hostname).</p>
                {L.unmatchedLnms.length > 0 && <>
                  <h3 className="text-[13px] leading-5 font-semibold">Ada di LibreNMS, belum ada di peta ({L.unmatchedLnms.length})</h3>
                  <ul className="m-0 max-h-36 list-none divide-y divide-dash-border overflow-y-auto p-0 text-xs leading-4">{L.unmatchedLnms.map((d) => <li key={d.device_id} className="flex gap-2 py-1.5"><span className={cx('mt-1 size-1.5 flex-none rounded-full', d.up ? 'bg-dash-success' : 'bg-dash-error')} aria-hidden="true" /><span>{d.sysName || d.hostname}</span><span className="font-mono text-dash-subtle">{d.ip}</span></li>)}</ul>
                </>}
                {L.unmatchedNet.length > 0 && <>
                  <h3 className="text-[13px] leading-5 font-semibold">Ada di peta, tidak ditemukan di LibreNMS ({L.unmatchedNet.length})</h3>
                  <ul className="m-0 max-h-36 list-none divide-y divide-dash-border overflow-y-auto p-0 text-xs leading-4">{L.unmatchedNet.map((id) => { const d = devs.find((x) => x.id === id); return d ? <li key={id} className="flex gap-2 py-1.5"><span>{d.name}</span><span className="font-mono text-dash-subtle">{d.ip || 'tanpa IP'}</span></li> : null })}</ul>
                </>}
                {!L.unmatchedLnms.length && !L.unmatchedNet.length && <p className="text-dash-success">Semua perangkat cocok.</p>}
              </section>
            </>
          )}
        </div>

        <p className="border-t border-dash-border pt-3 text-xs leading-4 text-dash-subtle">
          Sumber status: {SOURCE_NAME[source]}{seen && source !== 'server' ? `, data terakhir ${fmtAgo(seen)} lalu` : ''}. Status diperbarui tiap 10 dtk, statistik tiap 30 dtk.
          {L && <> <a href={L.url} target="_blank" rel="noreferrer" className="font-semibold text-dash-accent hover:underline">Buka LibreNMS ↗</a></>}
        </p>
      </div>
    </div>
  )
}

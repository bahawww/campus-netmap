// Ringkasan (Figma 12:21 desktop, 13:188 ponsel): StatStrip 4 KPI, bento 8/4 peta + anomali & status gedung,
// throughput core + utilisasi link, tabel perangkat + kejadian terbaru. Semua angka dari /api/metrics.
import { useMemo, useState } from 'react'
import { ChevronRight, Download, Search } from 'lucide-react'
import { buildGraph, spofRisks } from '../analysis'
import { useDataStore } from '../dataStore'
import { buildingHealth, countStatus, effStatus, useLive, useLiveDevices, type St } from '../live'
import { useMetrics } from '../metrics/client'
import type { Health, Range } from '../metrics/types'
import { devicePath, onLinkClick } from '../router'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { AreaChart } from '../formwork/AreaChart'
import { Card, Dot, Meter, Segmented, StatStrip, type Stat } from '../formwork/ui'
import { TONE_TEXT, linkCls, outlineBtn, smallBtn, solidBtn, type Tone } from '../formwork/styles'
import MapPanel from './MapPanel'
import { HEALTH } from '../metrics/health'
import { capacity } from '../ports'

const RANGE_OPTS: { value: Range; label: string }[] = [{ value: '1h', label: '1 jam' }, { value: '24h', label: '24 jam' }, { value: '7d', label: '7 hari' }]
const RANGE_SUB: Record<Range, string> = { '1h': 'Gbps per 5 menit, 1 jam terakhir', '24h': 'Gbps per 2 jam, 24 jam terakhir', '7d': 'Gbps puncak harian, 7 hari terakhir' }
const sign = (v: number, unit = '') => `${v > 0 ? '+' : ''}${v}${unit}`
const ago = (t: number) => { const m = Math.max(0, Math.round((Date.now() - t) / 60_000)); return m < 1 ? 'baru saja' : m < 60 ? `${m} mnt lalu` : `${Math.round(m / 60)} jam lalu` }
const clock = (t: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(t)
const ms = (v: number | null | undefined) => (v === null ? 'timeout' : v === undefined ? '–' : `${v} ms`)
const ST_HEALTH: Record<St, Health> = { up: 'online', down: 'down', none: 'unknown' }

export function RangeControl() {
  const range = useMetrics((s) => s.range), setRange = useMetrics((s) => s.setRange)
  return <Segmented label="Rentang waktu" value={range} onChange={setRange} options={RANGE_OPTS} />
}

function ExportButton() {
  const [busy, setBusy] = useState(false)
  const run = async () => {
    const d = useDataStore.getState().data
    if (!d) return
    setBusy(true)
    try { const { exportPdf } = await import('../report'); await exportPdf(d, undefined, useLive.getState().devices) } finally { setBusy(false) }
  }
  return <button type="button" className={solidBtn} disabled={busy} onClick={() => void run()}><Download aria-hidden className="size-4" />{busy ? 'Menyiapkan' : 'Ekspor laporan'}</button>
}

// Hitungan perangkat dari status live (sama dengan Pemantauan, Kiosk, peta), bukan dari /api/metrics
function useCounts() {
  const data = useDataStore((st) => st.data), live = useLiveDevices()
  return useMemo(() => {
    const devs = data?.devices.features.map((f) => f.properties) ?? []
    return data ? { all: countStatus(devs, live), buildings: data.buildings.map((b) => ({ id: b.id, name: b.name, c: countStatus(devs.filter((d) => d.building === b.id), live) })) } : null
  }, [data, live])
}

function Kpis() {
  const s = useMetrics((st) => st.summary)
  const c = useCounts()?.all
  if (!c) return <div className="h-[118px] animate-pulse border-y border-(--color-border)" aria-busy="true" aria-label="Memuat KPI" />
  const items: Stat[] = [
    { id: 'online', label: 'Perangkat online', value: `${c.up}/${c.monitored}`, note: `${c.down} perangkat offline${c.none ? `, ${c.none} tanpa data` : ''}` },
    s
      ? { id: 'lat', label: 'Rata-rata latensi', value: `${s.latencyMs} ms`, delta: sign(s.latencyDelta, ' ms'), tone: s.latencyDelta <= 0 ? 'positive' : 'negative', note: `target di bawah ${s.latencyTarget} ms`, spark: s.latencySpark }
      : { id: 'lat', label: 'Rata-rata latensi', value: '–' },
    s
      ? { id: 'tp', label: 'Throughput puncak', value: `${s.peakGbps.toFixed(2)} Gbps`, delta: sign(s.peakDeltaPct, '%'), tone: 'neutral', note: `pukul ${s.peakAt} di core`, spark: s.throughputSpark }
      : { id: 'tp', label: 'Throughput puncak', value: '–' },
    s
      ? { id: 'an', label: 'Anomali AI', value: String(s.anomalies), delta: sign(s.anomalyDelta), tone: s.anomalyDelta > 0 ? 'negative' : 'positive', note: `${s.critical} kritis, ${s.warnings} peringatan`, spark: s.anomalySpark }
      : { id: 'an', label: 'Anomali AI', value: '–' },
  ]
  return <StatStrip label="Ringkasan jaringan" items={items} />
}

function Anomalies() {
  const list = useMetrics((s) => s.anomalies)
  return (
    <Card title="Deteksi anomali AI" subtitle="Skor model 0 sampai 1, ambang 0.80" meta={list && <span className="tabular-nums">{list.length} aktif</span>}>
      <ul className="flex flex-col">
        {(list ?? []).map((a) => {
          const tone: Tone = a.severity === 'critical' ? 'error' : 'warning'
          return (
            <li key={a.id} className="border-b border-(--color-border) last:border-b-0">
              <a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className="flex items-start gap-3 py-3 hover:bg-(--color-surface)/60">
                <span className="pt-1.5"><Dot tone={tone} /></span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body text-(--color-fg)">{a.title}</span>
                  <span className="truncate text-caption text-(--color-muted)">{a.deviceName}, {ago(a.t)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end">
                  <span className={cx('text-body tabular-nums', TONE_TEXT[tone])}>{a.score.toFixed(2)}</span>
                  <span className="text-micro text-(--color-muted)">{a.severity === 'critical' ? 'Kritis' : 'Peringatan'}</span>
                </span>
              </a>
            </li>
          )
        })}
        {list && !list.length && <li className="py-3 text-body text-(--color-muted)">Tidak ada anomali di atas ambang.</li>}
      </ul>
      <a href="/anomali" onClick={(e) => onLinkClick(e)} className={cx(outlineBtn, 'w-full')}>Lihat semua anomali</a>
    </Card>
  )
}

function Buildings() {
  const b = useCounts()?.buildings.map((x) => ({ ...x, health: buildingHealth(x.c) }))
  return (
    <Card title="Status per gedung" meta={b && <span className="tabular-nums">{b.length} gedung</span>}>
      <ul className="flex flex-col">
        {(b ?? []).map((x) => (
          <li key={x.id} className="flex items-center gap-2.5 border-b border-(--color-border) py-2.5 last:border-b-0">
            <Dot tone={HEALTH[x.health].tone} square />
            <span className="min-w-0 flex-1 truncate text-body text-(--color-fg)">{x.name}</span>
            <span className="text-caption text-(--color-muted) tabular-nums">{!x.c.total ? 'tanpa perangkat' : x.c.monitored ? `${x.c.up}/${x.c.monitored} online` : 'tanpa data'}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function ThroughputCard({ className }: { className?: string }) {
  const range = useMetrics((s) => s.range)
  const t = useMetrics((s) => s.throughput[range])
  const [hide, setHide] = useState<Record<string, boolean>>({})
  const legend = (k: 'In' | 'Out', label: string, dashed: boolean) => (
    <button type="button" aria-pressed={!hide[k]} onClick={() => setHide((h) => ({ ...h, [k]: !h[k] }))} className={cx(outlineBtn, 'h-7 gap-2 text-caption', hide[k] && 'opacity-50')}>
      <span aria-hidden className={cx('inline-block w-3.5 border-t-2', dashed ? 'border-dashed border-(--color-chart-2)' : 'border-(--color-chart-1)')} />{label}
    </button>
  )
  const series = t ? [{ name: 'In', values: t.inbound, tone: 'accent' as const }, { name: 'Out', values: t.outbound, tone: 'chart-2' as const }].filter((s) => !hide[s.name]) : []
  return (
    <Card className={className} title="Throughput router core" subtitle={RANGE_SUB[range]} meta={<>{legend('In', 'Inbound', false)}{legend('Out', 'Outbound', true)}</>}
      footer={t && <><span>Puncak {t.peak.value} Gbps {range === '7d' ? `hari ${t.peak.at}` : `pukul ${t.peak.at}`}</span><span>Sumbu Y mulai dari 0</span></>}>
      {t ? <AreaChart title="Throughput router core" labels={t.labels} series={series} unit=" Gbps" height={220} fmt={(v) => (Math.round(v * 10) / 10).toString()} /> : <div className="h-[220px] animate-pulse rounded-chip bg-(--color-surface)" />}
    </Card>
  )
}

function Links({ className }: { className?: string }) {
  const links = useMetrics((s) => s.links)
  const top = (links ?? []).filter((l) => l.backbone).slice(0, 4)
  return (
    <Card className={className} title="Utilisasi link backbone" subtitle="Persen kapasitas 1 Gbps, mulai dari 0">
      <ul className="flex flex-col gap-4">
        {top.map((l) => (
          <li key={l.id} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 text-body">
              <span className="min-w-0 truncate text-(--color-fg)">{l.name}</span>
              <span className={cx('tabular-nums', l.utilPct > 85 ? 'text-(--color-warning)' : 'text-(--color-fg)')}>{l.utilPct}%</span>
            </div>
            <Meter value={l.utilPct} tone={l.utilPct > 85 ? 'warning' : 'neutral'} label={`Utilisasi ${l.name}`} />
            <span className="text-caption text-(--color-muted)">{l.note}</span>
          </li>
        ))}
        {links && !top.length && <li className="text-body text-(--color-muted)">Belum ada link ke router core.</li>}
      </ul>
    </Card>
  )
}

// Kapasitas port dari data peta (kabel tersambung ke perangkat ber-`ports`), bukan dari metrik
function Capacity({ className }: { className?: string }) {
  const data = useDataStore((s) => s.data)
  const c = useMemo(() => (data ? capacity(data) : null), [data])
  if (!c) return null
  return (
    <Card className={className} title="Kapasitas port" subtitle="Dihitung dari kabel di peta" meta={<span className="tabular-nums">{c.tight.length} switch hampir penuh</span>}>
      <ul className="flex flex-col">
        {c.tight.map(({ dev, use }) => (
          <li key={dev.id} className="border-b border-(--color-border) last:border-b-0">
            <a href={devicePath(dev.id)} onClick={(e) => onLinkClick(e)} className="flex items-center gap-2.5 py-2.5 hover:bg-(--color-surface)/60">
              <Dot tone={use.over ? 'error' : 'warning'} />
              <span className="min-w-0 flex-1 truncate text-body text-(--color-fg)">{dev.name}</span>
              <span className={cx('text-caption tabular-nums', use.over ? 'text-(--color-error)' : 'text-(--color-muted)')}>{use.over ? `${use.used}/${use.total}, kabel melebihi port` : `sisa ${use.free} dari ${use.total}`}</span>
            </a>
          </li>
        ))}
        {!c.tight.length && <li className="py-2.5 text-body text-(--color-muted)">Semua switch masih punya lebih dari 2 port bebas.</li>}
      </ul>
      {c.buildings.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-(--color-border) pt-3">
          <span className="text-caption text-(--color-muted)">Port bebas per gedung</span>
          <dl className="flex flex-col">
            {c.buildings.map((b) => <div key={b.id} className="flex items-center justify-between gap-3 py-1 text-body"><dt className="min-w-0 truncate text-(--color-fg)">{b.name}</dt><dd className="tabular-nums text-(--color-muted)">{b.free}/{b.total}</dd></div>)}
          </dl>
        </div>
      )}
      {c.missing.length > 0 && (
        <p className="border-t border-(--color-border) pt-3 text-caption text-(--color-muted)">Data port belum diisi: {c.missing.map((p) => p.name).join(', ')}</p>
      )}
    </Card>
  )
}

const PAGE = 5
function Devices({ className }: { className?: string }) {
  const data = useDataStore((s) => s.data), live = useLiveDevices(), metrics = useMetrics((s) => s.devices)
  const [q, setQ] = useState(''), [page, setPage] = useState(0)
  const byId = useMemo(() => new Map((metrics ?? []).map((m) => [m.id, m])), [metrics])
  const all = useMemo(() => (data?.devices.features ?? []).map((f) => {
    const p = f.properties, st = effStatus(p, live), m = byId.get(p.id)
    return { id: p.id, name: p.name, ip: p.ip, st, health: ST_HEALTH[st], latencyMs: st === 'down' ? null : (m?.latencyMs ?? undefined), lossPct: m?.lossPct ?? null }
  }), [data, live, byId])
  const rows = useMemo(() => {
    const k = q.trim().toLowerCase()
    return all.filter((d) => !k || d.name.toLowerCase().includes(k) || d.ip.includes(k) || d.id.toLowerCase().includes(k))
  }, [all, q])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), p = Math.min(page, pages - 1)
  const shown = rows.slice(p * PAGE, p * PAGE + PAGE)
  const th = 'py-2 text-left text-caption font-body text-(--color-muted)'
  return (
    <Card className={className} title="Perangkat jaringan"
      meta={<label className="flex h-8 w-60 items-center gap-2 rounded-ctl border border-(--color-border) bg-(--color-bg) px-2.5 focus-within:outline-2 focus-within:outline-(--color-accent) max-sm:w-40">
        <Search aria-hidden className="size-3.5 shrink-0 text-(--color-muted)" />
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} placeholder="Cari hostname atau IP" aria-label="Cari hostname atau IP" className="min-w-0 flex-1 bg-transparent text-body text-(--color-fg) outline-none placeholder:text-(--color-muted)" />
      </label>}
      footer={<>
        <span className="tabular-nums">{rows.length ? `Menampilkan ${p * PAGE + 1}-${p * PAGE + shown.length} dari ${rows.length} perangkat` : 'Tidak ada perangkat yang cocok'}</span>
        <span className="flex gap-2">
          <button type="button" className={outlineBtn} disabled={p === 0} onClick={() => setPage(p - 1)}>Sebelumnya</button>
          <button type="button" className={outlineBtn} disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>Berikutnya</button>
        </span>
      </>}>
      <table className="w-full border-collapse text-body max-sm:hidden">
        <thead><tr className="border-b border-(--color-border)"><th scope="col" className={th}>Hostname</th><th scope="col" className={th}>IP</th><th scope="col" className={th}>Status</th><th scope="col" className={cx(th, 'text-right')}>Latensi</th><th scope="col" className={cx(th, 'text-right')}>Loss</th><th scope="col" className={th}><span className="sr-only">Aksi</span></th></tr></thead>
        <tbody>
          {shown.map((d) => (
            <tr key={d.id} className="border-b border-(--color-border) last:border-b-0">
              <td className="py-2.5 pr-3 text-(--color-fg)">{d.name}</td>
              <td className="py-2.5 pr-3 font-mono text-caption text-(--color-muted)">{d.ip || 'tanpa IP'}</td>
              <td className="py-2.5 pr-3"><span className="inline-flex items-center gap-2 text-(--color-fg)"><Dot tone={HEALTH[d.health].tone} />{HEALTH[d.health].label}</span></td>
              <td className={cx('py-2.5 pr-3 text-right tabular-nums', d.st === 'down' ? 'text-(--color-error)' : 'text-(--color-fg)')}>{ms(d.latencyMs)}</td>
              <td className="py-2.5 pr-3 text-right tabular-nums text-(--color-fg)">{d.lossPct === null ? '–' : `${d.lossPct.toFixed(2)}%`}</td>
              <td className="py-2.5 text-right"><a href={devicePath(d.id)} onClick={(e) => onLinkClick(e)} className={smallBtn} aria-label={`Detail ${d.name}`}>Detail</a></td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="flex flex-col sm:hidden">
        {shown.map((d) => (
          <li key={d.id} className="border-b border-(--color-border) last:border-b-0">
            <a href={devicePath(d.id)} onClick={(e) => onLinkClick(e)} className="flex min-h-11 items-center gap-3 py-2.5">
              <Dot tone={HEALTH[d.health].tone} />
              <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-body text-(--color-fg)">{d.name}</span><span className="font-mono text-caption text-(--color-muted)">{d.ip || 'tanpa IP'}</span></span>
              <span className={cx('text-body tabular-nums', d.st === 'down' ? 'text-(--color-error)' : 'text-(--color-fg)')}>{ms(d.latencyMs)}</span>
              <ChevronRight aria-hidden className="size-4 text-(--color-muted)" />
            </a>
          </li>
        ))}
      </ul>
    </Card>
  )
}
// Jumlah SPOF dari data peta asli (graf kabel), bukan metrik dummy
function Redundancy() {
  const data = useDataStore((s) => s.data)
  const r = useMemo(() => (data ? spofRisks(buildGraph(data.devices, data.links), data.devices) : null), [data])
  const dev = r?.filter((x) => x.kind === 'device').length ?? 0
  return (
    <Card title="Risiko redundansi" subtitle="Perangkat atau kabel tanpa jalur cadangan" meta={r && <span className="tabular-nums">{r.length} SPOF</span>}>
      {r ? (
        <p className="text-body text-(--color-fg) tabular-nums">
          <span className={cx('text-value font-figure', r.length ? 'text-(--color-warning)' : 'text-(--color-success)')}>{r.length}</span>
          <span className="ml-2 text-(--color-muted)">{r.length ? `${dev} perangkat, ${r.length - dev} kabel titik tunggal` : 'tidak ada titik tunggal'}</span>
        </p>
      ) : <div className="h-8 animate-pulse rounded bg-(--color-surface)" aria-busy="true" />}
      <a href="/digital-twin" onClick={(e) => onLinkClick(e)} className={cx(outlineBtn, 'w-full')}>Lihat di digital twin</a>
    </Card>
  )
}

const EV_TONE = { error: 'error', warning: 'warning', neutral: 'neutral', success: 'success' } as const
function Events({ className }: { className?: string }) {
  const ev = useMetrics((s) => s.events)
  return (
    <Card className={className} title="Kejadian terbaru" meta="Hari ini">
      <ol className="flex flex-col gap-4">
        {(ev ?? []).map((e) => (
          <li key={e.id} className="flex items-start gap-3">
            <time dateTime={new Date(e.t).toISOString()} className="w-10 shrink-0 pt-0.5 font-mono text-caption text-(--color-muted)">{clock(e.t)}</time>
            <span className="pt-1.5"><Dot tone={EV_TONE[e.tone]} /></span>
            <span className="flex min-w-0 flex-col">
              {e.device ? <a href={devicePath(e.device)} onClick={(x) => onLinkClick(x)} className="text-body text-(--color-fg) hover:underline">{e.title}</a> : <span className="text-body text-(--color-fg)">{e.title}</span>}
              <span className="text-caption text-(--color-muted)">{e.detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  )
}

export default function Overview() {
  const err = useMetrics((s) => s.error), has = useMetrics((s) => !!s.summary)
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Ringkasan' }]} actions={<><RangeControl /><ExportButton /></>}>
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        <div className="lg:hidden [&>div]:flex [&>div]:w-full [&>div>button]:flex-1"><RangeControl /></div>
        {err && !has && <p role="alert" className="rounded-card border border-(--color-error) bg-(--color-surface-error) p-4 text-body text-(--color-fg)">Metrik gagal dimuat ({err}). Mencoba lagi tiap 30 detik. <a href="/" className={linkCls}>Muat ulang</a></p>}
        <Kpis />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <MapPanel className="lg:col-span-8" />
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-4"><Anomalies /><Buildings /><Redundancy /></div>
          <ThroughputCard className="lg:col-span-8" />
          <Links className="lg:col-span-4" />
          <Devices className="lg:col-span-8" />
          <Events className="lg:col-span-4" />
          <Capacity className="lg:col-span-4" />
        </div>
      </div>
    </Shell>
  )
}

// Detail perangkat (Figma 23:251 desktop, 24:405 ponsel): identitas, KPI, alasan anomali AI, lokasi di digital twin,
// info perangkat, port, dan rekomendasi. Metrik dari /api/metrics/devices/:id, dimuat ulang tiap sinkron (30 dtk).
import { useEffect, useState } from 'react'
import { MapProvider } from 'react-map-gl/maplibre'
import { ChevronRight, Map as MapIcon } from 'lucide-react'
import MapView from '../components/MapView'
import { useDataStore } from '../dataStore'
import { authed } from '../live'
import { useMetrics } from '../metrics/client'
import type { DeviceDetail as Detail } from '../metrics/types'
import { navigate, onLinkClick } from '../router'
import Shell from '../shell/Shell'
import { useMapStore } from '../store'
import { cx } from '../ui'
import { AreaChart } from '../formwork/AreaChart'
import { BadgeDot, Card, Dot, EmptyState, InfoRow, Meter, StatStrip } from '../formwork/ui'
import { linkCls, outlineBtn, type Tone } from '../formwork/styles'
import { HEALTH } from '../metrics/health'
import { nearlyFull, portUsage } from '../ports'

const PORT: Record<Detail['ports']['rows'][number]['status'], { tone: Tone; label: string }> = { up: { tone: 'success', label: 'Up' }, down: { tone: 'error', label: 'Down' }, warning: { tone: 'warning', label: 'Peringatan' }, anomaly: { tone: 'warning', label: 'Anomali' } }
const sign = (v: number, unit = '') => `${v > 0 ? '+' : ''}${v}${unit}`

function useDetail(id: string) {
  const at = useMetrics((s) => s.at)
  const [state, setState] = useState<{ id: string; d?: Detail; missing?: boolean; error?: string }>({ id })
  useEffect(() => {
    let live = true
    fetch(`/api/twin/devices/${encodeURIComponent(id)}`).then(authed).then(async (r) => {
      if (!live) return
      if (r.status === 404) return setState({ id, missing: true })
      if (!r.ok) throw new Error(String(r.status))
      setState({ id, d: (await r.json()) as Detail })
    }).catch((e) => { if (live) setState((s) => ({ ...s, id, error: String(e) })) })
    return () => { live = false }
  }, [id, at])
  return state.id === id ? state : { id }
}

function Location({ id, d }: { id: string; d: Detail }) {
  const data = useDataStore((s) => s.data)
  const f = data?.devices.features.find((x) => x.properties.id === id)
  // Pilih perangkat di peta (store bersama): popup terbuka dan lantai ikut pindah, sama seperti di peta penuh
  useEffect(() => { if (f) useMapStore.getState().select(f.properties.id, f.properties.level, f.properties.building) }, [f?.properties.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const href = `/digital-twin?node=${encodeURIComponent(id)}${f ? `&lat=${f.geometry.coordinates[1].toFixed(6)}&lng=${f.geometry.coordinates[0].toFixed(6)}&z=19.5` : ''}`
  return (
    <Card title="Lokasi di digital twin" subtitle={`${d.device.buildingName} ${d.device.floorName}${d.device.room ? `, ${d.device.room}` : ''}`}
      footer={<a href={href} onClick={(e) => onLinkClick(e, { transition: true })} className={linkCls}>Buka di peta penuh <ChevronRight aria-hidden className="size-3.5" /></a>}>
      <div className="relative h-[220px] overflow-hidden rounded-chip bg-(--color-surface)" style={{ viewTransitionName: 'netmap-map' }}>
        {data && f ? (
          <MapProvider><MapView {...data} preview initialCamera={{ center: f.geometry.coordinates as [number, number], zoom: 19.5 }} /></MapProvider>
        ) : <p className="p-4 text-body text-(--color-muted)">{data ? 'Perangkat belum punya posisi di peta.' : 'Memuat peta'}</p>}
      </div>
    </Card>
  )
}

// Kapasitas port dari data peta (kabel tersambung), bukan dari metrik dummy di kartu "Port dan interface"
function PortSummary({ id, name }: { id: string; name: string }) {
  const data = useDataStore((s) => s.data)
  const p = data?.devices.features.find((x) => x.properties.id === id)?.properties
  const u = p && data ? portUsage(p, data.links) : undefined
  // Satu <div> langsung membungkus <dt>/<dd> supaya struktur <dl> tetap valid menurut HTML & axe
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-(--color-border) py-2 text-body last:border-b-0">
      <dt className="text-(--color-muted)">Port terpakai</dt>
      <dd className={cx('tabular-nums', u?.over ? 'text-(--color-error)' : 'text-(--color-fg)')}>{u?.total ? `${u.used}/${u.total}, sisa ${u.free}${u.over ? ' (kabel melebihi port)' : ''}` : u?.used ? `${u.used} kabel, data port belum diisi` : '-'}</dd>
      {u?.total ? <dd className="w-full"><Meter value={u.pct!} tone={u.over ? 'error' : nearlyFull(u) ? 'warning' : 'neutral'} label={`Port terpakai ${name}`} /></dd> : null}
    </div>
  )
}

function Why({ d }: { d: Detail }) {
  const a = d.anomaly
  if (!a) return <Card title="Kenapa AI menandai perangkat ini?" subtitle="Tidak ada anomali di atas ambang 0.80 untuk perangkat ini."><p className="text-body text-(--color-muted)">Model memantau trafik, latensi, dan pola klien. Kartu ini terisi saat skor melewati ambang.</p></Card>
  const tone: Tone = a.severity === 'critical' ? 'error' : 'warning'
  const max = Math.max(...a.features.map((f) => f.value), 0.5)
  return (
    <Card title="Kenapa AI menandai perangkat ini?" subtitle={a.detail}
      meta={<span className="flex flex-col items-end"><span className={cx('text-value font-figure tabular-nums', tone === 'error' ? 'text-(--color-error)' : 'text-(--color-warning)')}>{a.score.toFixed(2)}</span><span className="text-caption">skor anomali, ambang {a.threshold.toFixed(2)}</span></span>}>
      <AreaChart title={`${a.title} pada ${d.device.name}`} labels={a.labels} unit={` ${a.unit}`} height={200} marker={{ index: a.markerIndex, label: `Terdeteksi ${a.labels[a.markerIndex]}` }}
        series={[{ name: 'Nilai', values: a.series, tone: 'accent', label: `Nilai ${a.series[a.series.length - 1]} ${a.unit}` }, { name: 'Baseline', values: a.baselineSeries, tone: 'neutral', label: `Baseline ${a.baselineSeries[a.baselineSeries.length - 1]} ${a.unit}` }]} />
      <div className="flex flex-col gap-3 border-t border-(--color-border) pt-3">
        <div className="flex items-center justify-between gap-3 text-body"><span className="text-(--color-fg)">Kontribusi fitur ke skor</span><span className="text-caption text-(--color-muted) tabular-nums">Total {a.score.toFixed(2)}, skala 0 sampai {max <= 0.5 ? '0.5' : max.toFixed(2)}</span></div>
        <ul className="flex flex-col gap-3">
          {a.features.map((f, i) => (
            <li key={f.name} className="grid grid-cols-[minmax(0,14rem)_1fr_3rem] items-center gap-4 text-body max-sm:grid-cols-[1fr_3rem] max-sm:gap-x-3 max-sm:gap-y-1">
              <span className="truncate text-(--color-fg)">{f.name}</span>
              <span className="max-sm:order-3 max-sm:col-span-2"><Meter value={(f.value / (max <= 0.5 ? 0.5 : max)) * 100} tone={i === 0 ? 'accent' : 'neutral'} label={`Kontribusi ${f.name}`} /></span>
              <span className={cx('text-right tabular-nums', i === 0 ? 'text-(--color-accent)' : 'text-(--color-fg)')}>{f.value.toFixed(2)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  )
}

function Ports({ d, className }: { d: Detail; className?: string }) {
  const th = 'py-2 text-left text-caption font-body text-(--color-muted)'
  return (
    <Card className={className} title="Port dan interface" meta={<span className="tabular-nums">{d.ports.total} port, {d.ports.rows.length} ditampilkan</span>}>
      <div tabIndex={0} role="region" aria-label="Tabel port dan interface" className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-body">
          <thead><tr className="border-b border-(--color-border)"><th scope="col" className={th}>Port</th><th scope="col" className={th}>VLAN</th><th scope="col" className={th}>Status</th><th scope="col" className={cx(th, 'text-right')}>Utilisasi</th><th scope="col" className={cx(th, 'text-right')}>Error</th></tr></thead>
          <tbody>
            {d.ports.rows.map((p) => (
              <tr key={p.name} className="border-b border-(--color-border) last:border-b-0">
                <td className="py-2.5 pr-3 text-(--color-fg)">{p.name}</td>
                <td className="py-2.5 pr-3 font-mono text-caption text-(--color-muted)">{p.vlan}</td>
                <td className="py-2.5 pr-3"><span className="inline-flex items-center gap-2 text-(--color-fg)"><Dot tone={PORT[p.status].tone} />{PORT[p.status].label}</span></td>
                <td className="py-2.5 pr-3 text-right tabular-nums text-(--color-fg)">{p.utilPct}%</td>
                <td className={cx('py-2.5 text-right tabular-nums', p.errors === '0' ? 'text-(--color-muted)' : 'text-(--color-error)')}>{p.errors}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function Recommendations({ d, className }: { d: Detail; className?: string }) {
  return (
    <Card className={className} title="Rekomendasi tindakan" subtitle={d.recommendations.length ? 'Saran sistem, perlu konfirmasi admin' : 'Tidak ada tindakan yang disarankan saat ini.'}>
      <ol className="flex flex-col gap-3">
        {d.recommendations.map((r, i) => (
          <li key={r.title} className="flex items-start gap-3">
            <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-chip border border-(--color-border) text-caption text-(--color-fg) tabular-nums">{i + 1}</span>
            <span className="flex min-w-0 flex-col"><span className="text-body text-(--color-fg)">{r.title}</span><span className="text-caption text-(--color-muted)">{r.detail}</span></span>
          </li>
        ))}
      </ol>
    </Card>
  )
}

export default function DeviceDetail({ id }: { id: string }) {
  const { d, missing, error } = useDetail(id)
  const name = d?.device.name ?? id
  const crumbs = [{ label: 'Jaringan kampus', href: '/' }, { label: 'Perangkat', href: '/perangkat' }, { label: name }]
  const mapHref = `/digital-twin?node=${encodeURIComponent(id)}`
  const toMap = <a href={mapHref} onClick={(e) => onLinkClick(e, { transition: true })} className={outlineBtn}><MapIcon aria-hidden className="size-4" />Lihat di peta</a>

  if (missing) return <Shell crumbs={crumbs}><div className="mx-auto max-w-[1280px]"><EmptyState title="Perangkat tidak ditemukan" description={`Tidak ada perangkat dengan ID ${id} di peta. Mungkin sudah dihapus atau diganti namanya.`} action={<button type="button" className={outlineBtn} onClick={() => navigate('/')}>Kembali ke Ringkasan</button>} /></div></Shell>
  if (!d) return <Shell crumbs={crumbs}><div className="mx-auto flex max-w-[1280px] flex-col gap-4" aria-busy="true">{error ? <p role="alert" className="text-body text-(--color-error)">Detail gagal dimuat ({error}). Mencoba lagi saat sinkron berikutnya.</p> : <div className="h-40 animate-pulse rounded-card bg-(--color-surface)" />}</div></Shell>

  const h = HEALTH[d.device.health], s = d.stats
  return (
    <Shell crumbs={crumbs} actions={toMap}>
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-3"><h1 className="text-value font-figure text-(--color-fg)">{d.device.name}</h1><BadgeDot tone={h.tone}>{h.label}</BadgeDot></div>
            <p className="font-mono text-caption text-(--color-muted)">{[d.device.ip || 'tanpa IP', d.info.role.toLowerCase(), `${d.device.buildingName} ${d.device.floorName}`, d.device.room].filter(Boolean).join(', ')}</p>
          </div>
          <span className="lg:hidden">{toMap}</span>
        </div>
        <StatStrip label={`Ringkasan ${d.device.name}`} items={[
          { id: 'cpu', label: 'CPU', value: `${s.cpu}%`, delta: sign(s.cpuDelta, '%'), tone: s.cpuDelta > 10 ? 'negative' : 'neutral', note: `rata-rata 7 hari ${s.cpuAvg7d}%` },
          { id: 'mem', label: 'Memori', value: `${s.mem}%`, delta: sign(s.memDelta, '%'), tone: 'neutral', note: `dari ${s.memTotalGb} GB` },
          { id: 'lat', label: 'Latensi ke core', value: d.device.latencyMs === null ? 'timeout' : `${s.latency} ms`, delta: d.device.latencyMs === null ? undefined : sign(s.latencyDelta, ' ms'), tone: s.latencyDelta > 5 ? 'negative' : 'neutral', note: `baseline ${s.baseline} ms` },
          { id: 'up', label: 'Uptime', value: `${s.uptimeDays} hari`, note: s.uptimeDays ? `reboot terakhir ${s.lastReboot}` : 'sedang tidak merespons' },
        ]} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-8"><Why d={d} /></div>
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
            <Location id={id} d={d} />
            <Card title="Info perangkat">
              <dl className="flex flex-col">
                <InfoRow k="Peran" v={d.info.role} /><InfoRow k="Model" v={d.info.model} /><InfoRow k="Firmware" v={d.info.firmware} />
                <InfoRow k="VLAN" v={d.info.vlans} mono /><InfoRow k="Uplink" v={d.info.uplink} mono /><InfoRow k="Polling" v={d.info.polling} />
                <PortSummary id={id} name={d.device.name} />
              </dl>
            </Card>
          </div>
          <Ports d={d} className="lg:col-span-8" />
          <Recommendations d={d} className="lg:col-span-4" />
        </div>
      </div>
    </Shell>
  )
}

// Inventaris perangkat: status live dari useDataStore + useLiveDevices; latensi, loss, dan skor AI dari /api/metrics.
import { useMemo, useState } from 'react'
import { ChevronRight, Search } from 'lucide-react'
import { useDataStore } from '../dataStore'
import { buildingHealth, countStatus, effStatus, useLiveDevices, type St } from '../live'
import { useMetrics } from '../metrics/client'
import { HEALTH } from '../metrics/health'
import type { Health } from '../metrics/types'
import { devicePath, onLinkClick } from '../router'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import DeviceIcon from '../components/DeviceIcon'
import { Card, Dot, Meter, Segmented, StatStrip } from '../formwork/ui'
import { smallBtn } from '../formwork/styles'
import { nearlyFull, portUsage, type PortUse } from '../ports'

const TYPE: Record<string, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server' }
type HF = 'all' | St
type TF = 'all' | 'router' | 'switch' | 'ap' | 'server'
const ST_HEALTH: Record<St, Health> = { up: 'online', down: 'down', none: 'unknown' }

// Port terpakai/total dari data peta (kabel), bukan dari metrik
function PortCell({ u, name }: { u?: PortUse; name: string }) {
  if (!u?.total) return <span className="text-(--color-muted)">-</span>
  return (
    <span className="flex w-16 flex-col gap-1" title={u.over ? 'Kabel lebih banyak dari jumlah port' : undefined}>
      <span className={cx('tabular-nums', u.over ? 'text-(--color-error)' : 'text-(--color-fg)')}>{u.used}/{u.total}{u.over ? ' ⚠' : ''}</span>
      <Meter value={u.pct!} tone={u.over ? 'error' : nearlyFull(u) ? 'warning' : 'neutral'} label={`Port terpakai ${name}`} />
    </span>
  )
}

export default function Devices() {
  const devs = useMetrics((s) => s.devices)
  const data = useDataStore((s) => s.data)
  const live = useLiveDevices()
  const [q, setQ] = useState(''), [hf, setHf] = useState<HF>('all'), [tf, setTf] = useState<TF>('all'), [pf, setPf] = useState<'all' | 'full'>('all')
  const where = useMemo(() => {
    const m = new Map<string, string>()
    for (const b of data?.buildings ?? []) for (const f of b.floors) m.set(`${b.id}:${f.level}`, `${b.name.trim()} ${f.name.trim()}`)
    return m
  }, [data])
  const ports = useMemo(() => new Map((data?.devices.features ?? []).map((f) => [f.properties.id, portUsage(f.properties, data!.links)])), [data])
  const metricsById = useMemo(() => new Map((devs ?? []).map((m) => [m.id, m])), [devs])
  const mapDevs = useMemo(() => (data?.devices.features ?? []).map((f) => f.properties), [data])
  const counts = useMemo(() => countStatus(mapDevs, live), [mapDevs, live])
  const all = useMemo(() => mapDevs.map((p) => {
    const st = effStatus(p, live), m = metricsById.get(p.id)
    return { id: p.id, name: p.name, ip: p.ip, type: p.type, building: p.building, level: p.level, st, health: ST_HEALTH[st], latencyMs: st === 'down' ? null : (m?.latencyMs ?? undefined), lossPct: m?.lossPct ?? null, score: m?.score ?? null }
  }), [mapDevs, live, metricsById])
  const rows = all.filter((d) => (hf === 'all' || d.st === hf) && (tf === 'all' || d.type === tf) && (pf === 'all' || (ports.has(d.id) && nearlyFull(ports.get(d.id)!))) && (!q.trim() || `${d.name} ${d.ip} ${d.id}`.toLowerCase().includes(q.trim().toLowerCase())))
  const warn = all.filter((d) => d.score !== null && d.score >= 0.8).length
  const byType = Object.keys(TYPE).map((t) => ({ t, total: all.filter((d) => d.type === t).length, up: all.filter((d) => d.type === t && d.st === 'up').length })).filter((x) => x.total)
  const byBuilding = useMemo(() => (data?.buildings ?? []).map((b) => {
    const c = countStatus(mapDevs.filter((d) => d.building === b.id), live)
    return { id: b.id, name: b.name.trim(), ...c, health: buildingHealth(c) }
  }).filter((x) => x.total).sort((a, b) => b.total - a.total), [data, mapDevs, live])
  const th = 'py-2 pr-3 text-left text-caption font-body text-(--color-muted)'

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Perangkat' }]}>
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        <StatStrip label="Ringkasan perangkat" items={[
          { id: 'total', label: 'Total perangkat', value: String(counts.total), note: `${byType.map((x) => `${x.total} ${TYPE[x.t].toLowerCase()}`).join(', ')}` },
          { id: 'on', label: 'Online', value: String(counts.up), note: counts.monitored ? `${Math.round((counts.up / counts.monitored) * 100)}% dari yang dipantau` : 'belum ada yang dipantau' },
          { id: 'warn', label: 'Peringatan', value: String(warn), note: 'skor anomali di atas 0.80' },
          { id: 'down', label: 'Down', value: String(counts.down), note: counts.down ? (counts.none ? `tidak merespons ping, ${counts.none} tanpa data` : 'tidak merespons ping') : (counts.none ? `${counts.none} tanpa data` : 'semua yang dipantau merespons') },
        ]} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-8" title="Inventaris perangkat" subtitle="Semua perangkat yang tercatat di peta digital twin"
            meta={<span className="tabular-nums">{rows.length} dari {all.length}</span>}>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented label="Filter status" value={hf} onChange={setHf} options={[{ value: 'all', label: 'Semua' }, { value: 'up', label: 'Online' }, { value: 'down', label: 'Down' }, { value: 'none', label: 'Tanpa data' }]} />
              <Segmented label="Filter jenis" value={tf} onChange={setTf} options={[{ value: 'all', label: 'Semua jenis' }, { value: 'router', label: 'Router' }, { value: 'switch', label: 'Switch' }, { value: 'ap', label: 'AP' }]} />
              <Segmented label="Filter port" value={pf} onChange={setPf} options={[{ value: 'all', label: 'Semua port' }, { value: 'full', label: 'Hampir penuh' }]} />
              <label className="ml-auto flex h-8 w-56 items-center gap-2 rounded-ctl border border-(--color-border) bg-(--color-bg) px-2.5 focus-within:outline-2 focus-within:outline-(--color-accent) max-sm:ml-0 max-sm:w-full">
                <Search aria-hidden className="size-3.5 shrink-0 text-(--color-muted)" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari hostname atau IP" aria-label="Cari hostname atau IP" className="min-w-0 flex-1 bg-transparent text-body text-(--color-fg) outline-none placeholder:text-(--color-muted)" />
              </label>
            </div>
            <div tabIndex={0} role="region" aria-label="Tabel inventaris perangkat" className="overflow-x-auto max-sm:hidden">
              <table className="w-full min-w-[780px] border-collapse text-body">
                <thead><tr className="border-b border-(--color-border)"><th scope="col" className={th}>Hostname</th><th scope="col" className={th}>Lokasi</th><th scope="col" className={th}>IP</th><th scope="col" className={th}>Status</th><th scope="col" className={cx(th, 'text-right')}>Latensi</th><th scope="col" className={cx(th, 'text-right')}>Loss</th><th scope="col" className={cx(th, 'text-right')}>Skor AI</th><th scope="col" className={th}>Port</th><th scope="col" className={th}><span className="sr-only">Aksi</span></th></tr></thead>
                <tbody>
                  {rows.map((d) => (
                    <tr key={d.id} className="border-b border-(--color-border) last:border-b-0">
                      <td className="py-2.5 pr-3"><span className="flex items-center gap-2 text-(--color-fg)"><DeviceIcon type={d.type} />{d.name}</span></td>
                      <td className="py-2.5 pr-3 text-caption text-(--color-muted)">{where.get(`${d.building}:${d.level}`) ?? '-'}</td>
                      <td className="py-2.5 pr-3 font-mono text-caption text-(--color-muted)">{d.ip || 'tanpa IP'}</td>
                      <td className="py-2.5 pr-3"><span className="inline-flex items-center gap-2 text-(--color-fg)"><Dot tone={HEALTH[d.health].tone} />{HEALTH[d.health].label}</span></td>
                      <td className={cx('py-2.5 pr-3 text-right tabular-nums', d.st === 'down' ? 'text-(--color-error)' : 'text-(--color-fg)')}>{d.st === 'down' ? 'timeout' : d.latencyMs !== undefined && d.latencyMs !== null ? `${d.latencyMs} ms` : '–'}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-(--color-fg)">{d.lossPct === null ? '–' : `${d.lossPct.toFixed(2)}%`}</td>
                      <td className={cx('py-2.5 pr-3 text-right tabular-nums', d.score ? (d.score >= 0.9 ? 'text-(--color-error)' : 'text-(--color-warning)') : 'text-(--color-muted)')}>{d.score ? d.score.toFixed(2) : '–'}</td>
                      <td className="py-2.5 pr-3"><PortCell u={ports.get(d.id)} name={d.name} /></td>
                      <td className="py-2.5 text-right"><a href={devicePath(d.id)} onClick={(e) => onLinkClick(e)} className={smallBtn} aria-label={`Detail ${d.name}`}>Detail</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col sm:hidden">
              {rows.map((d) => (
                <li key={d.id} className="border-b border-(--color-border) last:border-b-0">
                  <a href={devicePath(d.id)} onClick={(e) => onLinkClick(e)} className="flex min-h-11 items-center gap-3 py-2.5">
                    <Dot tone={HEALTH[d.health].tone} />
                    <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-body text-(--color-fg)">{d.name}</span><span className="truncate text-caption text-(--color-muted)">{where.get(`${d.building}:${d.level}`) ?? d.ip}</span></span>
                    {ports.get(d.id)?.total ? <span className="text-caption tabular-nums text-(--color-muted)">{ports.get(d.id)!.used}/{ports.get(d.id)!.total} port</span> : null}
                    <span className="text-body tabular-nums text-(--color-fg)">{d.st === 'down' ? 'timeout' : d.latencyMs !== undefined && d.latencyMs !== null ? `${d.latencyMs} ms` : '–'}</span>
                    <ChevronRight aria-hidden className="size-4 text-(--color-muted)" />
                  </a>
                </li>
              ))}
            </ul>
            {data && !rows.length && <p className="text-body text-(--color-muted)">Tidak ada perangkat yang cocok dengan filter.</p>}
          </Card>
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
            <Card title="Per jenis" subtitle="Online dibanding total">
              <ul className="flex flex-col gap-4">
                {byType.map((x) => (
                  <li key={x.t} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-body"><span className="flex items-center gap-2 text-(--color-fg)"><DeviceIcon type={x.t} label={false} />{TYPE[x.t]}</span><span className="tabular-nums text-(--color-muted)">{x.up}/{x.total}</span></div>
                    <Meter value={(x.up / x.total) * 100} tone={x.up === x.total ? 'success' : 'neutral'} label={`${TYPE[x.t]} online`} />
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Per gedung" subtitle="Jumlah perangkat terpasang">
              <ul className="flex flex-col">
                {byBuilding.map((b) => (
                  <li key={b.id} className="flex items-center gap-2.5 border-b border-(--color-border) py-2.5 last:border-b-0">
                    <Dot tone={HEALTH[b.health].tone} square />
                    <span className="min-w-0 flex-1 truncate text-body text-(--color-fg)">{b.name}</span>
                    <span className="text-caption tabular-nums text-(--color-muted)">{b.total} perangkat{b.down ? `, ${b.down} down` : ''}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      </div>
    </Shell>
  )
}

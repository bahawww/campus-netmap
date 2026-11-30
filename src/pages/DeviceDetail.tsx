// Halaman detail perangkat kanonis (/perangkat/:id): identitas, status alarm aktif, telemetri, analisis AI adaptif,
// lokasi di digital twin (tanpa membocorkan seleksi global ke /digital-twin), info perangkat, port SNMP, dan rekomendasi.
import { useCallback, useEffect, useState } from 'react'
import { MapProvider } from 'react-map-gl/maplibre'
import { Check, ChevronRight, Copy, Map as MapIcon } from 'lucide-react'
import { alarmAction, isOpen, useAlarms } from '../alarms'
import { canEdit, useMe } from '../collab'
import DeviceIcon from '../components/DeviceIcon'
import MapView from '../components/MapView'
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Segmented,
  Skeleton,
  StatusBadge,
  TableSkeleton,
  buttonCls,
  iconButtonCls,
  toast,
  type DataColumn,
  type DeviceStatusTone,
} from '../components/ui'
import { useDataStore } from '../dataStore'
import { AreaChart } from '../formwork/AreaChart'
import { linkCls, type Tone } from '../formwork/styles'
import { Card, InfoRow, Meter, StatStrip } from '../formwork/ui'
import { authed } from '../live'
import { useMetrics } from '../metrics/client'
import type { DeviceDetail as Detail, Health } from '../metrics/types'
import { nearlyFull, portUsage } from '../ports'
import { navigate, onLinkClick } from '../router'
import Shell from '../shell/Shell'
import { useMapStore } from '../store'
import { cx } from '../ui'

const HEALTH_TONE: Record<Health, DeviceStatusTone> = {
  online: 'up',
  warning: 'warning',
  down: 'down',
  unknown: 'unknown',
}

const PORT_STATUS: Record<Detail['ports']['rows'][number]['status'], { tone: DeviceStatusTone; label: string }> = {
  up: { tone: 'up', label: 'Normal' },
  down: { tone: 'down', label: 'Mati' },
  warning: { tone: 'warning', label: 'Peringatan' },
  anomaly: { tone: 'warning', label: 'Anomali' },
}

const sign = (v: number, unit = '') => `${v > 0 ? '+' : ''}${v}${unit}`

function useDetail(id: string) {
  const at = useMetrics((s) => s.at)
  const [tick, setTick] = useState(0)
  const [state, setState] = useState<{ id: string; d?: Detail; missing?: boolean; error?: string }>({ id })

  useEffect(() => {
    let live = true
    fetch(`/api/twin/devices/${encodeURIComponent(id)}`)
      .then(authed)
      .then(async (r) => {
        if (!live) return
        if (r.status === 404) return setState({ id, missing: true })
        if (!r.ok) throw new Error(String(r.status))
        setState({ id, d: (await r.json()) as Detail })
      })
      .catch((e) => {
        if (live) setState((s) => ({ ...(s.id === id ? s : {}), id, error: e instanceof Error ? e.message : String(e) }))
      })
    return () => { live = false }
  }, [id, at, tick])

  const retry = useCallback(() => {
    setState((s) => (s.id === id ? { ...s, error: undefined } : { id }))
    setTick((n) => n + 1)
  }, [id])

  const current = state.id === id ? state : { id }
  return { ...current, retry }
}

function Location({ id, d }: { id: string; d: Detail }) {
  const data = useDataStore((s) => s.data)
  const f = data?.devices.features.find((x) => x.properties.id === id)
  const fId = f?.properties.id
  const fLevel = f?.properties.level
  const fBuilding = f?.properties.building

  // Sorot perangkat hanya selama pratinjau terpasang; bersihkan saat unmount agar seleksi tidak bocor ke /digital-twin
  useEffect(() => {
    if (!fId || fLevel === undefined || !fBuilding) return
    const prev = useMapStore.getState()
    const snapshot = {
      buildingId: prev.buildingId,
      level: prev.level,
      levels: prev.levels,
    }
    prev.select(fId, fLevel, fBuilding)
    return () => {
      const cur = useMapStore.getState()
      if (cur.selectedId === fId) {
        useMapStore.setState({
          selectedId: null,
          inspecting: false,
          buildingId: snapshot.buildingId,
          level: snapshot.level,
          levels: snapshot.levels,
        })
      }
    }
  }, [fId, fLevel, fBuilding])

  const href = `/digital-twin?node=${encodeURIComponent(id)}${
    f ? `&lat=${f.geometry.coordinates[1].toFixed(6)}&lng=${f.geometry.coordinates[0].toFixed(6)}&z=19.5` : ''
  }`

  return (
    <Card variant="plain"
      title="Lokasi di digital twin"
      subtitle={`${d.device.buildingName} ${d.device.floorName}${d.device.room ? `, ${d.device.room}` : ''}`}
      footer={
        <a href={href} onClick={(e) => onLinkClick(e, { transition: true })} className={linkCls}>
          Buka di peta penuh
          <ChevronRight aria-hidden="true" className="size-3.5" />
        </a>
      }
    >
      <div
        className="relative h-[220px] overflow-hidden rounded-chip border border-(--color-border) bg-(--color-surface)"
        style={{ viewTransitionName: 'netmap-map' }}
      >
        {!data ? (
          <div role="status" aria-label="Memuat lokasi peta" className="h-full w-full">
            <Skeleton className="h-full w-full rounded-chip" />
            <span className="sr-only">Memuat lokasi peta…</span>
          </div>
        ) : f ? (
          <MapProvider>
            <MapView {...data} preview initialCamera={{ center: f.geometry.coordinates as [number, number], zoom: 19.5 }} />
          </MapProvider>
        ) : (
          <div className="flex h-full items-center justify-center p-4 text-center text-body text-(--color-muted)">
            Perangkat belum memiliki posisi di peta.
          </div>
        )}
      </div>
    </Card>
  )
}

// Kapasitas port dari data peta (kabel tersambung), bukan dari antarmuka SNMP
function PortSummary({ id, name }: { id: string; name: string }) {
  const data = useDataStore((s) => s.data)
  const p = data?.devices.features.find((x) => x.properties.id === id)?.properties
  const u = p && data ? portUsage(p, data.links) : undefined
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-(--color-border) py-2 text-body last:border-b-0">
      <dt className="text-(--color-muted)">Port fisik di peta</dt>
      <dd className={cx('font-mono tabular-nums', u?.over ? 'text-(--color-error)' : 'text-(--color-fg)')}>
        {u?.total
          ? `${u.used}/${u.total}, sisa ${u.free}${u.over ? ' (kabel melebihi port)' : ''}`
          : u?.used
            ? `${u.used} kabel, kapasitas belum diisi`
            : '-'}
      </dd>
      {u?.total ? (
        <dd className="w-full">
          <Meter
            value={u.pct ?? 0}
            tone={u.over ? 'error' : nearlyFull(u) ? 'warning' : 'neutral'}
            label={`Port fisik terpakai ${name}`}
          />
        </dd>
      ) : null}
    </div>
  )
}

function ActiveAlarmBanner({ id }: { id: string }) {
  const alarms = useAlarms((s) => s.active)
  const role = useMe((s) => s.role)
  const [busy, setBusy] = useState(false)

  const alarm = alarms.find((a) => a.device === id && a.state !== 'resolved')
  if (!alarm) return null

  const open = isOpen(alarm)

  const handleAck = async () => {
    setBusy(true)
    try {
      const err = await alarmAction(alarm.id, 'ack')
      if (err) toast.error(`Gagal menandai ditangani: ${err}`)
      else toast.success('Alarm ditandai sedang ditangani')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="region"
      aria-label="Status alarm perangkat"
      className={cx(
        'flex flex-wrap items-center justify-between gap-3 rounded-card border px-4 py-2.5',
        open ? 'border-(--color-error)/40 bg-(--color-surface-error)' : 'border-(--color-border) bg-(--color-surface-accent)',
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        {open ? (
          <StatusBadge status="down" label="Alarm terbuka" />
        ) : alarm.suppressed ? (
          <StatusBadge status="maintenance" label="Diredam pemeliharaan" />
        ) : (
          <Badge tone="accent">Ditangani{alarm.ack_by ? ` oleh ${alarm.ack_by}` : ''}</Badge>
        )}
        <span className="text-body text-(--color-fg)">
          {alarm.note || `Gangguan aktif (${alarm.kind})`}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {open && canEdit(role) && (
          <Button size="sm" variant="primary" loading={busy} onClick={() => void handleAck()}>
            Tangani (Ack)
          </Button>
        )}
        <a href="/alarm" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
          Buka di Alarm
        </a>
      </div>
    </div>
  )
}

function Why({ d }: { d: Detail }) {
  const a = d.anomaly
  if (!a) return null
  const tone: Tone = a.severity === 'critical' ? 'error' : 'warning'
  const max = Math.max(...a.features.map((f) => f.value), 0.5)
  return (
    <Card variant="plain"
      title="Kenapa AI menandai perangkat ini?"
      subtitle={a.detail}
      meta={
        <span className="flex flex-col items-end">
          <span className={cx('text-value font-figure font-mono tabular-nums', tone === 'error' ? 'text-(--color-error)' : 'text-(--color-warning)')}>
            {a.score.toFixed(2)}
          </span>
          <span className="text-caption">skor anomali, ambang {a.threshold.toFixed(2)}</span>
        </span>
      }
    >
      <AreaChart
        title={`${a.title} pada ${d.device.name}`}
        labels={a.labels}
        unit={` ${a.unit}`}
        height={200}
        marker={{ index: a.markerIndex, label: `Terdeteksi ${a.labels[a.markerIndex]}` }}
        series={[
          { name: 'Nilai', values: a.series, tone: 'accent', label: `Nilai ${a.series[a.series.length - 1]} ${a.unit}` },
          { name: 'Baseline', values: a.baselineSeries, tone: 'neutral', label: `Baseline ${a.baselineSeries[a.baselineSeries.length - 1]} ${a.unit}` },
        ]}
      />
      <div className="flex flex-col gap-3 border-t border-(--color-border) pt-3">
        <div className="flex items-center justify-between gap-3 text-body">
          <span className="text-(--color-fg)">Kontribusi fitur ke skor</span>
          <span className="text-caption tabular-nums text-(--color-muted)">
            Total {a.score.toFixed(2)}, skala 0 sampai {max <= 0.5 ? '0.5' : max.toFixed(2)}
          </span>
        </div>
        <ul className="flex flex-col gap-3">
          {a.features.map((f, i) => (
            <li key={f.name} className="grid grid-cols-[minmax(0,14rem)_1fr_3rem] items-center gap-4 text-body max-sm:grid-cols-[1fr_3rem] max-sm:gap-x-3 max-sm:gap-y-1">
              <span className="truncate text-(--color-fg)">{f.name}</span>
              <span className="max-sm:order-3 max-sm:col-span-2">
                <Meter value={(f.value / (max <= 0.5 ? 0.5 : max)) * 100} tone={i === 0 ? 'accent' : 'neutral'} label={`Kontribusi ${f.name}`} />
              </span>
              <span className={cx('text-right font-mono tabular-nums', i === 0 ? 'text-(--color-accent)' : 'text-(--color-fg)')}>
                {f.value.toFixed(2)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  )
}

type PortRow = Detail['ports']['rows'][number]

function Ports({ d, className }: { d: Detail; className?: string }) {
  const [filter, setFilter] = useState<'all' | 'issue'>('all')
  const issueCount = d.ports.rows.filter((p) => p.status !== 'up' || p.errors !== '0').length
  const rows = filter === 'issue' ? d.ports.rows.filter((p) => p.status !== 'up' || p.errors !== '0') : d.ports.rows

  const columns: DataColumn<PortRow>[] = [
    { key: 'name', header: 'Antarmuka', cell: (p) => <span className="font-title">{p.name}</span> },
    { key: 'vlan', header: 'VLAN', mono: true, muted: true, cell: (p) => p.vlan },
    {
      key: 'status',
      header: 'Status',
      cell: (p) => <StatusBadge status={PORT_STATUS[p.status].tone} label={PORT_STATUS[p.status].label} compact />,
    },
    { key: 'util', header: 'Utilisasi', numeric: true, cell: (p) => `${p.utilPct}%` },
    {
      key: 'errors',
      header: 'Error',
      numeric: true,
      cell: (p) => <span className={p.errors === '0' ? 'text-(--color-muted)' : 'text-(--color-error)'}>{p.errors}</span>,
    },
  ]

  return (
    <Card variant="plain"
      className={className}
      title="Antarmuka dan port"
      subtitle="Data utilisasi dan error per antarmuka perangkat"
      meta={
        <div className="flex flex-wrap items-center gap-2">
          <span className="tabular-nums text-caption text-(--color-muted)">
            {d.ports.total} port, {rows.length} ditampilkan
          </span>
          {issueCount > 0 && (
            <Segmented
              label="Filter antarmuka"
              size="sm"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'Semua' },
                { value: 'issue', label: `Bermasalah (${issueCount})` },
              ]}
            />
          )}
        </div>
      }
    >
      <DataTable
        caption="Tabel antarmuka dan port"
        density="default"
        minWidth="min-w-[520px]"
        columns={columns}
        rows={rows}
        rowKey={(p) => p.name}
        rowTone={(p) => (p.status === 'down' ? 'error' : p.status !== 'up' ? 'warning' : undefined)}
        empty={
          <EmptyState
            compact
            title="Tidak ada antarmuka untuk ditampilkan"
            description={filter === 'issue' ? 'Semua antarmuka beroperasi normal tanpa error.' : 'Belum ada data antarmuka dari perangkat ini.'}
          />
        }
        mobileCard={(p) => (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-body font-title text-(--color-fg)">{p.name}</span>
              <StatusBadge status={PORT_STATUS[p.status].tone} label={PORT_STATUS[p.status].label} compact />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-caption tabular-nums text-(--color-muted)">
              <span className="font-mono">VLAN {p.vlan}</span>
              <span>Utilisasi {p.utilPct}%</span>
              <span className={p.errors === '0' ? undefined : 'text-(--color-error)'}>Error {p.errors}</span>
            </div>
          </div>
        )}
      />
    </Card>
  )
}

function Recommendations({ d, className }: { d: Detail; className?: string }) {
  return (
    <Card variant="plain"
      className={className}
      title="Rekomendasi tindakan"
      subtitle={d.recommendations.length ? 'Saran sistem, perlu konfirmasi admin' : 'Tidak ada tindakan yang disarankan saat ini.'}
    >
      {d.recommendations.length > 0 ? (
        <ol className="flex flex-col gap-3">
          {d.recommendations.map((r, i) => (
            <li key={r.title} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-6 shrink-0 items-center justify-center rounded-chip border border-(--color-border) text-caption font-mono tabular-nums text-(--color-fg)"
              >
                {i + 1}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-body text-(--color-fg)">{r.title}</span>
                <span className="text-caption text-(--color-muted)">{r.detail}</span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState compact title="Tidak ada tindakan mendesak" description="Perangkat tidak memerlukan intervensi saat ini." />
      )}
    </Card>
  )
}

function DetailSkeleton() {
  return (
    <div role="status" aria-label="Memuat detail perangkat" className="mx-auto flex max-w-[1280px] flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid grid-cols-2 border-y border-(--color-border) lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-2 p-4">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-7 w-24" />
            <Skeleton className="h-3.5 w-28" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <TableSkeleton rows={5} cols={4} label="Memuat tabel antarmuka" />
        </div>
        <div className="flex flex-col gap-4 lg:col-span-4">
          <Skeleton className="h-64 w-full rounded-card" />
          <Skeleton className="h-48 w-full rounded-card" />
        </div>
      </div>
      <span className="sr-only">Memuat detail perangkat…</span>
    </div>
  )
}

export default function DeviceDetail({ id }: { id: string }) {
  const { d, missing, error, retry } = useDetail(id)
  const maint = useAlarms((s) => s.maint)
  const [copied, setCopied] = useState(false)

  const name = d?.device.name ?? id
  const crumbs = [{ label: 'Jaringan kampus', href: '/' }, { label: 'Perangkat', href: '/perangkat' }, { label: name }]
  const mapHref = `/digital-twin?node=${encodeURIComponent(id)}`
  const toMap = (
    <a href={mapHref} onClick={(e) => onLinkClick(e, { transition: true })} className={buttonCls({ variant: 'secondary', size: 'md' })}>
      <MapIcon aria-hidden="true" className="size-4" />
      Lihat di peta
    </a>
  )
  const toMapMobile = (
    <a
      href={mapHref}
      onClick={(e) => onLinkClick(e, { transition: true })}
      className={iconButtonCls({ variant: 'secondary', size: 'md' })}
      aria-label="Lihat perangkat di peta"
      title="Lihat di peta"
    >
      <MapIcon aria-hidden="true" className="size-4" />
    </a>
  )

  if (missing) {
    return (
      <Shell crumbs={crumbs}>
        <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
          <h1 className="sr-only">Perangkat tidak ditemukan</h1>
          <EmptyState
            title="Perangkat tidak ditemukan"
            description={`Tidak ada perangkat dengan ID ${id} di peta. Mungkin sudah dihapus atau diganti namanya.`}
            action={
              <Button variant="secondary" onClick={() => navigate('/perangkat')}>
                Kembali ke daftar perangkat
              </Button>
            }
          />
        </div>
      </Shell>
    )
  }

  if (!d) {
    return (
      <Shell crumbs={crumbs}>
        <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
          <h1 className="sr-only">Detail perangkat {id}</h1>
          {error ? (
            <ErrorState
              title="Gagal memuat detail perangkat"
              description={`Server tidak merespons (${error}).`}
              retryLabel="Coba lagi"
              onRetry={retry}
            />
          ) : (
            <DetailSkeleton />
          )}
        </div>
      </Shell>
    )
  }

  const inMaint = maint.includes(id)
  const statusTone: DeviceStatusTone = inMaint ? 'maintenance' : HEALTH_TONE[d.device.health]
  const s = d.stats

  const copyIp = async () => {
    if (!d.device.ip) return
    try {
      await navigator.clipboard.writeText(d.device.ip)
      setCopied(true)
      toast.success(`IP ${d.device.ip} disalin`)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('Gagal menyalin alamat IP')
    }
  }

  const infoCard = (
    <Card variant="plain" title="Info perangkat">
      <dl className="flex flex-col">
        <InfoRow k="Peran" v={d.info.role} />
        <InfoRow k="Model" v={d.info.model} />
        <InfoRow k="Firmware" v={d.info.firmware} />
        <InfoRow k="VLAN" v={d.info.vlans} mono />
        <InfoRow k="Uplink" v={d.info.uplink} mono />
        <InfoRow k="Polling" v={d.info.polling} />
        <PortSummary id={id} name={d.device.name} />
      </dl>
    </Card>
  )

  return (
    <Shell crumbs={crumbs} actions={toMap} mobileActions={toMapMobile}>
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        {error && (
          <ErrorState
            title="Sinkronisasi terbaru gagal"
            description={`Menampilkan data terakhir (${error}).`}
            retryLabel="Coba lagi"
            onRetry={retry}
          />
        )}

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <DeviceIcon type={d.device.type} className="size-4" />
              <h1 className="text-value font-figure text-(--color-fg)">{d.device.name}</h1>
              <StatusBadge status={statusTone} />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-caption text-(--color-muted)">
              {d.device.ip ? (
                <span className="inline-flex items-center gap-1 rounded-chip border border-(--color-border) bg-(--color-surface) px-2 py-0.5 font-mono text-(--color-fg)">
                  <span>{d.device.ip}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Salin IP ${d.device.ip}`}
                    className="h-5 px-1"
                    onClick={() => void copyIp()}
                    icon={copied ? <Check aria-hidden="true" className="size-3 text-(--color-success)" /> : <Copy aria-hidden="true" className="size-3" />}
                  />
                </span>
              ) : (
                <span className="font-mono">tanpa IP</span>
              )}
              <span>{[d.info.role, `${d.device.buildingName} ${d.device.floorName}`, d.device.room].filter(Boolean).join(', ')}</span>
            </div>
          </div>
          <span className="lg:hidden">{toMap}</span>
        </div>

        <ActiveAlarmBanner id={id} />

        <StatStrip
          label={`Ringkasan ${d.device.name}`}
          items={[
            {
              id: 'cpu',
              label: 'CPU',
              value: `${s.cpu}%`,
              delta: sign(s.cpuDelta, '%'),
              tone: s.cpuDelta > 10 ? 'negative' : 'neutral',
              note: `rata-rata 7 hari ${s.cpuAvg7d}%`,
            },
            {
              id: 'mem',
              label: 'Memori',
              value: `${s.mem}%`,
              delta: sign(s.memDelta, '%'),
              tone: 'neutral',
              note: `dari ${s.memTotalGb} GB`,
            },
            {
              id: 'lat',
              label: 'Latensi ke core',
              value: d.device.latencyMs === null ? 'timeout' : `${s.latency} ms`,
              delta: d.device.latencyMs === null ? undefined : sign(s.latencyDelta, ' ms'),
              tone: d.device.latencyMs === null || s.latencyDelta > 5 ? 'negative' : 'neutral',
              note: `baseline ${s.baseline} ms`,
            },
            {
              id: 'up',
              label: 'Uptime',
              value: d.device.health === 'down' || s.uptimeDays === 0 ? 'Mati' : `${s.uptimeDays} hari`,
              tone: d.device.health === 'down' || s.uptimeDays === 0 ? 'negative' : 'positive',
              note: s.uptimeDays ? `reboot terakhir ${s.lastReboot}` : 'sedang tidak merespons',
            },
          ]}
        />

        {d.anomaly ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-8">
              <Why d={d} />
            </div>
            <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
              <Location id={id} d={d} />
              <Recommendations d={d} />
            </div>
            <Ports d={d} className="lg:col-span-8" />
            <div className="min-w-0 lg:col-span-4">{infoCard}</div>
          </div>
        ) : (
          <>
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-(--color-border) bg-(--color-surface) px-4 py-2.5 text-body"
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <StatusBadge status="up" label="AI Normal" compact />
                <span className="text-(--color-fg)">Tidak ada anomali di atas ambang 0.80 untuk perangkat ini.</span>
              </div>
              <span className="text-caption text-(--color-muted)">Pemantauan trafik, latensi, dan pola klien aktif</span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
                <Ports d={d} />
                {d.recommendations.length > 0 && <Recommendations d={d} />}
              </div>
              <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
                <Location id={id} d={d} />
                {infoCard}
              </div>
            </div>
          </>
        )}
      </div>
    </Shell>
  )
}

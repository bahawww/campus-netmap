// Detail perangkat kanonis, dirender di panel kanan halaman Perangkat (/perangkat/:id): identitas, status alarm aktif,
// telemetri, analisis AI adaptif, lokasi di digital twin (tanpa membocorkan seleksi global ke /digital-twin), info perangkat,
// port SNMP, dan rekomendasi. Satu kolom: lebar panel tergantung layar, bukan tata letak 12 kolom.
import { DataState } from '../components/DataState'
import { Fragment, useCallback, useEffect, useState, type AnchorHTMLAttributes } from 'react'
import { MapProvider } from 'react-map-gl/maplibre'
import { ArrowRight, Check, Copy, Map as MapIcon } from '../icons'
import { alarmAction, isOpen, useAlarms } from '../alarms'
import { usePending } from '../pending'
import { canEdit, useMe } from '../collab'
import DeviceIcon from '../components/DeviceIcon'
import MapView from '../components/MapView'
import { DeviceStatus, type DeviceStatusTone } from '../components/DeviceStatus'
import { PageHeader } from '../components/PageHeader'
import { ListRow, Meta } from '../components/Row'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { IconButton } from '@astryxdesign/core/IconButton'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Table } from '@astryxdesign/core/Table'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { DeviceConsole } from '../components/DeviceConsole'
import { usePhone } from '../shell/phone'
import { toast } from '../toast'
import { retryData, useDataStore } from '../dataStore'
import { AreaChart } from '../formwork/AreaChart'
import { type Tone } from '../formwork/styles'
import { Panel } from '../components/Panel'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { StatStrip } from '../formwork/StatStrip'
import { authed } from '../live'
import { useMetrics } from '../metrics/client'
import type { DeviceDetail as Detail, Health } from '../metrics/types'
import { nearlyFull, portUsage } from '../ports'
import { onLinkClick, useQueryState } from '../router'
import { useMapStore } from '../store'
import { cx } from '../ui'
import { num, pct, unit } from '../format'
import { alarmKindLabel, stripCopy } from '../labels'

// Tautan untuk Button Astryx: tetap navigasi SPA dengan transisi tampilan
const SpaLink = (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} onClick={(e) => onLinkClick(e, { transition: true })} />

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

const DOT: Record<DeviceStatusTone, 'success' | 'warning' | 'error' | 'neutral'> = {
  up: 'success',
  warning: 'warning',
  down: 'error',
  unknown: 'neutral',
  maintenance: 'neutral',
}

const sign = (v: number, fmt: (n: number) => string) => `${v > 0 ? '+' : ''}${fmt(v)}`

function useDetail(id: string) {
  const at = useMetrics((s) => s.at)
  const [tick, setTick] = useState(0)
  const [state, setState] = useState<{ id: string; d?: Detail; missing?: boolean; error?: string }>({ id })

  useEffect(() => {
    let live = true
    const ctl = new AbortController() // j/k cepat: permintaan perangkat yang sudah dilewati dibatalkan
    fetch(`/api/twin/devices/${encodeURIComponent(id)}`, { signal: ctl.signal })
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
    return () => { live = false; ctl.abort() }
  }, [id, at, tick])

  const retry = useCallback(() => {
    setState((s) => (s.id === id ? { ...s, error: undefined } : { id }))
    setTick((n) => n + 1)
  }, [id])

  const current = state.id === id ? state : { id }
  return { ...current, retry }
}

// true setelah `key` stabil selama ms: pratinjau peta (WebGL) tidak dipasang untuk setiap baris yang dilewati dengan j/k
function useSettled(key: string, ms: number) {
  const [settled, setSettled] = useState(key)
  useEffect(() => {
    const t = setTimeout(() => setSettled(key), ms)
    return () => clearTimeout(t)
  }, [key, ms])
  return settled === key
}

function Location({ id, d }: { id: string; d: Detail }) {
  const data = useDataStore((s) => s.data)
  const dataErr = useDataStore((s) => s.error)
  const settled = useSettled(id, 250)
  const f = data?.devices.features.find((x) => x.properties.id === id)
  const fId = f?.properties.id
  const fLevel = f?.properties.level
  const fBuilding = f?.properties.building

  // Sorot perangkat hanya selama pratinjau terpasang; bersihkan saat unmount agar seleksi tidak bocor ke /digital-twin
  useEffect(() => {
    if (!settled || !fId || fLevel === undefined || !fBuilding) return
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
  }, [settled, fId, fLevel, fBuilding])

  const href = `/digital-twin?node=${encodeURIComponent(id)}${
    f ? `&lat=${f.geometry.coordinates[1].toFixed(6)}&lng=${f.geometry.coordinates[0].toFixed(6)}&z=19.5` : ''
  }`

  return (
    <Panel
      title="Lokasi di digital twin"
      subtitle={`${stripCopy(d.device.buildingName)} ${stripCopy(d.device.floorName)}${d.device.room ? `, ${stripCopy(d.device.room)}` : ''}`}
      footer={
        <Button size="sm" variant="ghost" label="Buka di peta penuh" href={href} as={SpaLink} endContent={<ArrowRight aria-hidden="true" className="size-4 shrink-0" />} />
      }
    >
      <div
        className="relative h-[220px] overflow-hidden rounded-ctl border border-(--color-border) bg-(--color-surface)"
        style={{ viewTransitionName: 'netmap-map' }}
      >
        {!data || !settled ? (
          <DataState
            label="lokasi peta"
            loading
            error={dataErr}
            onRetry={retryData}
            className="m-3"
            skeleton={
              <div role="status" aria-label="Memuat lokasi peta" className="h-full w-full">
                <Skeleton height="100%" radius={2} />
                <span className="sr-only">Memuat lokasi peta…</span>
              </div>
            }
          />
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
    </Panel>
  )
}

// Kapasitas port dari data peta (kabel tersambung), bukan dari antarmuka SNMP
function PortSummary({ id, name }: { id: string; name: string }) {
  const data = useDataStore((s) => s.data)
  const p = data?.devices.features.find((x) => x.properties.id === id)?.properties
  const u = p && data ? portUsage(p, data.links) : undefined
  return (
    <MetadataListItem label="Port fisik di peta">
      <span className={cx('tabular-nums', u?.over ? 'text-(--color-error)' : 'text-(--color-fg)')}>
        {u?.total
          ? `${u.used}/${u.total}, sisa ${u.free}${u.over ? ' (kabel melebihi port)' : ''}`
          : u?.used
            ? `${u.used} kabel, kapasitas belum diisi`
            : 'Belum dipetakan'}
      </span>
      {u?.total ? (
        <ProgressBar
          value={u.pct ?? 0}
          variant={u.over ? 'error' : nearlyFull(u) ? 'warning' : 'neutral'}
          label={`Port fisik terpakai ${name}`}
          isLabelHidden
        />
      ) : null}
    </MetadataListItem>
  )
}

function ActiveAlarmBanner({ id }: { id: string }) {
  const alarms = useAlarms((s) => s.active)
  const role = useMe((s) => s.role)
  const alarm = alarms.find((a) => a.device === id && a.state !== 'resolved')
  const phone = usePhone()
  const pend = usePending((s) => s.ops.find((o) => o.target === `alarm:${alarm?.id}`))
  if (!alarm) return null

  const open = isOpen(alarm)

  // Tampil seketika; gagal ditangani watch() di alarms.ts (toast + Coba lagi)
  const handleAck = () => {
    alarmAction(alarm.id, 'ack')
    toast.success('Alarm ditandai sedang ditangani')
  }

  // Gagal ditampilkan inline di bawah status; toast + Coba lagi tetap dari watch() di alarms.ts
  const failed = pend?.status === 'failed'
  const title = open ? 'Alarm terbuka' : alarm.suppressed ? 'Diredam pemeliharaan' : `Ditangani${alarm.ack_by ? ` oleh ${alarm.ack_by}` : ''}`

  const actions = (
    <span className="flex flex-wrap items-center gap-2">
      {open && canEdit(role) && <Button size="sm" variant="primary" label="Tangani" onClick={handleAck} />}
      <Button size="sm" variant="secondary" label="Buka di Alarm" href="/alarm" as={SpaLink} />
    </span>
  )

  return (
    <div role="region" data-pending={pend?.status} aria-label="Status alarm perangkat">
      <Banner
        status={open ? 'error' : alarm.suppressed ? 'warning' : 'info'}
        collapsible={false}
        title={title}
        description={
          <span className="flex flex-col gap-1">
            <span>{alarm.note || `Gangguan aktif (${alarmKindLabel(alarm.kind)})`}</span>
            {failed && <span className="text-(--color-error)">Gagal menandai ditangani: {pend?.error}</span>}
            {/* Ponsel: tombol di bawah teks; di samping, judulnya tinggal selebar beberapa huruf */}
            {phone && actions}
          </span>
        }
        endContent={phone ? undefined : actions}
      />
    </div>
  )
}

function Why({ d }: { d: Detail }) {
  const a = d.anomaly
  if (!a) return null
  const tone: Tone = a.severity === 'critical' ? 'error' : 'warning'
  const max = Math.max(...a.features.map((f) => f.value), 0.5)
  return (
    <Panel
      title="Kenapa perangkat ini ditandai?"
      subtitle={a.detail}
      meta={
        <span className="flex flex-col items-start @md:items-end">
          <span className={cx('text-value font-figure tabular-nums', tone === 'error' ? 'text-(--color-error)' : 'text-(--color-warning)')}>
            {num(a.score, 2)}
          </span>
          <span className="text-caption tabular-nums">skor anomali, ambang {num(a.threshold, 2)}</span>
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
      <div className="flex flex-col gap-3 rule-t pt-3">
        <div className="flex items-center justify-between gap-3 text-body">
          <span className="text-(--color-fg)">Kontribusi fitur ke skor</span>
          <span className="text-caption tabular-nums text-(--color-muted)">
            Total {num(a.score, 2)}, skala 0 sampai {num(max, 2)}
          </span>
        </div>
        <ul className="flex flex-col gap-3">
          {a.features.map((f, i) => (
            <li key={f.name} className="grid grid-cols-[minmax(0,14rem)_1fr_3rem] items-center gap-4 text-body max-sm:grid-cols-[1fr_3rem] max-sm:gap-x-3 max-sm:gap-y-1">
              <span className="truncate text-(--color-fg)">{f.name}</span>
              <span className="max-sm:order-3 max-sm:col-span-2">
                <ProgressBar value={(f.value / (max <= 0.5 ? 0.5 : max)) * 100} variant={i === 0 ? 'accent' : 'neutral'} label={`Kontribusi ${f.name}`} isLabelHidden />
              </span>
              <span className={cx('text-right tabular-nums', i === 0 ? 'text-(--color-accent)' : 'text-(--color-fg)')}>
                {num(f.value, 2)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  )
}

type PortRow = Detail['ports']['rows'][number]

const PORT_PREVIEW = 5

function Ports({ d, className }: { d: Detail; className?: string }) {
  const [filter, setFilter] = useState<'all' | 'issue'>('all')
  const [expanded, setExpanded] = useState(false)
  const issueCount = d.ports.rows.filter((p) => p.status !== 'up' || p.errors !== '0').length
  const filtered = filter === 'issue' ? d.ports.rows.filter((p) => p.status !== 'up' || p.errors !== '0') : d.ports.rows
  // H17: lima baris pertama, lalu tombol Tampilkan semua (N) bila port lebih banyak
  const rows = expanded ? filtered : filtered.slice(0, PORT_PREVIEW)
  const more = filtered.length - rows.length

  return (
    <Panel
      className={className}
      title="Antarmuka dan port"
      subtitle="Data utilisasi dan error per antarmuka perangkat"
      meta={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Meta className="tabular-nums" items={[`${d.ports.total} port`, `${rows.length} ditampilkan`]} />
          {issueCount > 0 && (
            <TabList role="tablist" aria-label="Saring antarmuka" value={filter} onChange={(v) => setFilter(v as 'all' | 'issue')} size="sm">
              <Tab value="all" label="Semua" />
              <Tab value="issue" label={`Bermasalah (${issueCount})`} />
            </TabList>
          )}
        </div>
      }
    >
      {/* Tabel hanya bila wadah >= 36rem (DT2); di bawahnya baris kartu, tanpa gulir horizontal */}
      <div className="@container">
      <div role="region" aria-label="Tabel antarmuka dan port" className="hidden @xl:block">
        <Table
          data={rows}
          idKey="name"
          density="compact"
          emptyState={
            <EmptyState
              isCompact
              title="Tidak ada antarmuka untuk ditampilkan"
              description={filter === 'issue' ? 'Semua antarmuka beroperasi normal tanpa error.' : 'Belum ada data antarmuka dari perangkat ini.'}
            />
          }
          columns={[
            { key: 'name', header: 'Antarmuka', renderCell: (p: PortRow) => p.name },
            { key: 'vlan', header: 'VLAN', renderCell: (p: PortRow) => <span className="font-mono text-(--color-muted)">{p.vlan}</span> },
            { key: 'status', header: 'Status', renderCell: (p: PortRow) => <DeviceStatus tone={PORT_STATUS[p.status].tone} label={PORT_STATUS[p.status].label} /> },
            { key: 'util', header: 'Utilisasi', align: 'end', renderCell: (p: PortRow) => <span className="tabular-nums">{pct(p.utilPct, 0)}</span> },
            {
              key: 'errors',
              header: 'Galat',
              align: 'end',
              renderCell: (p: PortRow) => <span className={cx('tabular-nums', p.errors === '0' ? 'text-(--color-muted)' : 'text-(--color-error)')}>{p.errors}</span>,
            },
          ]}
        />
      </div>
      <div className="@xl:hidden">
        {rows.length ? (
          <ul aria-label="Daftar antarmuka dan port" className="-my-2.5 divide-rule">
            {rows.map((p) => (
              <ListRow
                key={p.name}
                as="li"
                className="py-2.5"
                lead={<StatusDot variant={DOT[PORT_STATUS[p.status].tone]} label={PORT_STATUS[p.status].label} />}
                title={p.name}
                meta={
                  <Meta
                    items={[
                      PORT_STATUS[p.status].label,
                      <Fragment key="vlan">VLAN <span className="font-mono">{p.vlan}</span></Fragment>,
                      <span key="err" className={p.errors === '0' ? undefined : 'text-(--color-error)'}>{p.errors} galat</span>,
                    ]}
                    lastTitle={`${p.errors} galat`}
                  />
                }
                trail={pct(p.utilPct, 0)}
                trailSub="utilisasi"
              />
            ))}
          </ul>
        ) : (
          <EmptyState
            isCompact
            title="Tidak ada antarmuka untuk ditampilkan"
            description={filter === 'issue' ? 'Semua antarmuka beroperasi normal tanpa error.' : 'Belum ada data antarmuka dari perangkat ini.'}
          />
        )}
      </div>
      {(more > 0 || (expanded && filtered.length > PORT_PREVIEW)) && (
        <div className="pt-3">
          <Button
            size="sm"
            variant="ghost"
            label={expanded ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${filtered.length})`}
            onClick={() => setExpanded((v) => !v)}
          />
        </div>
      )}
      </div>
    </Panel>
  )
}

function Recommendations({ d, className }: { d: Detail; className?: string }) {
  return (
    <Panel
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
                className="flex size-6 shrink-0 items-center justify-center rounded-chip border border-(--color-border) text-caption tabular-nums text-(--color-fg)"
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
        <EmptyState isCompact title="Tidak ada tindakan mendesak" description="Perangkat tidak memerlukan intervensi saat ini." />
      )}
    </Panel>
  )
}

function DetailSkeleton() {
  return (
    <div role="status" aria-label="Memuat detail perangkat" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton width={192} height={28} />
        <Skeleton width={256} height={16} />
      </div>
      <div className="grid grid-cols-2 gap-px">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} height={80} radius={0} index={i} />)}
      </div>
      <Skeleton height={192} radius={3} />
      <div aria-label="Memuat tabel antarmuka" className="flex flex-col gap-2">
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={28} index={i} />)}
      </div>
      <span className="sr-only">Memuat detail perangkat…</span>
    </div>
  )
}

export default function DeviceDetailPane({ id, onClose }: { id: string; onClose: () => void }) {
  const { d, missing, error, retry } = useDetail(id)
  const maint = useAlarms((s) => s.maint)
  const [copied, setCopied] = useState(false)
  // Konsol hanya untuk admin (server juga menolak selain admin)
  const admin = useMe((st) => st.role) === 'admin'
  const [tabParam, setTab] = useQueryState<'ringkasan' | 'konsol'>('tab', 'ringkasan', ['ringkasan', 'konsol'])
  const tab = admin ? tabParam : 'ringkasan'

  const mapHref = `/digital-twin?node=${encodeURIComponent(id)}`
  const toMap = <Button size="md" variant="secondary" icon={<MapIcon aria-hidden="true" className="size-4" />} label="Lihat di peta" href={mapHref} as={SpaLink} />

  // Padding dan lebar maksimum panel; di layar lebar konten tidak melar sampai tepi
  const frame = 'mx-auto flex w-full max-w-[960px] flex-col gap-4 p-4 sm:p-6'

  if (missing) {
    return (
      <div className={frame}>
        <EmptyState
          title="Perangkat tidak ditemukan"
          description={`Tidak ada perangkat dengan ID ${id} di peta. Mungkin sudah dihapus atau diganti namanya.`}
          actions={<Button variant="secondary" label="Kembali ke daftar perangkat" onClick={onClose} />}
        />
      </div>
    )
  }

  if (!d) {
    return (
      <div className={frame}>
        {error ? (
          <Banner
            status="error"
            collapsible={false}
            title="Gagal memuat detail perangkat"
            description={`Server tidak merespons (${error}).`}
            endContent={<Button size="sm" variant="secondary" label="Coba lagi" onClick={retry} />}
          />
        ) : (
          <DetailSkeleton />
        )}
      </div>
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

  return (
    <div className={cx(frame, 'fade-in')}>
      {error && (
        <Banner
          status="warning"
          collapsible={false}
          title="Sinkronisasi terbaru gagal"
          description={`Menampilkan data terakhir (${error}).`}
          endContent={<Button size="sm" variant="secondary" label="Coba lagi" onClick={retry} />}
        />
      )}

      <PageHeader
        title={
          <span className="inline-flex min-w-0 items-center gap-2.5">
            <DeviceIcon type={d.device.type} className="size-5 shrink-0" />
            <span className="min-w-0 break-words">{d.device.name}</span>
          </span>
        }
        badge={<DeviceStatus tone={statusTone} />}
        subtitle={
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {d.device.ip ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-ctl bg-(--color-surface) py-0.5 pr-0.5 pl-2 font-mono text-caption text-(--color-fg)">
                <span>{d.device.ip}</span>
                <IconButton
                  size="sm"
                  variant="ghost"
                  label={`Salin IP ${d.device.ip}`}
                  onClick={() => void copyIp()}
                  icon={copied ? <Check aria-hidden="true" className="size-4 shrink-0 text-(--color-success)" /> : <Copy aria-hidden="true" className="size-4" />}
                />
              </span>
            ) : (
              <span className="text-caption">tanpa IP</span>
            )}
            <Meta
              // M7: lokasi boleh dua baris di ponsel (pindah utuh, bukan patah di tengah kata); H16: tanpa akhiran (salin)
              className="flex-1 max-sm:flex-wrap max-sm:[&>span]:shrink max-sm:[&>span]:whitespace-normal"
              items={[d.info.role, `${stripCopy(d.device.buildingName)} ${stripCopy(d.device.floorName)}`, stripCopy(d.device.room)]}
            />
          </span>
        }
        actions={toMap}
      />

      <ActiveAlarmBanner id={id} />

      {admin && (
        <TabList role="tablist" aria-label="Bagian detail perangkat" value={tab} onChange={(v) => setTab(v as 'ringkasan' | 'konsol')}>
          <Tab value="ringkasan" label="Ringkasan" />
          <Tab value="konsol" label="Konsol" />
        </TabList>
      )}

      {tab === 'konsol' ? <DeviceConsole key={id} id={id} name={d.device.name} /> : (<>
      <StatStrip
        fit
        label={`Ringkasan ${d.device.name}`}
        items={[
          {
            id: 'cpu',
            label: 'CPU',
            value: pct(s.cpu, 0),
            delta: sign(s.cpuDelta, (n) => pct(n, 0)),
            tone: s.cpuDelta > 10 ? 'negative' : 'neutral',
            note: `rata-rata 7 hari ${pct(s.cpuAvg7d, 0)}`,
          },
          {
            id: 'mem',
            label: 'Memori',
            value: pct(s.mem, 0),
            delta: sign(s.memDelta, (n) => pct(n, 0)),
            tone: 'neutral',
            note: `dari ${unit(s.memTotalGb, 'GB', 0)}`,
          },
          {
            id: 'lat',
            label: 'Latensi ke core',
            value: d.device.latencyMs === null ? 'timeout' : unit(s.latency, 'ms', 1),
            delta: d.device.latencyMs === null ? undefined : sign(s.latencyDelta, (n) => unit(n, 'ms', 1)),
            tone: d.device.latencyMs === null || s.latencyDelta > 5 ? 'negative' : 'neutral',
            note: `baseline ${unit(s.baseline, 'ms', 1)}`,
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
        <Why d={d} />
      ) : (
        <ListRow
          role="status"
          className="rounded-card bg-(--color-surface) px-4 py-3"
          lead={<StatusDot variant="success" label="Pola normal" />}
          title={`Tidak ada anomali di atas ambang ${num(0.8, 2)}`}
          meta={<Meta items={['Pola normal', 'Pemantauan trafik, latensi, dan pola klien aktif']} />}
        />
      )}

      <Ports d={d} />
      {(d.anomaly || d.recommendations.length > 0) && <Recommendations d={d} />}
      <Location id={id} d={d} />

      <Panel title="Info perangkat">
        <MetadataList label={{ position: 'start', width: '9rem' }}>
          <MetadataListItem label="Peran">{d.info.role}</MetadataListItem>
          <MetadataListItem label="Model">{d.info.model}</MetadataListItem>
          <MetadataListItem label="Firmware">{d.info.firmware}</MetadataListItem>
          <MetadataListItem label="VLAN"><span className="font-mono">{d.info.vlans}</span></MetadataListItem>
          <MetadataListItem label="Uplink">{d.info.uplink}</MetadataListItem>
          <MetadataListItem label="Polling">{d.info.polling}</MetadataListItem>
          <PortSummary id={id} name={d.device.name} />
        </MetadataList>
      </Panel>
      </>)}
    </div>
  )
}

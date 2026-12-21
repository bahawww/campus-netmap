// Detail perangkat kanonis, tiga tata letak:
// - panel: kanan 400 di halaman Perangkat (/perangkat/:id). Identitas, kotak status, pita 3 angka, latensi 24 jam, peta
//   port, info; kaki menempel: Buka halaman perangkat, lalu Di twin / Ubah / Konsol.
// - page: halaman perangkat lebar (?lihat=halaman, atau tab Konsol) dengan tab Ringkasan / Port / Konsol.
// - phone: halaman sendiri dengan tombol kembali, Buka alarm + Lihat di twin, segmen Ringkasan / Port / Konsol.
// Lokasi di digital twin dipratinjau tanpa membocorkan seleksi global ke /digital-twin.
import { DataState } from '../components/DataState'
import { Fragment, useCallback, useEffect, useState, type AnchorHTMLAttributes } from 'react'
import { MapProvider } from 'react-map-gl/maplibre'
import { ArrowRight, Check, Copy, ExternalLink, Info, MapPin, Pencil, SquareTerminal, X } from '../icons'
import { alarmAction, isOpen, useAlarms } from '../alarms'
import { usePending } from '../pending'
import { canEdit, useMe } from '../collab'
import { isIPv4 } from '../checks'
import { linkMeta } from '../links'
import { poeUsage } from '../poe'
import { formatRackSummary, rackName } from '../rack'
import MapView from '../components/MapView'
import PortGrid from '../components/PortGrid'
import { LazyRackElevation } from '../components/RackSection'
import { DeviceStatus, type DeviceStatusTone } from '../components/DeviceStatus'
import { PageHeader } from '../components/PageHeader'
import { ListRow, Meta } from '../components/Row'
import { Notice } from '../components/Notice'
import { DeviceConsole } from '../components/DeviceConsole'
import { toast } from '../toast'
import { retryData, useDataStore } from '../dataStore'
import { AreaChart } from '../formwork/AreaChart'
import { type Tone } from '../formwork/styles'
import { Panel } from '../components/Panel'
import { authed, fmtAgo, history, useLiveDevices, type HourStat } from '../live'
import { useMetrics } from '../metrics/client'
import type { DeviceDetail as Detail, Health } from '../metrics/types'
import { nearlyFull, portUsage } from '../ports'
import { devicePath, navigate, onLinkClick, useQueryState } from '../router'
import { PhoneBack } from '../shell/Shell'
import { useMapStore } from '../store'
import { num, pct, unit } from '../format'
import { alarmKindLabel, LINK_KIND_LABEL, STATUS_LABEL, stripCopy } from '../labels'
import type { DeviceProps } from '../types'
import { EmptyFigure } from '../components/EmptyFigure'
import { cn } from '../ui/cn'
import { Button, EmptyState, IconButton, MetadataList, MetadataListItem, ProgressBar, SegmentedControl, SegmentedControlItem, Skeleton, StatusDot, Tab, Table, TabList } from '../ui'
import { median, reason, TYPE_LABEL, type DeviceRow, type RowTone } from './devicesModel'
import { ActionMenu, StatusGlyph, TypeTile } from './deviceGlyphs'
import './DeviceDetail.css'

// Tautan untuk Button: tetap navigasi SPA dengan transisi tampilan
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
  anomaly: { tone: 'warning', label: 'Peringatan' },
}

const DOT: Record<DeviceStatusTone, 'success' | 'warning' | 'error' | 'neutral'> = {
  up: 'success',
  warning: 'warning',
  down: 'error',
  unknown: 'neutral',
}

type DevicePropsExt = DeviceProps & { vendor?: string; poweredBy?: string; mgmtVlan?: number }
interface SiteConfig {
  campusName?: string
  shortName?: string
  slaTarget?: number
  librenmsUrlTemplate?: string
  backupUrlTemplate?: string
}

function safeExternalUrl(template: string, vars: Record<string, string>): string | null {
  const filled = template.replace(/\{(\w+)\}/g, (_m, k: string) => {
    const val = vars[k] ?? ''
    return k === 'ip' ? val : encodeURIComponent(val)
  }).trim()
  if (!filled || /\s/.test(filled)) return null
  return /^(?:https?:\/\/|ssh:\/\/)/i.test(filled) ? filled : null
}

function useSiteConfig(): SiteConfig | null {
  const [site, setSite] = useState<SiteConfig | null>(null)
  useEffect(() => {
    let alive = true
    fetch('/api/site')
      .then(authed)
      .then(async (r) => {
        if (!alive || !r.ok) return
        const j = (await r.json()) as SiteConfig
        if (alive && j && typeof j === 'object') setSite(j)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [])
  return site
}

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
        <Button size="sm" variant="ghost" label="Buka di peta penuh" href={href} as={SpaLink} endContent={<ArrowRight aria-hidden="true" size={16} className="shrink-0" />} />
      }
    >
      <div
        className="relative h-55 overflow-hidden rounded-panel border border-line bg-surface"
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
                <Skeleton height="100%" radius={3} />
                <span className="sr-only">Memuat lokasi peta…</span>
              </div>
            }
          />
        ) : f ? (
          <MapProvider>
            <MapView {...data} preview initialCamera={{ center: f.geometry.coordinates as [number, number], zoom: 19.5 }} />
          </MapProvider>
        ) : (
          <div className="flex h-full items-center justify-center p-4 text-center text-fg-muted text-body">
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
      <span className={cn('tabular-nums', u?.over ? 'text-status-danger' : 'text-fg')}>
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
          <span className={cn('text-heading font-emphasis tabular-nums', tone === 'error' ? 'text-status-danger' : 'text-status-warn')}>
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
          { name: 'Nilai', values: a.series, tone: 'accent', label: `Nilai ${num(a.series[a.series.length - 1] ?? 0, 1)} ${a.unit}` },
          { name: 'Baseline', values: a.baselineSeries, tone: 'neutral', label: `Baseline ${num(a.baselineSeries[a.baselineSeries.length - 1] ?? 0, 1)} ${a.unit}` },
        ]}
      />
      <div className="flex flex-col gap-3 pt-3 rule-t">
        <div className="flex flex-wrap items-baseline justify-between gap-1 gap-x-3 text-body">
          <span className="text-fg">Kontribusi fitur ke skor</span>
          <span className="text-caption tabular-nums text-fg-muted">
            Bar per fitur, skala 0–{num(max, 2)}
          </span>
        </div>
        <ul className="flex flex-col gap-3">
          {a.features.map((f, i) => (
            <li key={f.name} className="nm-feat grid items-center gap-4 text-body max-sm:gap-x-3 max-sm:gap-y-1">
              <span className="truncate text-fg">{f.name}</span>
              <span className="max-sm:order-3 max-sm:col-span-2">
                <ProgressBar value={(f.value / (max <= 0.5 ? 0.5 : max)) * 100} variant={i === 0 ? 'accent' : 'neutral'} label={`Kontribusi ${f.name}`} isLabelHidden />
              </span>
              <span className={cn('text-right tabular-nums', i === 0 ? 'text-interactive' : 'text-fg')}>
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

function Ports({ d, devProps, className }: { d: Detail; devProps?: DevicePropsExt; className?: string }) {
  const data = useDataStore((s) => s.data)
  const [filter, setFilter] = useState<'all' | 'issue'>('all')
  const [expanded, setExpanded] = useState(false)
  const issueCount = d.ports.rows.filter((p) => p.status !== 'up' || p.errors !== '0').length
  const filtered = filter === 'issue' ? d.ports.rows.filter((p) => p.status !== 'up' || p.errors !== '0') : d.ports.rows
  // H17: lima baris pertama, lalu tombol Tampilkan semua (N) bila port lebih banyak
  const rows = expanded ? filtered : filtered.slice(0, PORT_PREVIEW)
  const more = filtered.length - rows.length
  const names = data ? Object.fromEntries(data.devices.features.map((f) => [f.properties.id, f.properties.name])) : {}
  const poe = devProps && data ? poeUsage(devProps.id, data.devices.features, data.links) : null
  const showPoe = poe !== null && (poe.budget !== null || poe.used > 0)

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {devProps && data && (devProps.ports || data.links.some((l) => l.a === devProps.id || l.b === devProps.id) || showPoe) && (
        <Panel title="Panel fisik dan PoE" subtitle="Status port kabel yang dipetakan dan anggaran daya PoE">
          <PortGrid dev={devProps} links={data.links} names={names} devices={data.devices.features} />
        </Panel>
      )}
      <Panel
        title="Antarmuka dan port"
      subtitle="Data utilisasi dan error per antarmuka perangkat"
      meta={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Meta className="tabular-nums" items={[`${d.ports.total} port`, `${rows.length} ditampilkan`]} />
          {issueCount > 0 && (
            <SegmentedControl label="Saring antarmuka" size="sm" value={filter} onChange={(v) => setFilter(v as 'all' | 'issue')}>
              <SegmentedControlItem value="all" label="Semua" />
              <SegmentedControlItem value="issue" label={`Bermasalah ${issueCount}`} />
            </SegmentedControl>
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
            <EmptyState icon={<EmptyFigure name="Patch" label="Patch: tidak ada antarmuka" />}
              isCompact
              title="Tidak ada antarmuka untuk ditampilkan"
              description={filter === 'issue' ? 'Semua antarmuka beroperasi normal tanpa error.' : 'Belum ada data antarmuka dari perangkat ini.'}
            />
          }
          columns={[
            { key: 'name', header: 'Antarmuka', renderCell: (p: PortRow) => p.name },
            { key: 'vlan', header: 'VLAN', renderCell: (p: PortRow) => <span className="tabular-nums text-fg-muted">{p.vlan}</span> },
            { key: 'status', header: 'Status', renderCell: (p: PortRow) => <DeviceStatus tone={PORT_STATUS[p.status].tone} label={PORT_STATUS[p.status].label} /> },
            { key: 'util', header: 'Utilisasi', align: 'end', renderCell: (p: PortRow) => <span className="tabular-nums">{pct(p.utilPct, 0)}</span> },
            {
              key: 'errors',
              header: 'Galat',
              align: 'end',
              renderCell: (p: PortRow) => <span className={cn('tabular-nums', p.errors === '0' ? 'text-fg-muted' : 'text-status-danger')}>{p.errors}</span>,
            },
          ]}
        />
      </div>
      <div className="@xl:hidden">
        {rows.length ? (
          <ul aria-label="Daftar antarmuka dan port" className={cn('nm-divide-rule', '-my-3')}>
            {rows.map((p) => (
              <ListRow
                key={p.name}
                as="li"
                className="py-3"
                lead={<StatusDot variant={DOT[PORT_STATUS[p.status].tone]} label={PORT_STATUS[p.status].label} />}
                title={p.name}
                meta={
                  <Meta
                    items={[
                      PORT_STATUS[p.status].label,
                      <Fragment key="vlan">VLAN <span className="tabular-nums">{p.vlan}</span></Fragment>,
                      <span key="err" className={cn(p.errors !== '0' && 'text-status-danger')}>{p.errors} galat</span>,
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
          <EmptyState icon={<EmptyFigure name="Patch" label="Patch: tidak ada antarmuka" />}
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
    </div>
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
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-pill border border-line-strong text-caption text-fg tabular-nums"
              >
                {i + 1}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-body text-fg">{r.title}</span>
                <span className="text-caption text-fg-muted">{r.detail}</span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState icon={<EmptyFigure name="Hub" label="Hub: tidak ada tindakan mendesak" />} isCompact title="Tidak ada tindakan mendesak" description="Perangkat tidak memerlukan intervensi saat ini." />
      )}
    </Panel>
  )
}

// Jam lokal "14.51" (titik, gaya Indonesia)
const clock = (t: number) => {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`
}

const BOX: Partial<Record<RowTone, string>> = {
  down: 'bg-status-danger-surface',
  warning: 'bg-status-warn-surface',
}

/** Kotak status di bawah judul: kenapa perangkat ini bermasalah dan alarm yang menyertainya (Akui, Buka alarm). */
function StatusBox({ id, row, tone, health, hasAlarmLink = true }: { id: string; row?: DeviceRow; tone: RowTone; health: Health; hasAlarmLink?: boolean }) {
  const alarms = useAlarms((s) => s.active)
  const role = useMe((s) => s.role)
  const alarm = alarms.find((a) => a.device === id && a.state !== 'resolved')
  const pend = usePending((s) => s.ops.find((o) => o.target === `alarm:${alarm?.id}`))
  const recovered = tone === 'up' || tone === 'warning' || tone === 'unknown' ? !!alarm && (health === 'online' || health === 'warning') : false
  if (!alarm && (tone === 'up' || tone === 'unknown')) return null

  const open = alarm ? isOpen(alarm) : false
  // Tampil seketika; gagal ditangani watch() di alarms.ts (toast + Coba lagi)
  const handleAck = () => {
    if (!alarm) return
    alarmAction(alarm.id, 'ack')
    toast.success('Alarm ditandai sedang ditangani')
  }
  // Gagal ditampilkan inline di bawah status; toast + Coba lagi tetap dari watch() di alarms.ts
  const failed = pend?.status === 'failed'
  const by = alarm?.ack_by ? ` oleh ${alarm.ack_by}` : ''
  const ago = row?.since ? `${clock(row.since)}, ${fmtAgo(row.since)}` : ''

  const title = recovered
    ? 'Pulih, alarm belum ditutup'
    : tone === 'down' ? (ago ? `Mati sejak ${ago}` : 'Mati')
      : tone === 'cut' ? (row?.parentName ? `Terputus di bawah ${row.parentName}` : 'Terputus')
        : tone === 'warning' ? `Peringatan: ${row ? reason(row, (v) => unit(v, 'ms', 0)).toLowerCase() : 'pola tidak biasa'}`
          : alarm && !open ? `Ditangani${by}` : 'Alarm terbuka'
  const desc = recovered
    ? `Perangkat aktif kembali (${STATUS_LABEL[HEALTH_TONE[health]]}). Gangguan sebelumnya: ${alarm ? alarmKindLabel(alarm.kind) : '-'}${open ? '' : `, ditangani${by}`}.`
    : tone === 'cut'
      ? `Perangkat ini tidak terjangkau karena ${row?.parentName ?? 'perangkat di atasnya'} mati. Tidak dihitung sebagai mati; pulihkan perangkat di atasnya dulu.`
      : alarm
        ? [`Gangguan aktif (${alarmKindLabel(alarm.kind)})`, !open ? `Ditangani${by}.` : ''].filter(Boolean).join('. ')
        : tone === 'down'
          ? `Tidak menjawab ping${row?.cutCount ? `; ${row.cutCount} ${row.cutAp ? 'AP' : 'perangkat'} di bawahnya ikut terputus` : ''}.`
          : 'Skor anomali di atas ambang. Lihat penjelasan di bawah.'
  const tint = recovered ? 'bg-surface-subtle' : (BOX[tone] ?? 'bg-surface-subtle')
  const text = recovered ? 'text-fg' : tone === 'down' ? 'text-status-danger' : tone === 'warning' ? 'text-status-warn' : 'text-fg'

  return (
    // Mockup .alert: radius 12, padding 12/16, ikon 18 (di sini 20 = skala ikon), judul 14/500, teks dan tautan 13
    <div role="region" data-pending={pend?.status} aria-label="Status alarm perangkat" className={cn('flex items-start gap-3 rounded-panel px-4 py-3', tint)}>
      <span className="flex h-5 shrink-0 items-center"><StatusGlyph tone={recovered ? 'up' : tone} className="size-5" /></span>
      <div className="flex min-w-0 flex-col">
        <p className={cn('text-body font-emphasis tabular-nums slashed-zero', text)}>{title}</p>
        <p className="text-caption text-fg-muted">{desc}</p>
        {failed && <span className="text-caption text-status-danger">Gagal menandai ditangani: {pend?.error}</span>}
        {alarm && (hasAlarmLink || (open && canEdit(role))) && (
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-caption">
            {hasAlarmLink && (
              <a href={`/alarm/${alarm.id}`} onClick={(e) => onLinkClick(e, { transition: true })} className="inline-flex items-center gap-1 rounded-badge text-interactive underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive">
                Buka alarm #{alarm.id}
                <ArrowRight aria-hidden="true" size={16} className="shrink-0" />
              </a>
            )}
            {open && canEdit(role) && <Button size="sm" variant="ghost" label="Akui" onClick={handleAck} />}
          </span>
        )}
      </div>
    </div>
  )
}

/** Riwayat per jam dari server: latensi 24 jam dan uptime 7 hari. Diulang saat metrik tersinkron. */
function useHistory(id: string) {
  const at = useMetrics((s) => s.at)
  const [h, setH] = useState<{ id: string; day?: HourStat[]; week?: HourStat[] }>({ id })
  useEffect(() => {
    let alive = true
    history(id, 168).then(
      (week) => { if (alive) setH({ id, week, day: week.slice(-24) }) },
      () => { if (alive) setH({ id }) },
    )
    return () => { alive = false }
  }, [id, at])
  return h.id === id ? h : { id }
}

const uptimeOf = (hs?: HourStat[]) => {
  const n = (hs ?? []).reduce((a, x) => a + x.n, 0)
  return n ? ((hs ?? []).reduce((a, x) => a + x.up, 0) / n) * 100 : null
}

/** Tiga angka di bawah status: uptime 7 hari, paket hilang, port aktif. Garis atas-bawah selebar panel, pemisah tegak. */
// Mockup .dband: sel padding 12/16 (sel pertama 24 di panel, 0 di ponsel/halaman), label 12, angka 20/28
function Band({ items, inset }: { items: { label: string; value: string; tone?: 'error' | 'warning' }[]; inset: 'panel' | 'none' }) {
  return (
    <dl className="grid grid-cols-3 rule-t rule-b">
      {items.map((it, i) => {
        const [main, rest] = it.value.includes('/') ? it.value.split('/') : [it.value, undefined]
        return (
          <div key={it.label} className={cn('flex min-w-0 flex-col gap-1 py-3', i > 0 && 'rule-l', inset === 'panel' ? (i > 0 ? 'px-4' : 'ps-6 pe-4') : i > 0 ? 'px-3' : 'pe-3')}>
            <dt className="truncate text-caption text-fg-muted">{it.label}</dt>
            <dd className={cn('text-heading tabular-nums slashed-zero', it.tone === 'error' ? 'text-status-danger' : it.tone === 'warning' ? 'text-status-warn' : 'text-fg')}>
              {main}{rest !== undefined && <span className="text-body text-fg-muted">/{rest}</span>}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

function LatencyChart({ name, day, dead, since, hasMedian }: { name: string; day?: HourStat[]; dead: boolean; since?: number; hasMedian: boolean }) {
  const pts = (day ?? []).filter((x) => x.n > 0)
  const vals = pts.map((x) => x.avg ?? 0)
  const last = [...pts].reverse().find((x) => x.avg !== null)?.avg
  const med = median(pts.map((x) => x.avg).filter((v): v is number => typeof v === 'number'))
  const ms = (v: number) => unit(v, 'ms', v < 10 ? 1 : 0)
  // "median 3,1 ms · putus 14.51" (desktop); ponsel cukup "putus 14.51"
  const meta = [hasMedian && med !== null ? `median ${ms(med)}` : '', dead ? (since ? `putus ${clock(since)}` : 'tidak ada balasan') : !hasMedian && last !== null && last !== undefined ? `terakhir ${ms(last)}` : ''].filter(Boolean).join(', ')
  return (
    <section aria-label="Latensi 24 jam" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-caption font-emphasis text-fg">Latensi 24 jam</h3>
        <span className="text-caption tabular-nums slashed-zero text-fg-muted">{meta}</span>
      </div>
      {pts.length > 1 ? (
        <AreaChart
          title={`Latensi 24 jam ${name}`}
          labels={pts.map((x) => clock(x.t))}
          unit=" ms"
          height={120}
          series={[{ name: 'Latensi', values: vals, tone: dead ? 'error' : 'accent', label: `Latensi rata-rata per jam ${name}` }]}
        />
      ) : (
        <p className="rounded-panel bg-surface-subtle px-3 py-4 text-caption text-fg-muted">Belum ada riwayat ping untuk 24 jam terakhir.</p>
      )}
    </section>
  )
}

// Kotak port: terhubung = hijau muda bergaris, peringatan = kuning muda, tidak terhubung = kosong bergaris abu
const PORT_CELL: Record<PortRow['status'], string> = {
  up: 'border-status-ok-dot bg-status-ok-surface',
  down: 'border-line-strong bg-surface',
  warning: 'border-status-warn-dot bg-status-warn-surface',
  anomaly: 'border-status-warn-dot bg-status-warn-surface',
}

/** Peta port ringkas: satu kotak per antarmuka (keadaan terakhir); isi lengkap ada di tab Port. */
function PortMap({ d, at, onAll }: { d: Detail; at?: number; onAll?: () => void }) {
  const rows = d.ports.rows
  if (!rows.length) return null
  const up = rows.filter((p) => p.status === 'up').length
  const warn = rows.filter((p) => p.status === 'warning' || p.status === 'anomaly').length
  const empty = rows.length - up - warn
  const uplink = d.info.uplink?.trim()
  return (
    <section aria-label="Port" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-caption font-emphasis text-fg">Port</h3>
        {at ? <span className="text-caption tabular-nums text-fg-muted">keadaan terakhir {clock(at)}</span> : null}
      </div>
      <ul aria-label={`Status ${rows.length} antarmuka`} className="grid grid-cols-12 gap-1">
        {rows.map((p) => (
          <li key={p.name} title={`${p.name}: ${PORT_STATUS[p.status].label}`} className={cn('h-5 rounded-badge border', PORT_CELL[p.status])}>
            <span className="sr-only">{p.name}: {PORT_STATUS[p.status].label}</span>
          </li>
        ))}
      </ul>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-fg-muted tabular-nums">
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-badge border border-status-ok-dot bg-status-ok-surface" />Terhubung {up}</span>
        {warn > 0 && <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-badge border border-status-warn-dot bg-status-warn-surface" />Peringatan {warn}</span>}
        {empty > 0 && <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-badge border border-line-strong bg-surface" />Kosong {empty}</span>}
        {uplink && <span>Uplink {uplink}</span>}
      </p>
      {onAll && <span><Button size="sm" variant="ghost" label={`Lihat ${rows.length} port`} onClick={onAll} className="-ms-3" /></span>}
    </section>
  )
}

function DetailSkeleton() {
  return (
    <div role="status" aria-label="Memuat detail perangkat" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Skeleton width={40} height={40} radius={4} />
        <div className="flex flex-col gap-2">
          <Skeleton width={192} height={24} />
          <Skeleton width={224} height={16} />
        </div>
      </div>
      <Skeleton height={88} radius={4} />
      <div className="grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} height={64} radius={4} index={i} />)}
      </div>
      <Skeleton height={144} radius={4} />
      <div aria-label="Memuat tabel antarmuka" className="flex flex-col gap-2">
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={28} index={i} />)}
      </div>
      <span className="sr-only">Memuat detail perangkat…</span>
    </div>
  )
}

export type DetailTab = 'ringkasan' | 'port' | 'konsol'
const TAB_VALS = ['ringkasan', 'port', 'konsol'] as const
const HEALTH_ROW: Record<DeviceStatusTone, RowTone> = { up: 'up', down: 'down', warning: 'warning', unknown: 'unknown' }

export type DetailLayout = 'panel' | 'page' | 'phone'

export default function DeviceDetailPane({ id, onClose, onEdit, onPage, layout = 'panel', row }: {
  id: string
  onClose: () => void
  onEdit?: () => void
  onPage?: (tab?: DetailTab) => void // panel: buka halaman perangkat lebar (opsional langsung ke satu tab)
  layout?: DetailLayout
  row?: DeviceRow // baris daftar (status terputus, sejak kapan); tanpa ini status dihitung dari ping dan metrik
}) {
  const { d, missing, error, retry } = useDetail(id)
  const hist = useHistory(id)
  const data = useDataStore((s) => s.data)
  const alarms = useAlarms((s) => s.active)
  const metricsAt = useMetrics((s) => s.at)
  const metricsSource = useMetrics((s) => s.summary?.source)
  const liveMap = useLiveDevices()
  const ping = liveMap[id]
  const site = useSiteConfig()
  const [copied, setCopied] = useState(false)
  // Konsol hanya untuk admin (server juga menolak selain admin)
  const admin = useMe((st) => st.role) === 'admin'
  const [tabParam, setTab] = useQueryState<DetailTab>('tab', 'ringkasan', TAB_VALS)
  const phone = layout === 'phone'
  const panel = layout === 'panel'
  // Panel 400 tidak punya tab: Ringkasan saja; Port dan Konsol dibuka di halaman perangkat lebar
  const tab: DetailTab = panel ? 'ringkasan' : !admin && tabParam === 'konsol' ? 'ringkasan' : tabParam
  const pad = phone ? 'pb-2' : panel ? 'px-6 py-6' : 'px-split pt-1 pb-12 sm:pt-4 lg:px-10 lg:pt-8'

  const mapHref = `/digital-twin?node=${encodeURIComponent(id)}`

  // Ponsel: bilah kembali sudah di header selama memuat atau bila perangkat tidak ada (header tidak melompat dari logo)
  const loadingBack = phone ? <PhoneBack label="Perangkat" href="/perangkat" onBack={onClose} /> : null

  if (missing) {
    return (
      <div className={cn('flex w-full flex-col gap-4', pad)}>
        {loadingBack}
        <EmptyState icon={<EmptyFigure name="Query" label="Query: perangkat tidak ditemukan" page />}
          title="Perangkat tidak ditemukan"
          description={`Tidak ada perangkat dengan ID ${id} di peta. Mungkin sudah dihapus atau diganti namanya.`}
          actions={<Button size="md" variant="secondary" label="Kembali ke daftar perangkat" onClick={onClose} />}
        />
      </div>
    )
  }

  if (!d) {
    return (
      <div className={cn('flex w-full flex-col gap-4', pad)}>
        {loadingBack}
        {error ? (
          <Notice
            status="error"
            title="Gagal memuat detail perangkat"
            description={`Server tidak merespons (${error}).`}
            action={<Button size="sm" variant="secondary" label="Coba lagi" onClick={retry} />}
          />
        ) : (
          <DetailSkeleton />
        )}
      </div>
    )
  }

  // Status ping menang atas metrik (dummy): perangkat yang 'Mati' di daftar dan alarm tidak pernah 'Normal' di sini
  const health: Health = ping ? (ping.status === 'down' ? 'down' : d.device.health === 'down' || d.device.health === 'unknown' ? 'online' : d.device.health) : d.device.health
  const statusTone: DeviceStatusTone = HEALTH_TONE[health]
  // Baris daftar tahu "Terputus" (akar masalah ada di atasnya); bila tidak ada, ikuti ping dan metrik
  const tone: RowTone = row && (row.tone === 'cut' || (row.tone === 'down' && statusTone === 'down')) ? row.tone : HEALTH_ROW[statusTone]
  const dead = tone === 'down' || tone === 'cut'
  const s = d.stats
  const alarm = alarms.find((a) => a.device === id && a.state !== 'resolved')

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

  const up7 = uptimeOf(hist.week)
  const loss = row?.lossPct ?? d.device.lossPct ?? null
  const pu = row?.portUse
  const band = [
    { label: 'Uptime 7 hari', value: up7 === null ? '-' : pct(up7, up7 >= 99.95 || up7 < 10 ? 0 : 1), tone: up7 !== null && up7 < 95 ? ('warning' as const) : undefined },
    { label: 'Paket hilang', value: dead ? '100%' : loss === null ? '-' : pct(loss, loss < 10 ? 1 : 0), tone: dead ? ('error' as const) : loss !== null && loss >= 2 ? ('warning' as const) : undefined },
    { label: 'Port aktif', value: pu?.total ? `${pu.used}/${pu.total}` : d.ports.total ? `${d.ports.rows.filter((p) => p.status === 'up').length}/${d.ports.total}` : '-' },
  ]

  const kind = d.info.role || TYPE_LABEL[d.device.type]
  const room = stripCopy(d.device.room)
  const place = [stripCopy(d.device.buildingName), stripCopy(d.device.floorName), room].filter(Boolean).join('\u00a0, ')
  const where = [kind, place].filter(Boolean).join('\u00a0, ')
  // Halaman lebar: identitas lengkap di subjudul (jenis, lokasi, IP, model)
  const whereLong = [where, d.device.ip, d.info.model].filter(Boolean).join('\u00a0, ')

  const consoleNote = !admin ? 'Konsol diagnosis hanya untuk admin.' : dead ? 'Perangkat sedang mati atau terputus. Konsol diagnosis tetap bisa dijalankan untuk ping, traceroute, dan cek port.' : ''

  const devFeature = data?.devices.features.find((x) => x.properties.id === id)
  const devProps = devFeature?.properties as DevicePropsExt | undefined
  const allDevNames = data ? Object.fromEntries(data.devices.features.map((x) => [x.properties.id, x.properties.name])) : {}
  const devById = data ? new Map(data.devices.features.map((x) => [x.properties.id, x])) : null
  const neighbors = data && devFeature && devById
    ? data.links.flatMap((l) => {
        if (l.a !== id && l.b !== id) return []
        const peerId = l.a === id ? l.b : l.a
        const pf = devById.get(peerId)
        if (!pf) return []
        const myPort = l.a === id ? l.portA : l.portB
        const peerPort = l.a === id ? l.portB : l.portA
        return [{ link: l, peer: pf.properties, myPort, peerPort, meta: linkMeta(l, devFeature, pf) }]
      })
    : []
  const poe = devProps && data ? poeUsage(devProps.id, data.devices.features, data.links) : null
  const showPoe = poe !== null && (poe.budget !== null || poe.used > 0)
  const upsSource = devProps?.poweredBy && devById ? devById.get(devProps.poweredBy)?.properties : undefined
  const upsLoads = data && (devProps?.type as string) === 'ups'
    ? data.devices.features.map((x) => x.properties as DevicePropsExt).filter((x) => x.poweredBy === id)
    : []
  const ipTrim = d.device.ip.trim()
  const tplVars = {
    ip: ipTrim,
    host: ipTrim,
    id: d.device.id,
    name: d.device.name,
    librenms: devProps?.librenms ?? ipTrim,
  }
  const externalLinks = [
    ...(isIPv4(ipTrim) ? [{ label: `https://${ipTrim}`, href: `https://${ipTrim}` }, { label: `ssh://${ipTrim}`, href: `ssh://${ipTrim}` }] : []),
    ...(site?.librenmsUrlTemplate ? (() => { const u = safeExternalUrl(site.librenmsUrlTemplate, tplVars); return u ? [{ label: 'LibreNMS', href: u }] : [] })() : []),
    ...(site?.backupUrlTemplate ? (() => { const u = safeExternalUrl(site.backupUrlTemplate, tplVars); return u ? [{ label: 'Backup konfigurasi', href: u }] : [] })() : []),
  ]

  const menu = (
    <ActionMenu
      size={phone || layout === 'page' ? 'md' : 'sm'}
      // Halaman lebar: tombol ⋯ bergaris di samping Lihat di twin (mockup .iconbtn.line)
      variant={layout === 'page' ? 'secondary' : 'ghost'}
      label={`Aksi untuk ${d.device.name}`}
      items={[
        ...(d.device.ip ? [{ id: 'ip', label: 'Salin alamat IP', icon: <Copy size={16} />, onSelect: () => void copyIp() }] : []),
        { id: 'twin', label: 'Lihat di digital twin', icon: <MapPin size={16} />, onSelect: () => navigate(mapHref) },
        ...(onEdit ? [{ id: 'ubah', label: 'Ubah perangkat', onSelect: onEdit }] : []),
        ...(admin && !panel ? [{ id: 'konsol', label: 'Buka konsol diagnosis', onSelect: () => setTab('konsol') }] : []),
        ...(layout === 'page' ? [{ id: 'tutup', label: 'Kembali ke daftar', onSelect: onClose }] : []),
      ]}
    />
  )

  const tabs = phone ? (
    <SegmentedControl label="Bagian detail perangkat" size="md" layout="fill" value={tab} onChange={(v) => setTab(v as DetailTab)} className="w-full">
      <SegmentedControlItem value="ringkasan" label="Ringkasan" />
      <SegmentedControlItem value="port" label="Port" />
      {admin && <SegmentedControlItem value="konsol" label="Konsol" />}
    </SegmentedControl>
  ) : layout === 'page' ? (
    <div className="pb-2 rule-b">
      <TabList aria-label="Bagian detail perangkat" value={tab} onChange={(v) => setTab(v as DetailTab)}>
        <Tab value="ringkasan" label="Ringkasan" />
        <Tab value="port" label="Port" endContent={d.ports.total ? <span className="tabular-nums">{d.ports.total}</span> : undefined} />
        {admin && <Tab value="konsol" label="Konsol" />}
      </TabList>
    </div>
  ) : null

  const info = (
    <MetadataList label={{ position: 'start', width: phone ? '4rem' : '4.5rem' }}>
      <MetadataListItem label="IP">
        {d.device.ip ? (
          <span className="inline-flex items-center gap-1 tabular-nums slashed-zero text-fg">
            <span>{d.device.ip}</span>
            <IconButton
              size="sm"
              variant="ghost"
              label={`Salin IP ${d.device.ip}`}
              onClick={() => void copyIp()}
              icon={copied ? <Check aria-hidden="true" size={16} className="shrink-0 text-status-ok" /> : <Copy aria-hidden="true" size={16} />}
            />
          </span>
        ) : 'tanpa IP'}
      </MetadataListItem>
      <MetadataListItem label="Model">{d.info.model}</MetadataListItem>
      {!phone && <MetadataListItem label="Firmware">{d.info.firmware}</MetadataListItem>}
      <MetadataListItem label="Uplink">{d.info.uplink}</MetadataListItem>
      <MetadataListItem label="Lokasi">
        <span className="inline-flex flex-wrap items-baseline gap-x-3">
          <span>{place || '-'}</span>
          {!phone && <a href={mapHref} onClick={(e) => onLinkClick(e, { transition: true })} className="rounded-badge text-interactive underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive">Lihat di twin</a>}
        </span>
      </MetadataListItem>
      {externalLinks.length > 0 && (
        <MetadataListItem label="Tautan">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {externalLinks.map((lk) => (
              <a
                key={lk.label}
                href={lk.href}
                target={lk.href.startsWith('http') ? '_blank' : undefined}
                rel={lk.href.startsWith('http') ? 'noreferrer' : undefined}
                className="inline-flex items-center gap-1 rounded-badge text-interactive underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive tabular-nums slashed-zero"
              >
                <span>{lk.label}</span>
                <ExternalLink aria-hidden="true" size={14} className="shrink-0" />
              </a>
            ))}
          </span>
        </MetadataListItem>
      )}
    </MetadataList>
  )

  // Data teknis tambahan (tidak ada di mockup ringkas, tetap tersedia di bawah)
  const rfSummary = devProps ? [
    devProps.band ? `${devProps.band} GHz` : '',
    devProps.channel !== undefined ? `kanal ${devProps.channel}` : '',
    devProps.txPower !== undefined ? `${devProps.txPower} dBm` : '',
  ].filter(Boolean).join(', ') : ''
  const technical = (
    <Panel title="Detail teknis">
      <MetadataList label={{ position: 'start', width: '8rem' }}>
        {phone && <MetadataListItem label="Firmware">{d.info.firmware}</MetadataListItem>}
        {devProps?.vendor && <MetadataListItem label="Vendor">{devProps.vendor}</MetadataListItem>}
        <MetadataListItem label="VLAN"><span className="tabular-nums slashed-zero">{d.info.vlans}</span></MetadataListItem>
        {devProps?.mgmtVlan !== undefined && <MetadataListItem label="VLAN manajemen"><span className="tabular-nums slashed-zero">VLAN {devProps.mgmtVlan}</span></MetadataListItem>}
        {rfSummary && <MetadataListItem label="Radio WiFi"><span className="tabular-nums">{rfSummary}</span></MetadataListItem>}
        {devProps && rackName(devProps) && <MetadataListItem label="Rak"><span className="tabular-nums">{formatRackSummary(devProps)}</span></MetadataListItem>}
        {devProps?.poeDrawW !== undefined && <MetadataListItem label="Konsumsi PoE"><span className="tabular-nums">{unit(devProps.poeDrawW, 'W', 1)}</span></MetadataListItem>}
        {devProps?.poweredBy && (
          <MetadataListItem label="Sumber daya UPS">
            {upsSource ? (
              <a href={devicePath(upsSource.id)} onClick={(e) => onLinkClick(e, { transition: true })} className="rounded-badge text-interactive underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive">
                {upsSource.name}
              </a>
            ) : (
              <span className="tabular-nums">{devProps.poweredBy}</span>
            )}
          </MetadataListItem>
        )}
        {upsLoads.length > 0 && (
          <MetadataListItem label="Disuplai UPS">
            <span className="flex flex-wrap gap-x-3 gap-y-1">
              {upsLoads.map((u) => (
                <a key={u.id} href={devicePath(u.id)} onClick={(e) => onLinkClick(e, { transition: true })} className="rounded-badge text-interactive underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive">
                  {u.name}
                </a>
              ))}
            </span>
          </MetadataListItem>
        )}
        <MetadataListItem label="Peran">{d.info.role}</MetadataListItem>
        <MetadataListItem label="Polling">{d.info.polling}</MetadataListItem>
        <MetadataListItem label="CPU"><span className="tabular-nums">{pct(s.cpu, 0)}, rata-rata 7 hari {pct(s.cpuAvg7d, 0)}</span></MetadataListItem>
        <MetadataListItem label="Memori"><span className="tabular-nums">{pct(s.mem, 0)} dari {unit(s.memTotalGb, 'GB', 0)}</span></MetadataListItem>
        <MetadataListItem label="Menyala"><span className="tabular-nums">{health === 'down' || s.uptimeDays === 0 ? 'Tidak merespons' : `${num(s.uptimeDays)} hari, reboot terakhir ${s.lastReboot}`}</span></MetadataListItem>
        <PortSummary id={id} name={d.device.name} />
        {devProps?.notes && <MetadataListItem label="Catatan">{devProps.notes}</MetadataListItem>}
      </MetadataList>
    </Panel>
  )

  const physicalPanels = devProps && data ? (
    <>
      {showPoe && poe && poe.budget !== null && (
        <Panel title="Anggaran daya PoE" subtitle={`${unit(poe.used, 'W', 1)} dari ${unit(poe.budget, 'W')} terpakai (${pct(poe.pct ?? 0, 0)})`}>
          <div className="flex flex-col gap-2">
            <ProgressBar
              value={Math.min(100, poe.pct ?? 0)}
              variant={poe.over ? 'error' : poe.warn ? 'warning' : 'neutral'}
              label={`Pemakaian PoE ${d.device.name}`}
            />
            {poe.over && <p className="text-caption text-status-danger">Pemakaian daya PoE melebihi anggaran perangkat.</p>}
          </div>
        </Panel>
      )}
      {(devProps.ports || neighbors.length > 0 || showPoe) && (
        <Panel title="Peta port fisik" subtitle="Kabel terpasang di peta dan nomor port">
          <PortGrid dev={devProps} links={data.links} names={allDevNames} devices={data.devices.features} />
        </Panel>
      )}
      {rackName(devProps) && (
        <Panel title="Elevasi rak" subtitle={formatRackSummary(devProps)}>
          <LazyRackElevation
            building={devProps.building}
            rack={rackName(devProps)}
            devices={data.devices.features.map((x) => x.properties)}
            links={data.links}
            selectedId={devProps.id}
            onSelect={(target) => navigate(devicePath(target.id))}
          />
        </Panel>
      )}
      <Panel title={`Tetangga di peta (${neighbors.length})`} subtitle="Koneksi kabel nyata pada data digital twin">
        {neighbors.length === 0 ? (
          <EmptyState isCompact icon={<EmptyFigure name="Plug" label="Plug: belum ada kabel terpetakan" />} title="Belum ada tetangga di peta" description="Tambahkan kabel antar perangkat pada Digital twin." />
        ) : (
          <ul aria-label="Tetangga di peta" className="nm-divide-rule -my-3">
            {neighbors.map(({ link, peer, myPort, peerPort, meta }) => {
              const peerLive = liveMap[peer.id]
              const peerTone: DeviceStatusTone = peer.sim
                ? (peer.status === 'down' ? 'down' : 'up')
                : peerLive?.status === 'down' ? 'down' : peerLive?.status === 'up' ? 'up' : 'unknown'
              return (
                <ListRow
                  key={link.id}
                  as="li"
                  className="py-3"
                  lead={<StatusDot variant={DOT[peerTone]} label={STATUS_LABEL[peerTone]} />}
                  title={
                    <a href={devicePath(peer.id)} onClick={(e) => onLinkClick(e, { transition: true })} className="rounded-badge text-fg hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive">
                      {peer.name}
                    </a>
                  }
                  meta={<Meta items={[LINK_KIND_LABEL[link.kind], (myPort || peerPort) ? `${myPort || '?'} ke ${peerPort || '?'}` : '', peer.ip || '']} />}
                  trail={unit(meta.meters, 'm', 1)}
                  trailSub={STATUS_LABEL[peerTone]}
                />
              )
            })}
          </ul>
        )}
      </Panel>
    </>
  ) : null

  const dummyNotice = metricsSource === 'dummy' && (
    <Notice
      status="info"
      title="Data telemetri contoh (dummy)"
      description="Metrik CPU, memori, anomali, dan antarmuka perangkat ini memakai data simulasi."
    />
  )

  // Perangkat mati: tidak ada pola untuk dinilai, jadi jangan tulis "Pola normal" di bawah status Mati
  const analysis = (
    <>
      {d.anomaly ? (
        <Why d={d} />
      ) : !dead && (
        <ListRow
          role="status"
          className="rounded-panel bg-surface-subtle px-4 py-3"
          lead={<StatusDot variant="success" label="Pola normal" />}
          title={`Tidak ada anomali di atas ambang ${num(0.8, 2)}`}
          meta={<Meta items={['Pola normal', 'Pemantauan trafik, latensi, dan pola klien aktif']} />}
        />
      )}
      {(d.anomaly || d.recommendations.length > 0) && <Recommendations d={d} />}
    </>
  )

  const chart = <LatencyChart name={d.device.name} day={hist.day} dead={dead} since={row?.since} hasMedian={!phone} />
  const ports = <PortMap d={d} at={metricsAt ?? undefined} onAll={panel ? (onPage ? () => onPage('port') : undefined) : () => setTab('port')} />

  const syncNotice = error && (
    <Notice
      status="warning"
      title="Sinkronisasi terbaru gagal"
      description={`Menampilkan data terakhir (${error}).`}
      action={<Button size="sm" variant="secondary" label="Coba lagi" onClick={retry} />}
    />
  )

  const statusBox = <StatusBox id={id} row={row} tone={tone} health={health} hasAlarmLink={!phone} />

  if (panel) {
    return (
      <div className="flex min-h-full w-full grow flex-col fade-in">
        {/* Mockup .dp-head: padding 20/16/0/24, kotak status 16 di bawahnya, pita 16 di bawah kotak */}
        <div className="flex flex-col gap-4 px-6 pt-5 pb-4">
          {dummyNotice}
          {syncNotice}
          <div className="-me-2 flex items-start gap-3">
            <TypeTile type={d.device.type} tone={tone} size="md" />
            <div className="min-w-0 grow">
              <PageHeader
                size="detail"
                title={d.device.name}
                // Bermasalah: status ada di kotak di bawah; Normal dan Tanpa data cukup kata kecil di samping nama
                badge={tone === 'up' || tone === 'unknown' ? <DeviceStatus tone={statusTone} /> : undefined}
                subtitle={where}
              />
            </div>
            <span className="flex shrink-0 items-center gap-1">
              {menu}
              <IconButton size="sm" variant="ghost" label="Tutup detail" icon={<X aria-hidden="true" size={16} />} onClick={onClose} />
            </span>
          </div>
          {statusBox}
        </div>
        <Band items={band} inset="panel" />
        <div className="flex flex-col gap-4 px-6 pt-4 pb-6">
          {chart}
          {ports}
          {info}
          {physicalPanels}
          {analysis}
          {technical}
          <Location id={id} d={d} />
        </div>
        {/* Mockup .dp-foot: padding 16/24, jarak 8; tombol utama 40, tiga tombol 32 berikon, petunjuk 12 */}
        <div className="nm-sticky-foot sticky bottom-0 mt-auto flex flex-col gap-2 bg-surface px-6 py-4 rule-t">
          {onPage && <Button size="md" variant="primary" label="Buka halaman perangkat" onClick={() => onPage()} className="w-full" />}
          <div className="grid grid-cols-3 gap-2">
            <Button size="sm" variant="secondary" icon={<MapPin aria-hidden="true" size={16} />} label="Di twin" href={mapHref} as={SpaLink} />
            <Button size="sm" variant="secondary" icon={<Pencil aria-hidden="true" size={16} />} label="Ubah" isDisabled={!onEdit} onClick={onEdit} />
            <Button size="sm" variant="secondary" icon={<SquareTerminal aria-hidden="true" size={16} />} label="Konsol" isDisabled={!admin || !onPage} onClick={() => onPage?.('konsol')} />
          </div>
          {consoleNote && (
            <p className="flex items-start gap-2 text-caption text-fg-muted">
              <Info aria-hidden="true" size={16} className="shrink-0" />
              <span>{consoleNote}</span>
            </p>
          )}
        </div>
      </div>
    )
  }

  if (phone) {
    return (
      <div className={cn('flex w-full flex-col gap-6 fade-in', pad)}>
        {/* Bilah kembali di header aplikasi (mockup detail-light-390); tab Konsol kembali ke perangkat (konsol-ro-light-390) */}
        {tab === 'konsol'
          ? <PhoneBack label={d.device.name} href={devicePath(id)} onBack={() => setTab('ringkasan')} actions={menu} />
          : <PhoneBack label="Perangkat" href="/perangkat" onBack={onClose} actions={menu} />}
        {dummyNotice}
        {syncNotice}
        <div className="flex items-center gap-4">
          <TypeTile type={d.device.type} tone={tone} size="md" />
          <div className="min-w-0 grow">
            <PageHeader
              title={d.device.name}
              badge={tone === 'up' || tone === 'unknown' ? <DeviceStatus tone={statusTone} /> : undefined}
              subtitle={[kind, stripCopy(d.device.buildingName), stripCopy(d.device.floorName)].filter(Boolean).join('\u00a0, ')}
            />
          </div>
        </div>
        {statusBox}
        <div className="grid grid-cols-2 gap-3">
          {alarm
            ? <Button size="md" variant="primary" label="Buka alarm" href={`/alarm/${alarm.id}`} as={SpaLink} className="h-12" />
            : onEdit ? <Button size="md" variant="secondary" label="Ubah" onClick={onEdit} className="h-12" /> : null}
          <Button size="md" variant="secondary" icon={<MapPin aria-hidden="true" size={16} />} label="Lihat di twin" href={mapHref} as={SpaLink} className={cn('h-12', !alarm && !onEdit && 'col-span-2')} />
        </div>
        {tabs}
        {tab === 'konsol' ? <DeviceConsole key={id} id={id} name={d.device.name} /> : tab === 'port' ? <Ports d={d} devProps={devProps} /> : (<>
          <Band items={band} inset="none" />
          {chart}
          {info}
          {ports}
          {physicalPanels}
          {analysis}
          {technical}
          <Location id={id} d={d} />
        </>)}
      </div>
    )
  }

  // Halaman perangkat lebar
  return (
    <div className={cn('flex w-full flex-col gap-6 fade-in', pad)}>
      {dummyNotice}
      {syncNotice}
      <div className="flex items-center gap-4">
        <TypeTile type={d.device.type} tone={tone} size="md" />
        <div className="min-w-0 grow">
          <PageHeader
            title={d.device.name}
            badge={tone === 'up' || tone === 'unknown' ? <DeviceStatus tone={statusTone} /> : undefined}
            subtitle={<span className="tabular-nums slashed-zero">{whereLong}</span>}
            actions={(
              <>
                <Button size="md" variant="secondary" icon={<MapPin aria-hidden="true" size={16} />} label="Lihat di twin" href={mapHref} as={SpaLink} />
                {menu}
              </>
            )}
          />
        </div>
      </div>
      {tone !== 'up' && tone !== 'unknown' || alarm ? statusBox : null}
      {/* Mockup: isi tab 16 di bawah garis tab */}
      <div className="flex flex-col gap-4">
        {tabs}
        {tab === 'konsol' ? <DeviceConsole key={id} id={id} name={d.device.name} /> : tab === 'port' ? <Ports d={d} devProps={devProps} /> : (
          <div className="grid items-start gap-8 xl:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-6">
              <Band items={band} inset="none" />
              {chart}
              {ports}
              {physicalPanels}
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              {info}
              {analysis}
              {technical}
              <Location id={id} d={d} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

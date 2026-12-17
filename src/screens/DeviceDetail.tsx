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
import { Notice } from '../components/Notice'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { IconButton } from '@astryxdesign/core/IconButton'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Table } from '@astryxdesign/core/Table'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { DeviceConsole } from '../components/DeviceConsole'
import { toast } from '../toast'
import { retryData, useDataStore } from '../dataStore'
import { AreaChart } from '../formwork/AreaChart'
import { type Tone } from '../formwork/styles'
import { Panel } from '../components/Panel'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { KpiTiles, type Kpi } from './dashUi'
import { authed, useLiveDevices } from '../live'
import { useMetrics } from '../metrics/client'
import type { DeviceDetail as Detail, Health } from '../metrics/types'
import { nearlyFull, portUsage } from '../ports'
import { onLinkClick, useQueryState } from '../router'
import { useMapStore } from '../store'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../styles/app.stylex'
import { t } from '../styles/ui'
import { num, pct, unit } from '../format'
import { alarmKindLabel, STATUS_LABEL, stripCopy } from '../labels'
import { EmptyFigure } from '../components/EmptyFigure'
import { cn } from '../ui/cn'

// Tautan untuk Button Astryx: tetap navigasi SPA dengan transisi tampilan
const styles = stylex.create({
  // TODO(tw): xstyle
  num: { fontVariantNumeric: 'tabular-nums' },
  // TODO(tw): value:borderWidth:var(--rule-w)
  mapBox: { position: 'relative', height: 220, overflow: 'hidden', borderRadius: r.tile, borderWidth: 'var(--rule-w)', borderStyle: 'solid', borderColor: c.hairline, backgroundColor: c.surface },
  // TODO(tw): xstyle
  m3: { margin: '0.75rem' },
  // TODO(tw): condition:@container (width >= 28rem)
  whyMeta: { display: 'flex', flexDirection: 'column', alignItems: { default: 'flex-start', '@container (width >= 28rem)': 'flex-end' } },
  // Ponsel: keterangan skala turun di bawah judul (bukan dua kolom sempit)
  // TODO(tw): off-grid:rowGap:0.125rem
  whyHead: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: '0.75rem', rowGap: '0.125rem' },
  // TODO(tw): value:gridTemplateColumns:minmax(0,14rem) 1fr 3rem
  feat: {
    display: 'grid',
    gridTemplateColumns: { default: 'minmax(0,14rem) 1fr 3rem', [bp.maxSm]: '1fr 3rem' },
    alignItems: 'center',
    columnGap: { default: '1rem', [bp.maxSm]: '0.75rem' },
    rowGap: { default: '1rem', [bp.maxSm]: '0.25rem' },
  },
  // TODO(tw): value:gridColumn:span 2 / span 2
  featBar: { order: { default: null, [bp.maxSm]: 3 }, gridColumn: { default: null, [bp.maxSm]: 'span 2 / span 2' } },
  // TODO(tw): property:containerType
  container: { containerType: 'inline-size' },
  // TODO(tw): condition:@container (width >= 36rem)
  table: { display: { default: 'none', '@container (width >= 36rem)': 'block' } },
  // TODO(tw): condition:@container (width >= 36rem)
  cards: { display: { default: null, '@container (width >= 36rem)': 'none' } },
  // TODO(tw): xstyle
  portRow: { paddingBlock: '0.75rem' },
  // TODO(tw): value:borderWidth:var(--rule-w)
  recNum: { display: 'flex', width: '1.5rem', height: '1.5rem', flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: r.pill, borderWidth: 'var(--rule-w)', borderStyle: 'solid', borderColor: c.borderStrong, color: c.fg, fontVariantNumeric: 'tabular-nums' },
  // Tepi isi sejajar dengan pita dan daftar (--split-x), bukan 16/24 sendiri
  // TODO(tw): xstyle
  titleIcon: { width: '1.25rem', height: '1.25rem', flexShrink: 0 },
  // TODO(tw): value:flex:1 1 12rem
  subMeta: { flex: '1 1 12rem', minWidth: 0, color: c.muted },
  // TODO(tw): xstyle
  anomalyOk: { borderRadius: r.card, backgroundColor: c.surface, paddingInline: '1rem', paddingBlock: '0.75rem' },
})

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
        <Button size="sm" variant="ghost" label="Buka di peta penuh" href={href} as={SpaLink} endContent={<ArrowRight aria-hidden="true" size={16} className="shrink-0" />} />
      }
    >
      <div
        {...stylex.props(styles.mapBox)}
        style={{ viewTransitionName: 'netmap-map' }}
      >
        {!data || !settled ? (
          <DataState
            label="lokasi peta"
            loading
            error={dataErr}
            onRetry={retryData}
            xstyle={styles.m3}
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
          <div className="flex h-full items-center justify-center p-4 text-center text-muted text-body">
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
      <span className={cn('tabular-nums', u?.over ? 'text-error' : 'text-fg')}>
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

function ActiveAlarmBanner({ id, recovered, now }: { id: string; recovered: boolean; now: string }) {
  const alarms = useAlarms((s) => s.active)
  const role = useMe((s) => s.role)
  const alarm = alarms.find((a) => a.device === id && a.state !== 'resolved')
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
  const by = alarm.ack_by ? ` oleh ${alarm.ack_by}` : ''
  // Perangkat sudah Normal tapi alarm belum ditutup server: jangan tulis "Gangguan aktif (Mati)" di bawah judul Normal
  const title = recovered ? 'Pulih, alarm belum ditutup' : open ? 'Alarm terbuka' : alarm.suppressed ? 'Diredam pemeliharaan' : `Ditangani${by}`
  const desc = recovered
    ? `Perangkat aktif kembali (${now}). Gangguan sebelumnya: ${alarmKindLabel(alarm.kind)}${open ? '' : alarm.suppressed ? ', diredam' : `, ditangani${by}`}.`
    : alarm.note || `Gangguan aktif (${alarmKindLabel(alarm.kind)})`

  const actions = (
    <span className="flex flex-wrap items-center gap-2">
      {open && canEdit(role) && <Button size="sm" variant="secondary" label="Akui" onClick={handleAck} />}
      <Button size="sm" variant="secondary" label="Buka di Alarm" href={`/alarm/${alarm.id}`} as={SpaLink} />
    </span>
  )

  return (
    <div role="region" data-pending={pend?.status} aria-label="Status alarm perangkat">
      <Notice
        status={recovered ? 'info' : open ? 'error' : alarm.suppressed ? 'warning' : 'info'}
        title={title}
        description={
          <span className="flex flex-col gap-1">
            <span>{desc}</span>
            {failed && <span className="text-error">Gagal menandai ditangani: {pend?.error}</span>}
          </span>
        }
        action={actions}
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
        <span {...stylex.props(styles.whyMeta)}>
          <span className={cn('text-value font-figure tabular-nums', tone === 'error' ? 'text-error' : 'text-warning')}>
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
        <div {...stylex.props(styles.whyHead, t.body)}>
          <span className="text-fg">Kontribusi fitur ke skor</span>
          <span className="text-caption tabular-nums text-muted">
            Bar per fitur, skala 0–{num(max, 2)}
          </span>
        </div>
        <ul className="flex flex-col gap-3">
          {a.features.map((f, i) => (
            <li key={f.name} {...stylex.props(styles.feat, t.body)}>
              <span className="truncate text-fg">{f.name}</span>
              <span {...stylex.props(styles.featBar)}>
                <ProgressBar value={(f.value / (max <= 0.5 ? 0.5 : max)) * 100} variant={i === 0 ? 'accent' : 'neutral'} label={`Kontribusi ${f.name}`} isLabelHidden />
              </span>
              <span className={cn('text-right tabular-nums', i === 0 ? 'text-accent' : 'text-fg')}>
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
          <Meta xstyle={styles.num} items={[`${d.ports.total} port`, `${rows.length} ditampilkan`]} />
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
      <div {...stylex.props(styles.container)}>
      <div role="region" aria-label="Tabel antarmuka dan port" {...stylex.props(styles.table)}>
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
            { key: 'vlan', header: 'VLAN', renderCell: (p: PortRow) => <span className="font-mono text-muted">{p.vlan}</span> },
            { key: 'status', header: 'Status', renderCell: (p: PortRow) => <DeviceStatus tone={PORT_STATUS[p.status].tone} label={PORT_STATUS[p.status].label} /> },
            { key: 'util', header: 'Utilisasi', align: 'end', renderCell: (p: PortRow) => <span className="tabular-nums">{pct(p.utilPct, 0)}</span> },
            {
              key: 'errors',
              header: 'Galat',
              align: 'end',
              renderCell: (p: PortRow) => <span className={cn('tabular-nums', p.errors === '0' ? 'text-muted' : 'text-error')}>{p.errors}</span>,
            },
          ]}
        />
      </div>
      <div {...stylex.props(styles.cards)}>
        {rows.length ? (
          <ul aria-label="Daftar antarmuka dan port" className={cn('nm-divide-rule', '-my-3')}>
            {rows.map((p) => (
              <ListRow
                key={p.name}
                as="li"
                xstyle={styles.portRow}
                lead={<StatusDot variant={DOT[PORT_STATUS[p.status].tone]} label={PORT_STATUS[p.status].label} />}
                title={p.name}
                meta={
                  <Meta
                    items={[
                      PORT_STATUS[p.status].label,
                      <Fragment key="vlan">VLAN <span className="font-mono">{p.vlan}</span></Fragment>,
                      <span key="err" className={cn(p.errors !== '0' && 'text-error')}>{p.errors} galat</span>,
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
                {...stylex.props(styles.recNum, t.caption)}
              >
                {i + 1}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-body text-fg">{r.title}</span>
                <span className="text-caption text-muted">{r.detail}</span>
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

function DetailSkeleton() {
  return (
    <div role="status" aria-label="Memuat detail perangkat" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton width={192} height={28} />
        <Skeleton width={256} height={16} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} height={80} radius={4} index={i} />)}
      </div>
      <Skeleton height={192} radius={4} />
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
  const ping = useLiveDevices()[id]
  const [copied, setCopied] = useState(false)
  // Konsol hanya untuk admin (server juga menolak selain admin)
  const admin = useMe((st) => st.role) === 'admin'
  const [tabParam, setTab] = useQueryState<'ringkasan' | 'konsol'>('tab', 'ringkasan', ['ringkasan', 'konsol'])
  const tab = admin ? tabParam : 'ringkasan'

  const mapHref = `/digital-twin?node=${encodeURIComponent(id)}`
  // Aksi di header panel detail = tier panel (sm)
  const toMap = <Button size="sm" variant="secondary" icon={<MapIcon aria-hidden="true" size={16} />} label="Lihat di peta" href={mapHref} as={SpaLink} />

  // Padding dan lebar maksimum panel (styles.frame); di layar lebar konten tidak melar sampai tepi

  if (missing) {
    return (
      <div className="flex w-full max-w-240 flex-col gap-4 px-split py-4 sm:py-6">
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
      <div className="flex w-full max-w-240 flex-col gap-4 px-split py-4 sm:py-6">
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

  const inMaint = maint.includes(id)
  // Status ping menang atas metrik (dummy): perangkat yang 'Mati' di daftar dan alarm tidak pernah 'Normal' di sini
  const health: Health = ping ? (ping.status === 'down' ? 'down' : d.device.health === 'down' || d.device.health === 'unknown' ? 'online' : d.device.health) : d.device.health
  const statusTone: DeviceStatusTone = inMaint ? 'maintenance' : HEALTH_TONE[health]
  const s = d.stats

  // Ubin sama dengan halaman lain (KpiTiles); selisih tren dilipat ke catatan supaya tidak hilang
  const withDelta = (delta: string | undefined, note: string) => (delta ? `${delta} · ${note}` : note)
  const kpis: Kpi[] = [
    { id: 'cpu', label: 'CPU', value: pct(s.cpu, 0), tone: s.cpuDelta > 10 ? 'warn' : 'neutral', note: withDelta(sign(s.cpuDelta, (n) => pct(n, 0)), `rata-rata 7 hari ${pct(s.cpuAvg7d, 0)}`) },
    { id: 'mem', label: 'Memori', value: pct(s.mem, 0), note: withDelta(sign(s.memDelta, (n) => pct(n, 0)), `dari ${unit(s.memTotalGb, 'GB', 0)}`) },
    {
      id: 'lat',
      label: 'Latensi ke core',
      value: d.device.latencyMs === null ? 'timeout' : unit(s.latency, 'ms', 1),
      tone: d.device.latencyMs === null || s.latencyDelta > 5 ? 'warn' : 'neutral',
      note: withDelta(d.device.latencyMs === null ? undefined : sign(s.latencyDelta, (n) => unit(n, 'ms', 1)), `baseline ${unit(s.baseline, 'ms', 1)}`),
    },
    {
      id: 'up',
      label: 'Uptime',
      value: health === 'down' || s.uptimeDays === 0 ? 'Mati' : `${num(s.uptimeDays)} hari`,
      tone: health === 'down' || s.uptimeDays === 0 ? 'down' : 'up',
      note: s.uptimeDays ? `reboot terakhir ${s.lastReboot}` : 'sedang tidak merespons',
    },
  ]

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
    <div className="flex w-full max-w-240 flex-col gap-4 px-split py-4 sm:py-6 fade-in">
      {error && (
        <Notice
          status="warning"
            title="Sinkronisasi terbaru gagal"
          description={`Menampilkan data terakhir (${error}).`}
          action={<Button size="sm" variant="secondary" label="Coba lagi" onClick={retry} />}
        />
      )}

      <PageHeader
        size="detail"
        title={
          <span className="inline-flex min-w-0 items-center gap-2">
            <DeviceIcon type={d.device.type} xstyle={styles.titleIcon} />
            <span className="min-w-0 wrap-break-word">{d.device.name}</span>
          </span>
        }
        badge={<DeviceStatus tone={statusTone} />}
        subtitle={
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {d.device.ip ? (
              <span className="inline-flex shrink-0 items-center gap-1 py-1 pr-1 pl-0 font-mono text-fg text-caption">
                <span>{d.device.ip}</span>
                <IconButton
                  size="sm"
                  variant="ghost"
                  label={`Salin IP ${d.device.ip}`}
                  onClick={() => void copyIp()}
                  icon={copied ? <Check aria-hidden="true" size={16} className="shrink-0 text-success" /> : <Copy aria-hidden="true" size={16} />}
                />
              </span>
            ) : (
              <span className="text-caption">tanpa IP</span>
            )}
            {/* Teks biasa yang membungkus per kata; titik pemisah menempel ke kata sebelumnya (nbsp) supaya baris baru tidak diawali '·'. H16: tanpa akhiran (salin) */}
            <span {...stylex.props(t.caption, styles.subMeta)}>
              {[d.info.role, `${stripCopy(d.device.buildingName)} ${stripCopy(d.device.floorName)}`, stripCopy(d.device.room)].filter(Boolean).join('\u00a0· ')}
            </span>
          </span>
        }
        stack
        actions={toMap}
      />

      <ActiveAlarmBanner id={id} recovered={!inMaint && (health === 'online' || health === 'warning')} now={STATUS_LABEL[HEALTH_TONE[health]]} />

      {admin && (
        <TabList role="tablist" aria-label="Bagian detail perangkat" value={tab} onChange={(v) => setTab(v as 'ringkasan' | 'konsol')}>
          <Tab value="ringkasan" label="Ringkasan" />
          <Tab value="konsol" label="Konsol" />
        </TabList>
      )}

      {tab === 'konsol' ? <DeviceConsole key={id} id={id} name={d.device.name} /> : (<>
      <KpiTiles label={`Ringkasan ${d.device.name}`} items={kpis} />


      {/* Perangkat mati: tidak ada pola untuk dinilai, jadi jangan tulis "Pola normal" di bawah status Mati */}
      {d.anomaly ? (
        <Why d={d} />
      ) : health !== 'down' && (
        <ListRow
          role="status"
          xstyle={styles.anomalyOk}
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

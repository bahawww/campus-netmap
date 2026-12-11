// Anomali AI: tren 7 hari, antrean anomali aktif, dan riwayat deteksi dengan filter keparahan/status tersinkron ke URL.
import { anomalyCounts } from '../alarmCounts'
import { useMemo, useState } from 'react'
import { refreshMetrics, useMetrics, useMetricsGet } from '../metrics/client'
import type { AnomalyHistory, AnomalyRecord } from '../metrics/types'
import { devicePath, onLinkClick, useQueryState } from '../router'
import Shell from '../shell/Shell'
import { StackedBars } from '../formwork/BarChart'
import { Panel } from '../components/Panel'
import { StatStrip } from '../formwork/StatStrip'
import { cx } from '../ui'
import { PageHeader } from '../components/PageHeader'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { TableSkeleton } from '../components/Skeletons'
import { num, pct, dateTime, formatDurationMin } from '../format'
import { anomalyStateLabel, sevDot, sevLabel } from '../alarmView'
import { personName } from '../labels'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Table, pixel, proportional, useTableSortable } from '@astryxdesign/core/Table'
import { TextInput } from '@astryxdesign/core/TextInput'
import { ListRow, Meta, Ticker } from '../components/Row'
import { EmptyFigure } from '../components/EmptyFigure'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { Info } from '../icons'

// H11: rincian model di tooltip, bukan di subjudul
const MODEL_HINT = `Model isolation forest per perangkat. Skor 0 sampai 1, ditandai anomali mulai ${num(0.8, 2)}. Kritis mulai ${num(0.9, 2)}.`

type SevFilter = 'semua' | 'critical' | 'warning'
type StateFilter = 'semua' | 'aktif' | 'ditangani' | 'ditutup'
type SortDir = 'asc' | 'desc' | null
// Baris Table butuh tipe dengan index signature; salinan objek memenuhinya
type Row = AnomalyRecord & Record<string, unknown>

const SEV_FILTERS: readonly SevFilter[] = ['semua', 'critical', 'warning']
const STATE_FILTERS: readonly StateFilter[] = ['semua', 'aktif', 'ditangani', 'ditutup']

const when = (t: number) =>
  dateTime(t, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })


// Tabel 8 kolom hanya bila panel cukup lebar (D5); di bawahnya baris kartu. Ambang = jumlah lebar minimum kolom + padding kartu.
const TABLE_AT = '@min-[58rem]:block'
const CARDS_UNTIL = '@min-[58rem]:hidden'
// Urutan di mode kartu (header tabel tidak tampil): selalu menurun, kunci sama dengan kolom sortable
const CARD_SORTS = [
  { key: 'waktu', label: 'Terbaru' },
  { key: 'skor', label: 'Skor' },
  { key: 'durasi', label: 'Durasi' },
] as const

const scoreCls = (x: AnomalyRecord) => (x.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)')

// Titik merah hanya untuk anomali kritis yang masih aktif; yang sudah ditangani atau ditutup tenang (S5)
const stateDot = (x: AnomalyRecord) => (x.state === 'aktif' ? sevDot(x.severity) : 'neutral')

export default function Anomalies() {
  const h = useMetricsGet<AnomalyHistory>('anomalies/history')
  const metricsError = useMetrics((s) => s.error)

  const [sev, setSev] = useQueryState<SevFilter>('sev', 'semua', SEV_FILTERS)
  const [stateFilter, setStateFilter] = useQueryState<StateFilter>('status', 'semua', STATE_FILTERS)
  const [q, setQ] = useQueryState<string>('q', '')
  const [sortBy, setSortBy] = useState<string>('waktu')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  const items = useMemo(() => h?.items ?? [], [h?.items])
  const active = useMemo(() => items.filter((x) => x.state === 'aktif'), [items])
  const activeCrit = useMemo(() => active.filter((a) => a.severity === 'critical').length, [active])
  // F6: header dan KPI membaca hitungan yang sama dari daftar kejadian (rentang 7 hari yang sama dengan grafik)
  const counts = useMemo(() => anomalyCounts(items), [items])
  const week = counts.total
  const crit = counts.kritis

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase()
    const list = items.filter((x) => {
      if (sev !== 'semua' && x.severity !== sev) return false
      if (stateFilter !== 'semua' && x.state !== stateFilter) return false
      if (ql && !`${x.deviceName} ${x.device} ${x.title} ${x.handler ?? ''} ${personName(x.handler)}`.toLowerCase().includes(ql)) return false
      return true
    })
    if (!sortDir) return list
    const mul = sortDir === 'asc' ? 1 : -1
    return [...list].sort((a, b) => {
      if (sortBy === 'skor') return (a.score - b.score) * mul
      if (sortBy === 'durasi') return (a.durationMin - b.durationMin) * mul
      return (a.t - b.t) * mul
    })
  }, [items, sev, stateFilter, q, sortBy, sortDir])

  // Urutan tetap state lokal; plugin hanya menampilkan indikator arah dan melapor klik header
  const sortPlugin = useTableSortable<Row>({
    sort: sortDir ? [{ sortKey: sortBy, direction: sortDir === 'asc' ? 'ascending' : 'descending' }] : [],
    onSortChange: (next) => {
      const s = next[0]
      if (!s) return setSortDir(null)
      setSortBy(s.sortKey)
      setSortDir(s.direction === 'ascending' ? 'asc' : 'desc')
    },
  })

  const resetFilters = () => {
    setSev('semua')
    setStateFilter('semua')
    setQ('')
  }

  const rows = useMemo(() => filtered.map((x) => ({ ...x })), [filtered])
  const columns = [
    {
      key: 'waktu',
      header: 'Waktu',
      sortable: true,
      width: pixel(144),
      renderCell: (x: AnomalyRecord) => <time dateTime={new Date(x.t).toISOString()} className="text-caption whitespace-nowrap tabular-nums text-(--color-muted)">{when(x.t)}</time>,
    },
    {
      key: 'perangkat',
      header: 'Perangkat',
      width: proportional(1, { minWidth: 88 }),
      renderCell: (x: AnomalyRecord) => (
        <a href={devicePath(x.device)} onClick={(e) => onLinkClick(e)} title={x.deviceName} className="block truncate font-title text-(--color-fg) hover:underline">
          {x.deviceName}
        </a>
      ),
    },
    {
      key: 'jenis',
      header: 'Jenis anomali',
      width: proportional(2, { minWidth: 140 }),
      renderCell: (x: AnomalyRecord) => <span className="block truncate" title={x.title}>{x.title}</span>,
    },
    {
      key: 'keparahan',
      header: 'Keparahan',
      width: pixel(104),
      renderCell: (x: AnomalyRecord) => (
        <span className="inline-flex items-center gap-2 text-caption text-(--color-fg)">
          <span aria-hidden="true" className="inline-flex"><StatusDot variant={sevDot(x.severity)} label={sevLabel(x.severity)} /></span>
          {sevLabel(x.severity)}
        </span>
      ),
    },
    {
      key: 'skor',
      header: 'Skor',
      sortable: true,
      width: pixel(72),
      align: 'end' as const,
      renderCell: (x: AnomalyRecord) => (
        <span className={cx('whitespace-nowrap tabular-nums', scoreCls(x))}>
          {num(x.score, 2)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      width: pixel(96),
      renderCell: (x: AnomalyRecord) => (
        <span className="inline-flex items-center gap-2 text-caption text-(--color-fg)">
          <span aria-hidden="true" className="inline-flex"><StatusDot variant={stateDot(x)} label={anomalyStateLabel(x.state)} /></span>
          {anomalyStateLabel(x.state)}
        </span>
      ),
    },
    {
      key: 'handler',
      header: 'Penanganan',
      width: proportional(1, { minWidth: 88 }),
      renderCell: (x: AnomalyRecord) => <span className="block truncate text-(--color-muted)" title={personName(x.handler) || 'Menunggu'}>{personName(x.handler) || 'Menunggu'}</span>,
    },
    {
      key: 'durasi',
      header: 'Durasi',
      sortable: true,
      width: pixel(88),
      align: 'end' as const,
      renderCell: (x: AnomalyRecord) => <span className="whitespace-nowrap tabular-nums">{formatDurationMin(x.durationMin)}</span>,
    },
  ]

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Anomali AI' }]}>
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <PageHeader
          title="Anomali AI"
          subtitle={
            <span className="inline-flex items-center gap-1">
              Perangkat yang perilakunya menyimpang dari kebiasaan, dideteksi otomatis.
              <Tooltip content={MODEL_HINT}>
                <IconButton label="Tentang model deteksi" variant="ghost" size="sm" icon={<Info aria-hidden="true" className="size-4" />} />
              </Tooltip>
            </span>
          }
          actions={h && (
            <Meta
              className="tabular-nums"
              items={[
                <><Ticker value={active.length} /> aktif</>,
                <><Ticker value={week} /> kejadian dalam 7 hari</>,
              ]}
            />
          )}
        />

        {metricsError && !h ? (
          <Banner
            status="error"
            title="Gagal memuat riwayat anomali"
            description={metricsError}
            endContent={<Button label="Coba lagi" variant="secondary" onClick={() => void refreshMetrics()} />}
          />
        ) : (
        <>
        {!h ? (
          <div className="grid grid-cols-2 gap-3 rule-t rule-b py-4 lg:grid-cols-4" aria-busy="true" aria-label="Memuat ringkasan anomali">
            <Skeleton height={64} />
            <Skeleton height={64} />
            <Skeleton height={64} />
            <Skeleton height={64} />
          </div>
        ) : (
          <div className="fade-in">
          <StatStrip
            label="Ringkasan anomali"
            items={[
              {
                id: 'act',
                label: 'Anomali aktif',
                value: String(active.length),
                note: active.length ? `${activeCrit} kritis, ambang ${num(0.8, 2)}` : `tidak ada di atas ambang ${num(0.8, 2)}`,
              },
              {
                id: 'week',
                label: 'Terdeteksi 7 hari',
                value: String(week),
                note: `${crit} kritis, ${week - crit} peringatan`,
              },
              {
                id: 'mttr',
                label: 'Rata-rata penanganan',
                value: formatDurationMin(h.mttrMin),
                note: 'dari terdeteksi sampai ditutup',
              },
              {
                id: 'fp',
                label: 'Positif palsu',
                value: pct(h.falsePositivePct, 0),
                note: 'ditandai admin bukan masalah',
              },
            ]}
          />
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <Panel
            className="xl:col-span-8"
            title="Anomali per hari"
            subtitle="7 hari terakhir berdasarkan tingkat keparahan"
            meta={
              <div className="flex items-center gap-3 text-caption text-(--color-muted)">
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="inline-block size-2 rounded-none bg-(--color-chart-critical)" />
                  Kritis ({num(0.9, 2)}+)
                </span>
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="inline-block size-2 rounded-none bg-(--color-chart-warning)" />
                  Peringatan
                </span>
              </div>
            }
            footer={
              // Panel < 28rem (ponsel): dua baris tanpa titik, bukan satu baris yang terpotong
              <Meta items={['Sumbu Y mulai dari 0']} />
            }
          >
            {h ? (
              <div className="fade-in">
              <StackedBars
                title="Anomali per hari"
                labels={h.days.map((d) => d.label)}
                a={h.days.map((d) => d.critical)}
                b={h.days.map((d) => d.warning)}
                aName="kritis"
                bName="peringatan"
                height={220}
              />
              </div>
            ) : (
              <Skeleton width="100%" height={220} />
            )}
          </Panel>

          <Panel
            className="xl:col-span-4"
            title="Sedang aktif"
            subtitle={h ? <><Ticker value={active.length} /> aktif</> : undefined}
          >
            {!h ? (
              <div className="flex flex-col gap-2">
                <Skeleton width="100%" height={48} />
                <Skeleton width="100%" height={48} />
                <Skeleton width="100%" height={48} />
              </div>
            ) : active.length > 0 ? (
              <ul className="flex flex-col divide-rule fade-in">
                {active.map((a) => (
                  <li key={a.id}>
                    <ListRow
                      as="a"
                      href={devicePath(a.device)}
                      onClick={(e) => onLinkClick(e)}
                      className="-mx-2 rounded-ctl px-2 py-3 transition-[background-color] duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-2)/60"
                      lead={<span aria-hidden="true" className="inline-flex"><StatusDot variant={sevDot(a.severity)} label={sevLabel(a.severity)} /></span>}
                      emphasis
                      title={`${a.title} di ${a.deviceName}`}
                      meta={<Meta items={[`${formatDurationMin(a.durationMin)} berjalan`]} />}
                      trail={<span className={cx('font-figure', scoreCls(a))}>{num(a.score, 2)}</span>}
                      trailSub={sevLabel(a.severity)}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                isCompact
                title="Tidak ada anomali aktif"
                description={`Semua perangkat berada di bawah ambang skor anomali ${num(0.8, 2)}.`}
              />
            )}
          </Panel>

          <Panel
            className="xl:col-span-12"
            title="Riwayat anomali"
            subtitle="Semua deteksi 7 hari terakhir dan status penanganannya"
            meta={h ? <span className="text-caption tabular-nums text-(--color-muted)"><Ticker value={filtered.length} /> dari {items.length} kejadian</span> : undefined}
          >
            <div className="flex flex-wrap items-center gap-3">
              <SegmentedControl label="Filter keparahan" value={sev} onChange={(v) => setSev(v as SevFilter)} size="sm" className="max-w-full scroll-fade-x">
                <SegmentedControlItem value="semua" label="Semua keparahan" />
                <SegmentedControlItem value="critical" label="Kritis" />
                <SegmentedControlItem value="warning" label="Peringatan" />
              </SegmentedControl>
              <SegmentedControl label="Filter status anomali" value={stateFilter} onChange={(v) => setStateFilter(v as StateFilter)} size="sm" className="max-w-full scroll-fade-x">
                <SegmentedControlItem value="semua" label="Semua status" />
                <SegmentedControlItem value="aktif" label="Aktif" />
                <SegmentedControlItem value="ditangani" label="Ditangani" />
                <SegmentedControlItem value="ditutup" label="Ditutup" />
              </SegmentedControl>
              <TextInput
                type="search"
                label="Cari riwayat anomali"
                isLabelHidden
                size="sm"
                startIcon="search"
                hasClear
                value={q}
                onChange={(v) => setQ(v)}
                placeholder="Cari perangkat atau anomali"
                containerClassName="ml-auto w-64 max-sm:ml-0 max-sm:w-full"
              />
            </div>

            {!h ? (
              <TableSkeleton rows={5} cols={7} label="Memuat riwayat anomali…" />
            ) : !rows.length ? (
              items.length > 0 ? (
                <EmptyState
                  isCompact
                  icon={<EmptyFigure name="Sieve" label="Sieve: tidak ada yang cocok" />}
                  title="Tidak ada anomali yang cocok"
                  description="Coba ubah filter keparahan, status, atau kata kunci pencarian."
                  actions={<Button label="Reset filter" variant="secondary" onClick={resetFilters} />}
                />
              ) : (
                <EmptyState
                  isCompact
                  title="Belum ada riwayat anomali"
                  description="Deteksi anomali dalam 7 hari terakhir akan muncul di sini."
                />
              )
            ) : (
              <div className="fade-in">
                <div className={cx('hidden', TABLE_AT)}>
                  <Table
                    data={rows}
                    columns={columns}
                    idKey={(x) => x.id}
                    density="compact"
                    plugins={{ sort: sortPlugin }}
                  />
                </div>
                <div className={cx('flex flex-col gap-3', CARDS_UNTIL)}>
                  <SegmentedControl
                    label="Urutkan riwayat anomali"
                    size="sm"
                    value={sortDir === 'desc' ? sortBy : ''}
                    onChange={(v) => { setSortBy(v); setSortDir('desc') }}
                  >
                    {CARD_SORTS.map((o) => <SegmentedControlItem key={o.key} value={o.key} label={o.label} />)}
                  </SegmentedControl>
                  <ul aria-label="Riwayat anomali" className="flex flex-col divide-rule rule-t">
                    {filtered.map((x) => (
                      <li key={x.id}>
                        <ListRow
                          as="a"
                          href={devicePath(x.device)}
                          onClick={(e) => onLinkClick(e)}
                          className="-mx-2 rounded-ctl px-2 py-3 transition-[background-color] duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-2)/60"
                          lead={<span aria-hidden="true" className="inline-flex"><StatusDot variant={stateDot(x)} label={anomalyStateLabel(x.state)} /></span>}
                          emphasis={x.state === 'aktif'}
                          title={`${x.title} di ${x.deviceName}`}
                          // Dua baris meta: empat butir satu baris meluber ke kolom skor di layar sempit (OVERLAP)
                          meta={<><Meta items={[when(x.t)]} /><Meta items={[anomalyStateLabel(x.state), personName(x.handler)]} /></>}
                          trail={<span className={scoreCls(x)}>{num(x.score, 2)}</span>}
                          trailSub={formatDurationMin(x.durationMin)}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </Panel>
        </div>
        </>
        )}
      </div>
    </Shell>
  )
}

// Dashboard kampus (/): kepala halaman, banner gangguan (satu kalimat "ada masalah apa" + Lihat di twin), pita KPI
// 5 kolom (2x2 di ponsel), lalu peta kampus dengan grid chip gedung dan kartu "Perlu perhatian" berbasis status live/probe.
// Semua angka dari store yang sama dengan halaman lain; tanpa data cerita.
// Grafik trafik dan tekanan infrastruktur ada di Pemantauan (screens/NetworkPressure.tsx).
import { Suspense, lazy, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowRight, MapPin, TriangleAlert } from '../icons'
import { buildGraph, impactOf } from '../analysis'
import { DataState } from '../components/DataState'
import { Notice } from '../components/Notice'
import { retryData, useDataStore } from '../dataStore'
import { floorName } from '../dataUtil'
import { enterDelay } from '../formwork/styles'
import { CAMPUS } from '../labels'
import { authed, useLive, useLiveDevices, type NmsHours } from '../live'
import { useMetrics } from '../metrics/client'
import type { Attention, Level } from '../overview'
import { useOverview } from '../overviewHooks'
import Shell from '../shell/Shell'
import { PageHeader } from '../components/PageHeader'
import { num, pct, time, NONE } from '../format'
import { EmptyFigure } from '../components/EmptyFigure'
import { onLinkClick } from '../router'
import { useKept } from '../menuMemory'
import type { DeviceProps } from '../types'
import { CardListSkeleton } from '../components/Skeletons'
import { DashCard, MAP_H, MapLegendSkeleton, SummaryRow, lastNmsHours, loadNmsHours, type SummaryItem } from './dashUi'
import { ago, nounOf } from './attentionUtil'
import { cn } from '../ui/cn'
import { Badge, Button, EmptyState, Skeleton, StatusDot } from '../ui'

// MapPanel (maplibre) dimuat terpisah dari chunk ringkasan; kerangka ini memakai bentuk kartu yang sama supaya isi tidak melompat
const MapPanel = lazy(() => import('./MapPanel'))
// Dari lg: peta fleksibel + kartu kanan selebar 400 (mockup 1440: 704 + 16 + 400); keduanya setinggi baris
const MAP_COL = 'lg:min-w-0 lg:flex-1'
function MapPanelFallback() {
  const ov = useOverview()
  const chips = ov ? ov.buildings.filter((b) => b.state !== 'empty').length : undefined
  const hasEmpty = ov ? ov.buildings.some((b) => b.state === 'empty') : true
  return (
    <DashCard
      title="Peta kampus"
      flat
      className="grow"
      action={
        <>
          <MapLegendSkeleton />
          <span className="@xl:hidden">
            <a href="/digital-twin" onClick={(e) => onLinkClick(e, { transition: true })} className={LINK}>
              Buka twin{arrow}
            </a>
          </span>
        </>
      }
      bodyClassName="gap-4 px-6 pb-6 max-sm:px-0 max-sm:pb-0"
    >
      {/* Kotak kosong seperti peta yang belum digambar (bukan skeleton): chunk peta tiba tanpa kedip, dan morf dari twin punya tujuan */}
      <div role="status" aria-label="Memuat peta kampus" className={cn('rounded-panel bg-map-ground', MAP_H)} data-vt-map>
        <span className="sr-only">Memuat peta kampus…</span>
      </div>
      <div aria-hidden="true" className="flex flex-col gap-2 max-sm:hidden">
        <CardListSkeleton count={chips ?? 4} />
        {hasEmpty && (
          <span className="block h-ctl-sm w-44 overflow-hidden rounded-pill">
            <Skeleton width="100%" height="100%" radius={0} />
          </span>
        )}
      </div>
    </DashCard>
  )
}

const LEVEL_DOT: Record<Level, { variant: 'error' | 'warning'; label: string }> = {
  down: { variant: 'error', label: 'Mati' },
  anomaly: { variant: 'warning', label: 'Peringatan' },
  latency: { variant: 'warning', label: 'Peringatan' },
}
const MAX_ATTENTION = 5
const arrow = <ArrowRight aria-hidden="true" size={16} className="shrink-0" />
const pin = <MapPin aria-hidden="true" size={16} className="shrink-0" />
const LINK = 'inline-flex items-center gap-1 rounded-badge text-body text-interactive no-underline hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive'
const twinNode = (id: string) => `/digital-twin?node=${encodeURIComponent(id)}`
const hm = (t: number) => time(t).replace(':', '.')
// "LTB dan SB", "A, B, dan C"; lebih dari tiga diringkas
const joinNames = (names: readonly string[]) =>
  names.length <= 2 ? names.join(' dan ') : names.length === 3 ? `${names[0]}, ${names[1]}, dan ${names[2]}` : `${names.slice(0, 2).join(', ')}, dan ${num(names.length - 2)} gedung lain`

// Telemetri 24 jam (/api/nms?hours=1: deret jam saja) dan target SLA (/api/sla/target, sekali per sesi).
// Disegarkan tiap menit selagi tab terlihat.
let slaTarget: number | null = null
function useTelemetry() {
  const [stats, setStats] = useState<NmsHours | null>(lastNmsHours)
  const [target, setTarget] = useState<number | null>(slaTarget)
  useEffect(() => {
    let live = true
    const load = () => loadNmsHours().then((s) => { if (live) setStats(s) }, () => {})
    void load()
    if (slaTarget === null) {
      void fetch('/api/sla/target')
        .then(authed)
        .then((r) => (r.ok ? (r.json() as Promise<{ slaTarget?: number }>) : null))
        .then((r) => { if (typeof r?.slaTarget === 'number') { slaTarget = r.slaTarget; if (live) setTarget(r.slaTarget) } }, () => {})
    }
    const id = setInterval(() => { if (!document.hidden) void load() }, 60_000)
    return () => { live = false; clearInterval(id) }
  }, [])
  return { stats, target }
}

// Ringkasan sebaris (tanpa ubin KPI): hanya fakta inti, item peringatan/link padat muncul bila berlaku
function OverviewSummary() {
  const ov = useOverview()
  const links = useMetrics((s) => s.links)
  const { stats, target } = useTelemetry()
  const items = useMemo<SummaryItem[]>(() => {
    const c = ov?.counts
    const downs = ov ? ov.attention.filter((a) => a.level === 'down') : []
    const warn = ov ? ov.attention.length - downs.length : 0
    const hours = stats?.hours ?? []
    const tot = hours.reduce((s, h) => ({ n: s.n + h.n, up: s.up + h.up }), { n: 0, up: 0 })
    const avail = tot.n ? (tot.up / tot.n) * 100 : null
    const rtts = hours.filter((h) => h.avg !== null && h.n > 0)
    const rttN = rtts.reduce((s, h) => s + h.n, 0)
    const rtt = rttN ? rtts.reduce((s, h) => s + (h.avg ?? 0) * h.n, 0) / rttN : null
    const busy = [...(links ?? [])].filter((l) => l.backbone).sort((a, b) => b.utilPct - a.utilPct)[0]
    const ms = (v: number) => num(v, v < 10 ? 1 : 0)
    const out: SummaryItem[] = [
      {
        id: 'online',
        label: 'Online',
        value: c ? num(c.up) : NONE,
        unit: c ? `/${num(c.monitored)}` : undefined,
        tone: c?.down ? 'down' : 'neutral',
        detail: c?.down ? `${num(c.down)} mati` : undefined,
      },
    ]
    if (avail !== null) {
      out.push({
        id: 'avail',
        label: 'Availability 24 jam',
        value: num(avail, 2),
        unit: '%',
        tone: target !== null && avail < target ? 'warn' : 'neutral',
      })
    }
    if (warn > 0) {
      out.push({ id: 'warn', label: 'Peringatan', value: num(warn), tone: 'warn' })
    }
    if (rtt !== null) {
      out.push({ id: 'rtt', label: 'Latency 24 jam', value: ms(rtt), unit: 'ms' })
    }
    if (busy && busy.utilPct > 85) {
      out.push({ id: 'link', label: 'Link padat', value: pct(busy.utilPct, 0), detail: busy.name, tone: 'warn' })
    }
    return out
  }, [ov, links, stats, target])
  return <SummaryRow items={items} label="Ringkasan jaringan kampus" />
}

// Banner gangguan: hanya tampil bila ada perangkat mati atau peringatan (disembunyikan saat semua normal atau memuat).
function IncidentBanner() {
  const ov = useOverview()
  const data = useDataStore((s) => s.data)
  const graph = useMemo(() => (data ? buildGraph(data.devices, data.links) : null), [data])
  if (!ov || !data) return null

  const dev = new Map<string, DeviceProps>(data.devices.features.map((f) => [f.properties.id, f.properties]))
  const downs = ov.attention.filter((a) => a.level === 'down')
  const warns = ov.attention.length - downs.length
  if (!downs.length && !warns) return null

  const tone: 'down' | 'warn' = downs.length ? 'down' : 'warn'
  const focus: Attention = downs.length ? downs[0] : ov.attention[0]
  let title: string, sub: string, short: string | undefined
  if (downs.length) {
    const affected = graph ? impactOf(graph, data.devices, downs.map((d) => d.id)).affected : []
    title = `${num(downs.length)} ${nounOf(downs.map((d) => dev.get(d.id)?.type))} mati di ${joinNames([...new Set(downs.map((d) => d.building))])}`
    sub = [
      affected.length ? `${num(affected.length)} ${nounOf(affected.map((id) => dev.get(id)?.type))} ikut terputus` : null,
      warns ? `${num(warns)} peringatan lain` : null,
    ].filter(Boolean).join(', ') || 'Tidak ada perangkat lain yang terdampak'
    short = sub.replace(/ peringatan lain$/, ' peringatan')
  } else {
    title = `${num(warns)} peringatan di ${joinNames([...new Set(ov.attention.map((a) => a.building))])}`
    sub = 'Anomali atau latency di atas target'
  }
  return (
    <section
      aria-label="Status jaringan"
      className="flex min-h-18 flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-line bg-surface px-4 py-4 sm:px-6"
    >
      <span aria-hidden="true" className={cn('grid size-9 shrink-0 place-items-center rounded-full bg-surface-subtle', tone === 'down' ? 'text-status-danger' : 'text-status-warn')}>
        <TriangleAlert size={18} />
      </span>
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
        <span className="text-body font-emphasis text-fg wrap-break-word tabular-nums">{title}</span>
        {short && short !== sub ? (
          <span className="text-caption text-fg-muted wrap-break-word tabular-nums">
            <span className="max-sm:hidden">{sub}</span>
            <span className="sm:hidden">{short}</span>
          </span>
        ) : <span className="text-caption text-fg-muted wrap-break-word tabular-nums">{sub}</span>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:hidden">
        <Button label="Lihat di twin" variant="secondary" size="sm" icon={pin} href={twinNode(focus.id)} onClick={(e) => onLinkClick(e, { transition: true })} />
      </div>
    </section>
  )
}

// Perlu perhatian: daftar perangkat bermasalah (mati > anomali > latensi tinggi) murni dari status live & metrik.
export function AttentionPanel({ className }: { className?: string }) {
  const ov = useOverview()
  const now = useLive((s) => s.at ?? 0)
  const dataErr = useDataStore((st) => st.error)
  const data = useDataStore((st) => st.data)
  const live = useLiveDevices()

  const attention = ov?.attention ?? []
  const [expanded, setExpanded] = useKept('ringkasan.perhatian', false)
  const shown = expanded ? attention : attention.slice(0, MAX_ATTENTION)
  const more = attention.length - MAX_ATTENTION
  const dev = useMemo(() => new Map((data?.devices.features ?? []).map((f) => [f.properties.id, f.properties])), [data])
  const bld = useMemo(() => new Map((data?.buildings ?? []).map((b) => [b.id, b])), [data])
  const graph = useMemo(() => (data ? buildGraph(data.devices, data.links) : null), [data])
  const impactById = useMemo(() => {
    if (!data || !graph) return new Map<string, string[]>()
    return new Map(attention.filter((a) => a.level === 'down').map((a) => [a.id, impactOf(graph, data.devices, [a.id]).affected]))
  }, [attention, data, graph])

  // Lokasi baris: gedung · lantai · ruang (tanpa data peta: nama gedung dari model saja)
  const place = (id: string, fallback: string) => {
    const d = dev.get(id)
    if (!d) return fallback
    const b = bld.get(d.building)
    return [b?.name.trim() ?? fallback, floorName(b, d.level), d.room?.trim()].filter(Boolean).join(', ')
  }

  return (
    <DashCard
      className={className}
      flat
      title="Perlu perhatian"
      count={attention.length > 0 ? <Badge label={num(attention.length)} variant={attention.some((a) => a.level === 'down') ? 'error' : 'warning'} /> : undefined}
      action={<a href="/perangkat" aria-label="Semua perangkat" onClick={(e) => onLinkClick(e)} className={LINK}><span>Semua<span className="max-sm:hidden"> perangkat</span></span>{arrow}</a>}
    >
      <div className="flex flex-col">
        {!ov ? (
          <DataState
            label="status jaringan"
            loading
            error={dataErr}
            onRetry={retryData}
            className="mx-6 mb-6 max-sm:mx-0"
            skeleton={
              <ul role="status" aria-label="Memuat status jaringan" className="flex flex-col">
                {[0, 1, 2, 3, 4].map((i) => (
                  <li key={i} className={cn('flex flex-col gap-3 px-6 py-4 max-sm:px-0', i > 0 && 'border-t border-line')}>
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-5 w-2 shrink-0 items-center">
                        <span className="size-2 overflow-hidden rounded-full">
                          <Skeleton index={i} width={8} height={8} radius={0} />
                        </span>
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-center justify-between gap-3">
                          <Skeleton index={i} width={144} height={20} radius={1} className="max-w-full" />
                          <Skeleton index={i} width={40} height={16} radius={1} />
                        </div>
                        <Skeleton index={i} width="80%" height={16} radius={1} />
                      </div>
                    </div>
                    {i === 0 && (
                      <div className="ms-5 flex">
                        <span className="block h-ctl-sm w-28 overflow-hidden rounded-pill">
                          <Skeleton index={0} width="100%" height="100%" radius={0} />
                        </span>
                      </div>
                    )}
                  </li>
                ))}
                <span className="sr-only">Memuat status jaringan…</span>
              </ul>
            }
          />
        ) : !attention.length ? (
          <div className="px-6 pb-6 max-sm:px-0">
            <EmptyState icon={<EmptyFigure name="Hub" label="Hub: semua perangkat normal" />} isCompact title="Semua perangkat normal" description="Perangkat yang mati, beranomali, atau dengan latency tinggi akan muncul di sini beserta jumlah perangkat terdampak." />
          </div>
        ) : (
          <div className="flex flex-col">
            <ul id="perlu-perhatian-list" aria-label="Perlu perhatian" className="flex flex-col">
              {shown.map((a, i) => {
                const affected = impactById.get(a.id) ?? []
                const since = a.level === 'down' ? live[a.id]?.since : undefined
                return (
                  <IssueRow
                    key={a.id}
                    first={i === 0}
                    className={i >= MAX_ATTENTION ? 'enter' : undefined}
                    style={i >= MAX_ATTENTION ? enterDelay(i - MAX_ATTENTION) : undefined}
                    dot={<StatusDot variant={LEVEL_DOT[a.level].variant} label={LEVEL_DOT[a.level].label} />}
                    title={`${a.name} ${a.detail.toLowerCase()}`}
                    meta={
                      <>
                        {place(a.id, a.building)}
                        {affected.length > 0 && <span className="text-status-danger">{`, ${num(affected.length)} ${nounOf(affected.map((id) => dev.get(id)?.type))} terdampak`}</span>}
                      </>
                    }
                    when={since && now ? ago(since, now) : undefined}
                    href={a.href}
                    label={`${a.action} ${a.name}`}
                    actions={i === 0 ? (
                      <Button label="Lihat di twin" variant="secondary" size="sm" icon={pin} href={twinNode(a.id)} onClick={(e) => onLinkClick(e, { transition: true })} />
                    ) : undefined}
                  />
                )
              })}
            </ul>
            {more > 0 && (
              <div className="flex px-4 pt-1 pb-2 max-sm:px-0">
                <Button
                  label={expanded ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${num(attention.length)})`}
                  variant="ghost"
                  size="sm"
                  aria-expanded={expanded}
                  aria-controls="perlu-perhatian-list"
                  onClick={() => setExpanded((x) => !x)}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </DashCard>
  )
}

// Baris perangkat bermasalah: [titik] [judul + waktu / meta] lalu aksi Lihat di twin pada baris teratas.
function IssueRow({ first, dot, title, meta, when, href, label, actions, className, style }: {
  first?: boolean
  dot: ReactNode
  title: string
  meta: ReactNode
  when?: string
  href: string
  label: string
  actions?: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <li className={cn('flex flex-col gap-3 px-6 py-4 max-sm:px-0', !first && 'border-t border-line', className)} style={style}>
      <a
        href={href}
        aria-label={label}
        onClick={(e) => onLinkClick(e)}
        className="-mx-2 -my-1 flex min-w-0 cursor-pointer items-start gap-3 rounded-inset px-2 py-1 text-fg no-underline transition-colors duration-fast ease-out hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-interactive focus-visible:-outline-offset-2"
      >
        <span className="flex h-5 w-2 shrink-0 items-center">{dot}</span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-body font-emphasis wrap-anywhere tabular-nums">{title}</span>
            {when && <span className="shrink-0 text-caption text-fg-subtle tabular-nums">{when}</span>}
          </span>
          <span className="text-caption text-fg-muted wrap-anywhere tabular-nums">{meta}</span>
        </span>
      </a>
      {actions && <div className="ms-5 flex flex-wrap gap-2">{actions}</div>}
    </li>
  )
}

// Subjudul halaman: kampus, isi digital twin, dan waktu status live terakhir (ponsel: kampus + waktu saja)
function HeaderMeta() {
  const data = useDataStore((s) => s.data)
  // Waktu status terakhir: sumber live memberi data (seen), atau poll status terakhir yang berhasil (at)
  const seen = useLive((s) => s.seen ?? s.at)
  return (
    <span className="tabular-nums">
      {CAMPUS.short}
      {data && <span className="max-sm:hidden">{`, ${num(data.buildings.length)} gedung, ${num(data.devices.features.length)} perangkat`}</span>}
      {seen ? `, diperbarui ${hm(seen)}` : ''}
    </span>
  )
}

export default function Overview() {
  const metricsSource = useMetrics((s) => s.summary?.source ?? s.source)
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Dashboard' }]}>
      <div className="mx-auto flex w-full max-w-360 flex-col gap-6 max-sm:gap-4">
        <PageHeader title="Dashboard" subtitle={<HeaderMeta />} />

        {metricsSource === 'dummy' && (
          <Notice
            status="info"
            title="Data telemetri contoh (dummy)"
            description="Metrik link backbone dan anomali pada ringkasan ini menggunakan data simulasi."
          />
        )}

        {/* Tidak ada banner error halaman; setiap kartu menampilkan error dan Coba lagi-nya sendiri lewat DataState */}
        <IncidentBanner />
        <OverviewSummary />

        <div className="flex flex-col gap-4 max-sm:gap-8">
          <div className="flex flex-col items-stretch gap-4 max-sm:gap-8 lg:flex-row">
            {/* Peta kampus = pusat halaman: lebih dulu di DOM dan di layar, di ponsel juga. Tanpa enter: MapPanel memuat
                viewTransitionName netmap-map; animasi masuk akan menyembunyikan target morf peta. */}
            <div className={cn('flex flex-col', MAP_COL)}>
              <Suspense fallback={<MapPanelFallback />}>
                <MapPanel />
              </Suspense>
            </div>
            <AttentionPanel className="lg:w-100 lg:shrink-0" />
          </div>
        </div>
      </div>
    </Shell>
  )
}

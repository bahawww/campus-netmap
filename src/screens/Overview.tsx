// Ringkasan kampus (/): kepala halaman, banner gangguan (satu kalimat "ada masalah apa" + Lihat di twin / Buka alarm), pita KPI
// 5 kolom (2x2 di ponsel), lalu peta kampus dengan grid chip gedung dan kartu "Perlu tindakan" yang sejajar tinggi, dan
// "Berikutnya" (pemeliharaan terjadwal) selebar halaman. Semua angka dari store yang sama dengan halaman lain; tanpa data cerita.
// Grafik trafik dan tekanan infrastruktur (gaya NOC) ada di Pemantauan (screens/NetworkPressure.tsx).
import { Suspense, lazy, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowRight, CheckCircle2, MapPin, TriangleAlert, Wrench } from '../icons'
import { fetchAlarms, useAlarms, type Alarm } from '../alarms'
import { DataState } from '../components/DataState'
import { retryData, useDataStore } from '../dataStore'
import { floorName } from '../dataUtil'
import { enterDelay } from '../formwork/styles'
import { CAMPUS } from '../labels'
import { authed, nms as fetchNms, useLive, useLiveDevices, type Nms } from '../live'
import { useMetrics } from '../metrics/client'
import type { Attention, Level } from '../overview'
import { useOverview } from '../overviewHooks'
import Shell from '../shell/Shell'
import { PageHeader } from '../components/PageHeader'
import { RouterLink } from '../components/Panel'
import { formatDuration, num, pct, time, unit, NONE } from '../format'
import { EmptyFigure } from '../components/EmptyFigure'
import { onLinkClick } from '../router'
import type { DeviceProps } from '../types'
import { DashCard, KpiTiles, MAP_H, type Kpi } from './dashUi'
import { ago, nounOf, useRootAlarms } from './attentionUtil'
import { cn } from '../ui/cn'
import { Badge, Button, EmptyState, Skeleton, StatusDot } from '../ui'

// MapPanel (maplibre) dimuat terpisah dari chunk ringkasan; kerangka ini memakai bentuk kartu yang sama supaya isi tidak melompat
const MapPanel = lazy(() => import('./MapPanel'))
// Dari lg: peta fleksibel + kartu kanan selebar 400 (mockup 1440: 704 + 16 + 400); keduanya setinggi baris
const MAP_COL = 'lg:min-w-0 lg:flex-1'
function MapPanelFallback() {
  return (
    <DashCard title="Peta kampus" flat className={MAP_COL} bodyClassName="gap-4 px-6 pb-6 max-sm:px-0 max-sm:pb-0">
      <div role="status" aria-label="Memuat peta kampus" className={MAP_H}>
        <Skeleton width="100%" height="100%" radius={3} />
        <span className="sr-only">Memuat peta kampus…</span>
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
// Tautan teks (Semua alarm): aksen, garis bawah saat hover dengan offset 4, cincin fokus aksen
const LINK = 'inline-flex items-center gap-1 rounded-chip text-secondary text-accent no-underline hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const twinNode = (id: string) => `/digital-twin?node=${encodeURIComponent(id)}`
const hm = (t: number) => time(t).replace(':', '.')
// "LTB dan SB", "A, B, dan C"; lebih dari tiga diringkas
const joinNames = (names: readonly string[]) =>
  names.length <= 2 ? names.join(' dan ') : names.length === 3 ? `${names[0]}, ${names[1]}, dan ${names[2]}` : `${names.slice(0, 2).join(', ')}, dan ${num(names.length - 2)} gedung lain`

// Telemetri 24 jam (/api/nms, sumber yang sama dengan Pemantauan) dan target SLA (/api/sla, sekali per sesi).
// Disegarkan tiap menit selagi tab terlihat.
let slaTarget: number | null = null
function useTelemetry() {
  const [stats, setStats] = useState<Nms | null>(null)
  const [target, setTarget] = useState<number | null>(slaTarget)
  useEffect(() => {
    let live = true
    const load = () => fetchNms().then((s) => { if (live) setStats(s) }, () => {})
    void load()
    if (slaTarget === null) {
      void fetch('/api/sla?days=7&by=building')
        .then(authed)
        .then((r) => (r.ok ? (r.json() as Promise<{ target?: number }>) : null))
        .then((r) => { if (typeof r?.target === 'number') { slaTarget = r.target; if (live) setTarget(r.target) } }, () => {})
    }
    const id = setInterval(() => { if (!document.hidden) void load() }, 60_000)
    return () => { live = false; clearInterval(id) }
  }, [])
  return { stats, target }
}

// Pita KPI: online, ketersediaan 24 jam, peringatan, latensi 24 jam, dan link backbone tersibuk (hanya di pita lebar)
function OverviewKpis() {
  const ov = useOverview()
  const data = useDataStore((st) => st.data)
  const links = useMetrics((s) => s.links)
  const { stats, target } = useTelemetry()
  const items = useMemo<Kpi[]>(() => {
    const c = ov?.counts
    const devType = new Map((data?.devices.features ?? []).map((f) => [f.properties.id, f.properties.type]))
    const downs = ov ? ov.attention.filter((a) => a.level === 'down') : []
    const warn = ov ? ov.attention.length - downs.length : 0
    const hours = stats?.hours ?? []
    const tot = hours.reduce((s, h) => ({ n: s.n + h.n, up: s.up + h.up }), { n: 0, up: 0 })
    const avail = tot.n ? (tot.up / tot.n) * 100 : null
    const rtts = hours.filter((h) => h.avg !== null && h.n > 0)
    const rttN = rtts.reduce((s, h) => s + h.n, 0)
    const rtt = rttN ? rtts.reduce((s, h) => s + (h.avg ?? 0) * h.n, 0) / rttN : null
    const peak = rtts.reduce<(typeof rtts)[number] | null>((m, h) => (!m || (h.avg ?? 0) > (m.avg ?? 0) ? h : m), null)
    const busy = [...(links ?? [])].filter((l) => l.backbone).sort((a, b) => b.utilPct - a.utilPct)[0]
    const loading = 'Memuat…'
    const ms = (v: number) => num(v, v < 10 ? 1 : 0)
    return [
      {
        id: 'online',
        label: 'Perangkat online',
        short: 'Online',
        value: c ? num(c.up) : NONE,
        unit: c ? `/${num(c.monitored)}` : undefined,
        tone: c?.down ? 'down' : undefined,
        noteTone: c?.down ? 'down' : c?.monitored ? 'up' : undefined,
        note: !c ? loading : c.down ? `${num(c.down)} ${nounOf(downs.map((d) => devType.get(d.id)))} mati` : c.monitored ? 'Semua merespons' : 'Belum ada perangkat dipantau',
      },
      {
        id: 'avail',
        label: 'Ketersediaan 24 jam',
        value: avail === null ? NONE : num(avail, 2),
        unit: avail === null ? undefined : '%',
        tone: avail !== null && target !== null && avail < target ? 'warn' : undefined,
        noteTone: avail !== null && target !== null ? (avail >= target ? 'up' : 'warn') : undefined,
        note: !stats ? loading : avail === null ? 'Belum ada sampel ping' : target === null ? 'Rata-rata semua hasil ping' : `${avail >= target ? 'Di atas' : 'Di bawah'} SLA ${pct(target, 1)}`,
        shortNote: avail !== null && target !== null ? `${avail >= target ? 'Di atas' : 'Di bawah'} SLA` : undefined,
      },
      {
        id: 'warn',
        label: 'Peringatan',
        value: ov ? num(warn) : NONE,
        tone: warn ? 'warn' : undefined,
        note: ov ? 'Anomali atau latensi di atas target' : loading,
        shortNote: ov ? 'Di atas target' : undefined,
      },
      {
        id: 'rtt',
        label: 'Latensi 24 jam',
        value: rtt === null ? NONE : ms(rtt),
        unit: rtt === null ? undefined : 'ms',
        note: !stats ? loading : peak ? `Puncak ${unit(peak.avg ?? 0, 'ms', (peak.avg ?? 0) < 10 ? 1 : 0)} pukul ${hm(peak.t)}` : 'Belum ada sampel RTT',
        shortNote: peak ? `Puncak ${unit(peak.avg ?? 0, 'ms', (peak.avg ?? 0) < 10 ? 1 : 0)}` : undefined,
      },
      {
        id: 'link',
        label: 'Link tersibuk',
        wideOnly: true,
        value: busy ? num(Math.round((busy.utilPct / 100) * busy.capacityGbps * 1000)) : NONE,
        unit: busy ? 'Mbps' : undefined,
        note: !links ? loading : busy ? `${pct(busy.utilPct, 0)} dari ${num(busy.capacityGbps)} Gbps · ${busy.name}` : 'Belum ada link backbone',
        bar: busy ? { value: busy.utilPct, label: `Utilisasi ${busy.name}`, tone: busy.utilPct > 85 ? 'warning' : 'neutral' } : undefined,
      },
    ]
  }, [ov, data, links, stats, target])
  return <KpiTiles items={items} label="Ringkasan jaringan kampus" />
}

// Banner gangguan: menjawab "ada masalah apa" dalam satu kalimat. Ada yang mati = galat, hanya peringatan = waspada, lainnya normal.
// Aksi (Lihat di twin, Buka alarm) hanya di layar lebar; di ponsel aksi yang sama ada di baris teratas Perlu tindakan.
function IncidentBanner() {
  const ov = useOverview()
  const data = useDataStore((s) => s.data)
  const alarmsOk = useAlarms((s) => s.ok)
  const { root, kids } = useRootAlarms()
  if (!ov || !data) return <Skeleton width="100%" height={88} radius={4} />

  const dev = new Map<string, DeviceProps>(data.devices.features.map((f) => [f.properties.id, f.properties]))
  const downs = ov.attention.filter((a) => a.level === 'down')
  const warns = ov.attention.length - downs.length
  const total = ov.counts.monitored
  let tone: 'down' | 'warn' | 'up'
  let eyebrow: string, title: string, sub: string, short: string | undefined
  let focus: Attention | undefined
  if (downs.length) {
    tone = 'down'
    focus = downs[0]
    const affected = downs.flatMap((d) => kids.get(root.get(d.id)?.id ?? -1) ?? [])
    eyebrow = ov.counts.up === 0 ? 'Terganggu' : 'Terganggu sebagian'
    title = `${num(downs.length)} ${nounOf(downs.map((d) => dev.get(d.id)?.type))} mati di ${joinNames([...new Set(downs.map((d) => d.building))])}`
    sub = [
      affected.length ? `${num(affected.length)} ${nounOf(affected.map((a) => dev.get(a.device)?.type))} ikut terputus` : null,
      warns ? `${num(warns)} peringatan lain` : null,
    ].filter(Boolean).join(' · ') || 'Tidak ada perangkat lain yang terdampak'
    // Ponsel (mockup 390): "3 peringatan", tanpa "lain"
    short = sub.replace(/ peringatan lain$/, ' peringatan')
  } else if (warns) {
    tone = 'warn'
    focus = ov.attention[0]
    eyebrow = 'Perlu perhatian'
    title = `${num(warns)} peringatan di ${joinNames([...new Set(ov.attention.map((a) => a.building))])}`
    sub = 'Anomali atau latensi di atas target, tidak ada perangkat mati'
  } else {
    tone = 'up'
    eyebrow = 'Normal'
    title = total ? 'Semua perangkat merespons' : 'Belum ada perangkat dipantau'
    sub = total ? `${num(total)} perangkat terpantau tanpa peringatan` : 'Tambahkan perangkat di editor peta Digital twin'
  }
  const rootAlarm = focus ? root.get(focus.id) : undefined
  const Icon = tone === 'up' ? CheckCircle2 : TriangleAlert
  return (
    <section
      aria-label="Status jaringan"
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card px-5 py-4 max-sm:px-4',
        tone === 'down' ? 'bg-surface-error' : tone === 'warn' ? 'bg-surface-warning' : 'bg-surface-success',
      )}
    >
      <span aria-hidden="true" className={cn('grid size-9 shrink-0 place-items-center rounded-full text-on-error', tone === 'down' ? 'bg-error-dot' : tone === 'warn' ? 'bg-warning-dot' : 'bg-dot-success')}>
        <Icon size={18} />
      </span>
      <div className="flex min-w-0 flex-1 basis-60 flex-col">
        <span className={cn('text-hint font-title', tone === 'down' ? 'text-error' : tone === 'warn' ? 'text-warning' : 'text-success')}>{eyebrow}</span>
        <span className="text-title font-title text-fg wrap-break-word tabular-nums">{title}</span>
        {short && short !== sub ? (
          <span className="text-caption text-muted wrap-break-word tabular-nums">
            <span className="max-sm:hidden">{sub}</span>
            <span className="sm:hidden">{short}</span>
          </span>
        ) : <span className="text-caption text-muted wrap-break-word tabular-nums">{sub}</span>}
      </div>
      {focus && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 max-sm:hidden">
          <Button label="Lihat di twin" variant="secondary" size="sm" icon={pin} href={twinNode(focus.id)} onClick={(e) => onLinkClick(e, { transition: true })} />
          {alarmsOk !== false && <Button label="Buka alarm" variant="primary" size="sm" href={rootAlarm ? `/alarm/${rootAlarm.id}` : '/alarm'} as={RouterLink} />}
        </div>
      )}
    </section>
  )
}

// Kaki Perlu tindakan: alarm penyebab yang selesai hari ini dan rata-rata waktu pulih 7 hari, dari /api/alarms?state=resolved
// (API yang sama dengan halaman Alarm). Dimuat ulang saat jumlah alarm aktif berubah (ada yang pulih) dan tiap 5 menit.
const DAY = 86_400_000
function useResolvedStats(now: number) {
  const activeN = useAlarms((s) => s.active.length)
  const [rows, setRows] = useState<Alarm[] | null>(null)
  useEffect(() => {
    let live = true
    const load = () => fetchAlarms('state=resolved&limit=500').then((r) => { if (live) setRows(r) }, () => {})
    void load()
    const id = setInterval(() => { if (!document.hidden) void load() }, 300_000)
    return () => { live = false; clearInterval(id) }
  }, [activeN])
  return useMemo(() => {
    if (!rows || !now) return null
    const n = new Date(now)
    const dayStart = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()
    const roots = rows.filter((a): a is Alarm & { resolved_at: number } => !a.parent && typeof a.resolved_at === 'number')
    const week = roots.filter((a) => a.resolved_at >= now - 7 * DAY)
    return {
      today: roots.filter((a) => a.resolved_at >= dayStart).length,
      mean: week.length ? week.reduce((sum, a) => sum + Math.max(0, a.resolved_at - a.opened), 0) / week.length : null,
    }
  }, [rows, now])
}

// Perlu tindakan: antrean perangkat (mati > anomali > latensi tinggi) dengan alarm penyebabnya. Baris = tautan ke alarm terbuka
// atau detail perangkat; nama aksesibel memuat aksi + nama. Baris teratas membawa aksi lengkap (Buka alarm, Lihat di twin).
export function AttentionPanel({ className }: { className?: string }) {
  const ov = useOverview()
  const alarmsOk = useAlarms((st) => st.ok)
  const now = useAlarms((st) => st.at)
  const dataErr = useDataStore((st) => st.error)
  const data = useDataStore((st) => st.data)
  const live = useLiveDevices()
  const { root, kids, counts } = useRootAlarms()
  const resolved = useResolvedStats(now)

  const attention = ov?.attention ?? []
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? attention : attention.slice(0, MAX_ATTENTION)
  const more = attention.length - MAX_ATTENTION
  const dev = useMemo(() => new Map((data?.devices.features ?? []).map((f) => [f.properties.id, f.properties])), [data])
  const bld = useMemo(() => new Map((data?.buildings ?? []).map((b) => [b.id, b])), [data])

  // Lokasi baris: gedung · lantai · ruang (tanpa data peta: nama gedung dari model saja)
  const place = (id: string, fallback: string) => {
    const d = dev.get(id)
    if (!d) return fallback
    const b = bld.get(d.building)
    return [b?.name.trim() ?? fallback, floorName(b, d.level), d.room?.trim()].filter(Boolean).join(' · ')
  }

  // Kaki (mockup): "Selesai hari ini 9" kiri, "Rata-rata pulih 7 hari 23 menit" kanan; tanpa data riwayat = hitungan alarm aktif
  const footer = ov && resolved ? (
    <>
      <span className="text-caption text-muted tabular-nums">Selesai hari ini <span className="font-title text-fg">{num(resolved.today)}</span></span>
      <span className="text-caption text-muted tabular-nums">Rata-rata pulih 7 hari <span className="font-title text-fg">{resolved.mean === null ? NONE : formatDuration(resolved.mean)}</span></span>
    </>
  ) : ov && (counts.ditangani > 0 || counts.terdampak > 0) ? (
    <>
      <span className="text-caption text-muted tabular-nums">Ditangani <span className="font-title text-fg">{num(counts.ditangani)}</span></span>
      <span className="text-caption text-muted tabular-nums">Ikut terdampak <span className="font-title text-fg">{num(counts.terdampak)}</span></span>
    </>
  ) : undefined

  return (
    <DashCard
      className={className}
      flat
      title="Perlu tindakan"
      count={attention.length > 0 ? <Badge label={num(attention.length)} variant={attention.some((a) => a.level === 'down') ? 'error' : 'warning'} /> : undefined}
      action={alarmsOk !== false ? <a href="/alarm" aria-label="Semua alarm" onClick={(e) => onLinkClick(e)} className={LINK}><span>Semua<span className="max-sm:hidden"> alarm</span></span>{arrow}</a> : undefined}
      footer={footer}
    >
      {!ov ? (
        <div className="px-6 pb-6 max-sm:px-0">
          <DataState
            label="status jaringan"
            loading
            error={dataErr}
            onRetry={retryData}
            skeleton={
              <div role="status" aria-label="Memuat status jaringan" className="flex flex-col gap-3">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} width="100%" height={44} radius={2} />)}
                <span className="sr-only">Memuat status jaringan…</span>
              </div>
            }
          />
        </div>
      ) : !attention.length ? (
        <div className="px-6 pb-6 max-sm:px-0">
          <EmptyState icon={<EmptyFigure name="Hub" label="Hub: semua perangkat normal" />} isCompact title="Semua perangkat normal" description="Tidak ada perangkat mati, beranomali, atau berlatensi di atas target." />
        </div>
      ) : (
        <div className="fade-in flex flex-col">
          <ul id="perlu-tindakan-list" aria-label="Perlu tindakan" className="flex flex-col">
            {shown.map((a, i) => {
              const al = root.get(a.id)
              const affected = al ? kids.get(al.id) ?? [] : []
              const since = al?.opened ?? (a.level === 'down' ? live[a.id]?.since : undefined)
              return (
                <AlarmRow
                  key={a.id}
                  className={i >= MAX_ATTENTION ? 'enter' : undefined}
                  style={i >= MAX_ATTENTION ? enterDelay(i - MAX_ATTENTION) : undefined}
                  dot={<StatusDot variant={LEVEL_DOT[a.level].variant} label={LEVEL_DOT[a.level].label} />}
                  // detail sudah memuat tingkatnya ("Mati", "Anomali 0,92", "Latensi 120 ms"): "Switch 1 mati"
                  title={`${a.name} ${a.detail.toLowerCase()}`}
                  meta={
                    <>
                      {place(a.id, a.building)}
                      {affected.length > 0 && <span className="text-error">{` · ${num(affected.length)} ${nounOf(affected.map((x) => dev.get(x.device)?.type))} terdampak`}</span>}
                      {/* Ponsel (mockup 390): akui ringkas di baris meta, catatan lengkap hanya di layar lebar */}
                      {al?.state === 'ack' && al.ack_by && <span className="sm:hidden">{` · diakui ${al.ack_by}`}</span>}
                    </>
                  }
                  ack={al?.state === 'ack' && al.ack_by ? <><span className="font-title text-fg">{al.ack_by}</span> mengakui{al.note ? `: "${al.note}"` : ''}</> : undefined}
                  when={since && now ? ago(since, now) : undefined}
                  href={a.href}
                  label={`${a.action} ${a.name}`}
                  actions={i === 0 ? (
                    <>
                      {a.action === 'Buka alarm' && <Button label="Buka alarm" variant="primary" size="sm" href={a.href} as={RouterLink} />}
                      <Button label="Lihat di twin" variant="secondary" size="sm" icon={pin} href={twinNode(a.id)} onClick={(e) => onLinkClick(e, { transition: true })} />
                    </>
                  ) : undefined}
                />
              )
            })}
          </ul>
          {more > 0 && (
            <div className="flex border-t border-hairline px-3 py-2 max-sm:px-0">
              <Button
                label={expanded ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${num(attention.length)})`}
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                aria-controls="perlu-tindakan-list"
                onClick={() => setExpanded((x) => !x)}
              />
            </div>
          )}
        </div>
      )}
    </DashCard>
  )
}

// Baris alarm: [titik] [judul + waktu / meta] lalu catatan akui dan aksi. Judul sampai meta = satu tautan; aksi baris teratas
// di luar tautan (tanpa elemen interaktif bersarang). Garis rambut penuh di atas tiap baris.
function AlarmRow({ dot, title, meta, ack, when, href, label, actions, className, style }: {
  dot: ReactNode
  title: string
  meta: ReactNode
  ack?: ReactNode
  when?: string
  href: string
  label: string
  actions?: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <li className={cn('flex flex-col gap-3 border-t border-hairline px-6 py-4 max-sm:px-0', className)} style={style}>
      <a
        href={href}
        aria-label={label}
        onClick={(e) => onLinkClick(e)}
        className="-mx-2 -my-1 flex min-w-0 cursor-pointer items-start gap-3 rounded-inset px-2 py-1 text-fg no-underline transition-colors duration-fast ease-out hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2"
      >
        <span className="flex h-5 w-2 shrink-0 items-center">{dot}</span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-body font-title wrap-anywhere tabular-nums">{title}</span>
            {when && <span className="shrink-0 text-hint text-text-tertiary tabular-nums">{when}</span>}
          </span>
          <span className="text-caption text-muted wrap-anywhere tabular-nums">{meta}</span>
        </span>
      </a>
      {ack && <p className="ms-5 rounded-inset max-sm:hidden bg-surface-2 px-3 py-2 text-caption text-muted wrap-break-word">{ack}</p>}
      {actions && <div className="ms-5 flex flex-wrap gap-2">{actions}</div>}
    </li>
  )
}

// Berikutnya: pemeliharaan yang sedang berjalan atau terjadwal (window di Alarm > Pemeliharaan). Tanpa window, kartu tidak tampil.
function UpNext() {
  const windows = useAlarms((s) => s.windows)
  const now = useAlarms((s) => s.at)
  const data = useDataStore((s) => s.data)
  const rows = useMemo(() => [...windows].filter((w) => w.end > now).sort((a, b) => a.start - b.start).slice(0, 2), [windows, now])
  if (!rows.length || !now) return null
  const day = (t: number) => {
    const d = new Date(t), n = new Date(now)
    const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()) / 86_400_000)
    return diff === 0 ? 'Hari ini' : diff === 1 ? 'Besok' : d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' })
  }
  const scope = (w: (typeof rows)[number]) =>
    w.scope === 'all' ? 'Seluruh kampus'
      : w.scope === 'building' ? data?.buildings.find((b) => b.id === w.target)?.name.trim() ?? w.target
        : data?.devices.features.find((f) => f.properties.id === w.target)?.properties.name ?? w.target
  return (
    <DashCard title="Berikutnya" flat>
      <ul className="grid grid-cols-1 @2xl:grid-cols-2">
        {rows.map((w, i) => (
          <li key={w.id} className={cn('min-w-0 border-t border-hairline', i > 0 && '@2xl:border-l')}>
            <a
              href="/alarm?tab=maintenance"
              onClick={(e) => onLinkClick(e)}
              className="flex min-w-0 items-center gap-4 px-6 py-4 text-fg no-underline transition-colors duration-fast ease-out hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2 max-sm:px-0"
            >
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-inset bg-surface-2 text-muted"><Wrench size={16} /></span>
              <span className="flex min-w-0 flex-col">
                <span className="text-body font-title wrap-anywhere">{w.title}</span>
                <span className="text-caption text-muted tabular-nums wrap-anywhere">
                  {[w.start <= now ? `Berjalan sampai ${hm(w.end)}` : `${day(w.start)} ${hm(w.start)}-${hm(w.end)}`, scope(w), w.created_by ? `oleh ${w.created_by}` : null].filter(Boolean).join(' · ')}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </DashCard>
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
      {data && <span className="max-sm:hidden">{` · ${num(data.buildings.length)} gedung · ${num(data.devices.features.length)} perangkat`}</span>}
      {seen ? ` · diperbarui ${hm(seen)}` : ''}
    </span>
  )
}

export default function Overview() {
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Ringkasan' }]}>
      <div className="mx-auto flex w-full max-w-360 flex-col gap-6 max-sm:gap-4">
        <PageHeader title="Ringkasan" subtitle={<HeaderMeta />} />

        {/* Tidak ada banner error halaman; setiap kartu menampilkan error dan Coba lagi-nya sendiri lewat DataState */}
        <IncidentBanner />
        <OverviewKpis />

        {/* Kartu: 40 di bawah pita KPI, 16 antar kartu (mockup 1440); ponsel 24 dan 32 */}
        <div className="mt-4 flex flex-col gap-4 max-sm:mt-2 max-sm:gap-8">
          <div className="flex flex-col items-stretch gap-4 max-sm:gap-8 lg:flex-row">
            {/* Peta kampus = pusat halaman: lebih dulu di DOM dan di layar, di ponsel juga. Tanpa enter: MapPanel memuat
                viewTransitionName netmap-map; animasi masuk akan menyembunyikan target morf peta. */}
            <Suspense fallback={<MapPanelFallback />}>
              <MapPanel className={MAP_COL} />
            </Suspense>
            <AttentionPanel className="lg:w-100 lg:shrink-0" />
          </div>

          <UpNext />
        </div>
      </div>
    </Shell>
  )
}

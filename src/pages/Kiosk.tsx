// Layar dinding NOC (/dinding): dua zona tetap (zona alarm aktif selalu terlihat + zona rotasi) untuk TV 1920x1080 & proyektor.
// Mengikuti tema sistem (terang/gelap, toggle tetap di header) dengan token peran WCAG AA dan bahasa Opsi 0.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
// Layar dinding dibaca dari jauh: ikon Solar gaya Bold, bukan Linear seperti bagian app lain.
import { DangerIcon as AlertOctagon } from '@solar-icons/react/bold/danger'
import { DangerTriangleIcon as AlertTriangle } from '@solar-icons/react/bold/danger-triangle'
import { ArrowLeftIcon as ArrowLeft } from '@solar-icons/react/bold/arrow-left'
import { CheckCircleIcon as CheckCircle2 } from '@solar-icons/react/bold/check-circle'
import { QuestionCircleIcon as HelpCircle } from '@solar-icons/react/bold/question-circle'
import { FullScreenIcon as Maximize } from '@solar-icons/react/bold/full-screen'
import { QuitFullScreenIcon as Minimize } from '@solar-icons/react/bold/quit-full-screen'
import { PauseIcon as Pause } from '@solar-icons/react/bold/pause'
import { PlayIcon as Play } from '@solar-icons/react/bold/play'
import { WrenchIcon as Wrench } from '@solar-icons/react/bold/wrench'
import { CloseCircleIcon as XCircle } from '@solar-icons/react/bold/close-circle'
import MapView from '../components/MapView'
import ThemeToggle from '../components/ThemeToggle'
import { Skeleton } from '../components/ui/Skeleton'
import { ErrorState } from '../components/ui/ErrorState'
import { useAlarms, isOpen, type Alarm } from '../alarms'
import { useDataStore } from '../dataStore'
import { useEditor } from '../editorStore'
import {
  LIVE_POLL_MS,
  buildingHealth,
  countStatus,
  effStatus,
  liveOverride,
  useLive,
  useLiveDevices,
} from '../live'
import { POLL_MS } from '../metrics/client'
import { onLinkClick, useRoute } from '../router'
import {
  alarmCardMeta,
  alertCountTone,
  buildingCardMeta,
  dataBasi,
  ratioCardTone,
  rotasiDetik,
  type AlarmCardState,
  type KioskTone,
} from '../kiosk'
import { cx } from '../ui'

const SLIDES = [
  { id: 'gedung', label: 'Status gedung' },
  { id: 'ringkasan', label: 'Ringkasan jaringan' },
  { id: 'bermasalah', label: 'Perangkat bermasalah' },
] as const

// Satu warna status per kartu (tint surface-* + border & teks status; lolos AA di mode terang dan gelap)
const CARD_TONE: Record<KioskTone, string> = {
  success: 'border-(--color-success)/40 bg-(--color-surface-success)',
  warning: 'border-(--color-warning)/50 bg-(--color-surface-warning)',
  error: 'border-(--color-error)/55 bg-(--color-surface-error)',
  neutral: 'border-(--color-border-strong)/45 bg-(--color-surface-2)',
}

const STATUS_TEXT: Record<KioskTone, string> = {
  success: 'text-(--color-success)',
  warning: 'text-(--color-warning)',
  error: 'text-(--color-error)',
  neutral: 'text-(--color-muted)',
}

const PILL_TONE: Record<KioskTone, string> = {
  success: 'border-(--color-success)/40 bg-(--color-surface-success) text-(--color-success)',
  warning: 'border-(--color-warning)/50 bg-(--color-surface-warning) text-(--color-warning)',
  error: 'border-(--color-error-fill) bg-(--color-error-fill) text-(--color-on-fill)',
  neutral: 'border-(--color-border-strong)/45 bg-(--color-surface-2) text-(--color-muted)',
}

const CTRL_BASE =
  'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border-2 text-body-lg font-title whitespace-nowrap select-none transition-[background-color,border-color,color,transform] duration-(--motion-dur-fast) active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 xl:h-12 xl:text-base'

const CTRL_SECONDARY =
  'border-(--color-border-strong) bg-(--color-bg) text-(--color-fg) hover:bg-(--color-surface)'

const CTRL_PRESSED =
  'border-(--color-accent) bg-(--color-surface-accent) text-(--color-accent)'

const CTRL_GHOST =
  'border-transparent bg-transparent text-(--color-muted) hover:bg-(--color-surface) hover:text-(--color-fg)'

const jam = (t: number) =>
  new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

function fmtDur(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} dtk`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} mnt`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} j ${m % 60} mnt`
  return `${Math.floor(h / 24)} hari ${h % 24} j`
}

function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

interface AlarmRow {
  key: string
  name: string
  state: AlarmCardState
  since: number
  kids: number
  escalations: number
  ackBy: string | null
  note: string | null
}

function buildAlarmRows(
  active: readonly Alarm[],
  downFallback: readonly { id: string; name: string; since: number }[],
): AlarmRow[] {
  if (active.length > 0) {
    const ids = new Set(active.map((a) => a.id))
    const kids = new Map<number, number>()
    for (const a of active) {
      if (a.parent && ids.has(a.parent)) {
        kids.set(a.parent, (kids.get(a.parent) ?? 0) + 1)
      }
    }
    const top = active.filter((a) => !a.parent || !ids.has(a.parent))
    const rank = (a: Alarm) => {
      if (a.suppressed) return 4
      if (a.state === 'ack') return 3
      if (a.escalations > 0) return 0
      if ((kids.get(a.id) ?? 0) > 0) return 1
      return 2
    }
    return [...top]
      .sort((a, b) => rank(a) - rank(b) || a.opened - b.opened)
      .map((a) => ({
        key: `alarm-${a.id}`,
        name: a.name || a.device,
        state: a.suppressed ? 'suppressed' : a.state === 'ack' ? 'ack' : 'open',
        since: a.opened,
        kids: kids.get(a.id) ?? 0,
        escalations: a.escalations,
        ackBy: a.ack_by,
        note: a.note,
      }))
  }
  return downFallback.map((d) => ({
    key: `live-${d.id}`,
    name: d.name,
    state: 'open',
    since: d.since,
    kids: 0,
    escalations: 0,
    ackBy: null,
    note: null,
  }))
}

function ToneIcon({ tone, className = 'size-5 shrink-0' }: { tone: KioskTone; className?: string }) {
  switch (tone) {
    case 'success':
      return <CheckCircle2 aria-hidden="true" className={className} />
    case 'warning':
      return <AlertTriangle aria-hidden="true" className={className} />
    case 'error':
      return <XCircle aria-hidden="true" className={className} />
    case 'neutral':
      return <HelpCircle aria-hidden="true" className={className} />
    default: {
      const _exhaustive: never = tone
      return _exhaustive
    }
  }
}

function KioskPill({
  tone,
  children,
  className,
}: {
  tone: KioskTone
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center gap-2 rounded-full border-2 px-3.5 py-1.5 text-body-lg font-title whitespace-nowrap xl:text-base',
        PILL_TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

function WallClock({ now }: { now: number }) {
  const at = useLive((s) => s.at)
  const ok = useLive((s) => s.ok)
  const stale = useLive((s) => s.stale)
  const basi = !ok || stale || dataBasi(at, now, liveOverride.on ? POLL_MS : LIVE_POLL_MS)

  return (
    <div className="flex flex-wrap items-center gap-3 sm:gap-5">
      {basi && (
        <span role="alert">
          <KioskPill tone="error">
            <AlertTriangle aria-hidden="true" className="size-5 shrink-0" />
            <span>Data basi</span>
          </KioskPill>
        </span>
      )}
      <div className="flex flex-col items-start sm:items-end">
        <span className="font-mono text-3xl font-figure leading-none tracking-tight text-(--color-fg) tabular-nums sm:text-wall 2xl:text-5xl">
          {jam(now)}
        </span>
        <span
          className={cx(
            'mt-1 font-mono text-body-lg tabular-nums xl:text-base',
            basi ? 'text-(--color-error)' : 'text-(--color-muted)',
          )}
        >
          {at ? `Diperbarui ${jam(at)} (${fmtDur(now - at)} lalu)` : 'Belum ada sampel status'}
        </span>
      </div>
    </div>
  )
}

export default function Kiosk() {
  const search = useRoute((s) => s.search)
  const rot = rotasiDetik(search)
  const data = useDataStore((s) => s.data)
  const dataError = useDataStore((s) => s.error)
  const loadData = useDataStore((s) => s.load)
  const live = useLiveDevices()
  const events = useLive((s) => s.events)
  const activeAlarms = useAlarms((s) => s.active)
  const windows = useAlarms((s) => s.windows)
  const maintIds = useAlarms((s) => s.maint)

  const [now, setNow] = useState(() => Date.now())
  const [pane, setPane] = useState(0)
  const [paused, setPaused] = useState(() => prefersReducedMotion())
  const [idle, setIdle] = useState(false)
  const [full, setFull] = useState(() => (typeof document !== 'undefined' ? !!document.fullscreenElement : false))

  // Detak jam tiap 1 detik
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  // Matikan mode edit peta saat membuka layar dinding; tema tetap mengikuti pengaturan sistem/pengguna
  useEffect(() => {
    useEditor.getState().setEditing(false)
  }, [])

  // Rotasi slide otomatis saat tidak dijeda
  useEffect(() => {
    if (paused) return
    const id = setInterval(() => setPane((p) => (p + 1) % SLIDES.length), rot * 1000)
    return () => clearInterval(id)
  }, [paused, rot])

  // Sembunyikan kursor setelah 4 detik diam (kontrol tetap terlihat dan bisa difokus keyboard)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const wake = () => {
      setIdle(false)
      clearTimeout(t)
      t = setTimeout(() => setIdle(true), 4000)
    }
    wake()
    addEventListener('pointermove', wake)
    return () => {
      clearTimeout(t)
      removeEventListener('pointermove', wake)
    }
  }, [])

  useEffect(() => {
    const onFs = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  // Peta di-resize saat slide Ringkasan jaringan aktif
  useEffect(() => {
    if (pane === 1) dispatchEvent(new Event('resize'))
  }, [pane])

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen().catch(() => { /* ditolak browser */ })
  }

  const buildingMap = useMemo(
    () => new Map((data?.buildings ?? []).map((b) => [b.id, b.name])),
    [data],
  )

  const maintSet = useMemo(() => new Set(maintIds), [maintIds])

  const allDevices = useMemo(
    () => data?.devices.features.map((f) => f.properties) ?? [],
    [data],
  )

  const totalCounts = useMemo(
    () => countStatus(allDevices, live),
    [allDevices, live],
  )

  const buildingRows = useMemo(() => {
    if (!data) return []
    return data.buildings
      .map((b) => {
        const ds = allDevices.filter((d) => d.building === b.id)
        const c = countStatus(ds, live)
        const meta = buildingCardMeta(buildingHealth(c))
        return { id: b.id, name: b.name, c, tone: meta.tone, statusLabel: meta.label }
      })
      .filter((r) => r.c.total > 0)
      .sort((a, b) => b.c.down - a.c.down || a.name.localeCompare(b.name, 'id'))
  }, [data, allDevices, live])

  const downDevices = useMemo(
    () =>
      allDevices
        .filter((d) => effStatus(d, live) === 'down')
        .sort((a, b) => (live[a.id]?.since ?? 0) - (live[b.id]?.since ?? 0)),
    [allDevices, live],
  )

  const alarmFallback = useMemo(
    () =>
      downDevices
        .filter((d) => !maintSet.has(d.id))
        .map((d) => ({ id: d.id, name: d.name, since: live[d.id]?.since ?? now })),
    [downDevices, maintSet, live, now],
  )

  const alarmRows = useMemo(
    () => buildAlarmRows(activeAlarms, alarmFallback),
    [activeAlarms, alarmFallback],
  )

  const openCount = useMemo(() => {
    if (activeAlarms.length > 0) return activeAlarms.filter(isOpen).length
    return alarmFallback.length
  }, [activeAlarms, alarmFallback])

  const activeMaint = useMemo(
    () => windows.filter((w) => w.start <= now && w.end >= now),
    [windows, now],
  )

  const recentEvents = useMemo(
    () => [...events].sort((a, b) => b.t - a.t).slice(0, 10),
    [events],
  )

  const healthyBuildings = buildingRows.filter((b) => b.tone === 'success').length
  const hasCritical = openCount > 0 || totalCounts.down > 0
  const hasMonitored = totalCounts.monitored > 0

  const kpiCards = [
    {
      id: 'online',
      label: 'Perangkat online',
      value: `${totalCounts.up}/${totalCounts.monitored}`,
      tone: ratioCardTone(totalCounts.up, totalCounts.monitored),
    },
    {
      id: 'down',
      label: 'Perangkat mati',
      value: String(totalCounts.down),
      tone: alertCountTone(totalCounts.down, hasMonitored),
    },
    {
      id: 'buildings',
      label: 'Gedung normal',
      value: `${healthyBuildings}/${buildingRows.length}`,
      tone: ratioCardTone(healthyBuildings, buildingRows.length),
    },
    {
      id: 'alarms',
      label: 'Alarm terbuka',
      value: String(openCount),
      tone: alertCountTone(openCount, hasMonitored),
    },
  ] as const

  const paneCls = (i: number) =>
    cx(
      'absolute inset-0 flex flex-col overflow-y-auto transition-opacity duration-(--motion-dur-base) motion-reduce:transition-none',
      pane !== i && 'pointer-events-none opacity-0',
    )

  const selectSlide = (next: number) => {
    setPane(next)
    document.getElementById(`kiosk-tab-${SLIDES[next].id}`)?.focus()
  }

  return (
    <div
      className={cx(
        'flex min-h-dvh flex-col gap-5 overflow-x-clip bg-(--color-bg) p-4 text-(--color-fg) sm:p-6 lg:h-dvh lg:overflow-hidden xl:p-7',
        idle && 'lg:cursor-none',
      )}
    >
      {/* Header status kampus */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-(--color-border) pb-4">
        <div className="flex min-w-0 flex-wrap items-center gap-3 sm:gap-4">
          <h1 className="truncate text-2xl font-title tracking-tight text-(--color-fg) sm:text-3xl 2xl:text-4xl">
            Layar dinding NetTwin
          </h1>
          {hasCritical ? (
            <KioskPill tone="error">
              <AlertOctagon aria-hidden="true" className="size-5 shrink-0" />
              <span className="font-mono tabular-nums">
                {openCount > 0 ? `${openCount} alarm terbuka` : `${totalCounts.down} perangkat mati`}
              </span>
            </KioskPill>
          ) : hasMonitored ? (
            <KioskPill tone="success">
              <CheckCircle2 aria-hidden="true" className="size-5 shrink-0" />
              <span className="tabular-nums">
                Semua normal ({totalCounts.up}/{totalCounts.monitored})
              </span>
            </KioskPill>
          ) : (
            <KioskPill tone="neutral">
              <HelpCircle aria-hidden="true" className="size-5 shrink-0" />
              <span>Menunggu data</span>
            </KioskPill>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-5">
          <WallClock now={now} />
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-pressed={paused}
              onClick={() => setPaused((p) => !p)}
              className={cx(CTRL_BASE, 'px-4 xl:px-5', paused ? CTRL_PRESSED : CTRL_SECONDARY)}
            >
              {paused ? (
                <Play aria-hidden="true" className="size-5 shrink-0" />
              ) : (
                <Pause aria-hidden="true" className="size-5 shrink-0" />
              )}
              <span>{paused ? 'Lanjut' : 'Jeda'}</span>
            </button>
            <ThemeToggle
              className={cx(CTRL_BASE, CTRL_SECONDARY, 'size-11 p-0 xl:size-12')}
              iconClass="size-6 stroke-[2.25]"
            />
            <button
              type="button"
              aria-label={full ? 'Keluar layar penuh' : 'Layar penuh'}
              title={full ? 'Keluar layar penuh' : 'Layar penuh'}
              onClick={toggleFull}
              className={cx(CTRL_BASE, CTRL_SECONDARY, 'size-11 p-0 xl:size-12')}
            >
              {full ? (
                <Minimize aria-hidden="true" className="size-6 shrink-0" />
              ) : (
                <Maximize aria-hidden="true" className="size-6 shrink-0" />
              )}
            </button>
            <a
              href="/"
              onClick={(e) => onLinkClick(e)}
              title="Keluar ke Ringkasan"
              className={cx(CTRL_BASE, CTRL_GHOST, 'px-3.5 xl:px-4')}
            >
              <ArrowLeft aria-hidden="true" className="size-5 shrink-0" />
              <span className="max-sm:sr-only">Keluar</span>
            </a>
          </div>
        </div>
      </header>

      {/* Dua zona tetap: Alarm aktif (kiri, selalu terlihat) + Zona rotasi (kanan) */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-12 xl:gap-6">
        {/* Zona 1: Alarm aktif selalu terlihat */}
        <section
          aria-labelledby="kiosk-alarm-heading"
          className="flex min-h-0 flex-col gap-4 rounded-frame border-2 border-(--color-border) bg-(--color-surface) p-4 sm:p-5 xl:p-6 lg:col-span-4"
        >
          <div className="flex items-center justify-between gap-3 border-b-2 border-(--color-border) pb-3.5">
            <div className="flex min-w-0 items-center gap-3">
              {openCount > 0 && (
                <span aria-hidden="true" className="relative flex size-3.5 shrink-0">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-(--color-error) opacity-75 motion-reduce:animate-none" />
                  <span className="relative inline-flex size-3.5 rounded-full bg-(--color-error)" />
                </span>
              )}
              <h2 id="kiosk-alarm-heading" className="truncate text-xl font-title tracking-tight text-(--color-fg) sm:text-2xl 2xl:text-3xl">
                Alarm aktif
              </h2>
            </div>
            <KioskPill tone={openCount > 0 ? 'error' : 'neutral'} className="font-mono tabular-nums">
              {alarmRows.length}
            </KioskPill>
          </div>

          {activeMaint.length > 0 && (
            <div className="flex items-start gap-3 rounded-card border-2 border-(--color-border-strong)/45 bg-(--color-surface-2) px-4 py-3 text-body-lg text-(--color-muted) xl:text-base">
              <Wrench aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-(--color-fg)" />
              <span className="min-w-0">
                Pemeliharaan aktif:{' '}
                <span className="font-title text-(--color-fg)">{activeMaint[0].title}</span>
                {activeMaint.length > 1 ? ` (+${activeMaint.length - 1} lainnya)` : ''}
              </span>
            </div>
          )}

          {!data ? (
            <div className="flex flex-col gap-3" role="status" aria-label="Memuat alarm aktif">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : alarmRows.length > 0 ? (
            <ul
              tabIndex={0}
              aria-label="Daftar alarm aktif"
              className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-card focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
            >
              {alarmRows.slice(0, 8).map((a) => {
                const meta = alarmCardMeta(a.state)
                return (
                  <li
                    key={a.key}
                    className={cx(
                      'flex flex-col gap-2 rounded-frame border-2 p-4 xl:p-5',
                      CARD_TONE[meta.tone],
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 truncate text-lg font-title text-(--color-fg) xl:text-xl">
                        {a.name}
                      </span>
                      <span
                        className={cx(
                          'inline-flex shrink-0 items-center gap-1.5 text-body-lg font-title whitespace-nowrap xl:text-base',
                          STATUS_TEXT[meta.tone],
                        )}
                      >
                        {a.state === 'suppressed' ? (
                          <Wrench aria-hidden="true" className="size-5 shrink-0" />
                        ) : (
                          <ToneIcon tone={meta.tone} />
                        )}
                        <span>{meta.label}</span>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-body-lg text-(--color-muted) xl:text-base">
                      <span className="font-mono tabular-nums">Durasi {fmtDur(now - a.since)}</span>
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {a.kids > 0 && (
                          <span className={cx('font-mono font-title tabular-nums', STATUS_TEXT[meta.tone])}>
                            +{a.kids} terdampak
                          </span>
                        )}
                        {a.escalations > 0 && (
                          <span className={cx('font-mono font-title tabular-nums', STATUS_TEXT[meta.tone])}>
                            Eskalasi {a.escalations}×
                          </span>
                        )}
                        {a.ackBy && <span>oleh {a.ackBy}</span>}
                      </span>
                    </div>
                    {a.note && (
                      <p className="truncate text-body-lg text-(--color-muted) xl:text-base">{a.note}</p>
                    )}
                  </li>
                )
              })}
              {alarmRows.length > 8 && (
                <li className="py-1 text-center font-mono text-body-lg text-(--color-muted) tabular-nums xl:text-base">
                  +{alarmRows.length - 8} alarm lainnya
                </li>
              )}
            </ul>
          ) : (
            <div
              className={cx(
                'flex flex-1 flex-col items-start justify-center gap-3 rounded-frame border-2 p-6 xl:p-8',
                CARD_TONE[hasMonitored ? 'success' : 'neutral'],
              )}
            >
              <ToneIcon
                tone={hasMonitored ? 'success' : 'neutral'}
                className={cx('size-10 shrink-0', STATUS_TEXT[hasMonitored ? 'success' : 'neutral'])}
              />
              {hasMonitored && (
                <span className="font-mono text-wall font-figure leading-none tracking-tight text-(--color-success) tabular-nums 2xl:text-6xl">
                  {totalCounts.up}/{totalCounts.monitored}
                </span>
              )}
              <p className="text-xl font-title text-(--color-fg) xl:text-2xl">
                Semua perangkat terpantau normal
              </p>
              <p className="text-base text-(--color-muted) tabular-nums xl:text-lg">
                {hasMonitored
                  ? `${totalCounts.up} dari ${totalCounts.monitored} perangkat beroperasi tanpa alarm terbuka.`
                  : 'Belum ada perangkat terpantau.'}
              </p>
            </div>
          )}
        </section>

        {/* Zona 2: Zona rotasi (Status gedung / Ringkasan jaringan / Perangkat bermasalah) */}
        <section
          aria-labelledby="kiosk-stage-heading"
          className="flex min-h-0 flex-col gap-4 rounded-frame border-2 border-(--color-border) bg-(--color-surface) p-4 sm:p-5 xl:p-6 lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-(--color-border) pb-3.5">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <h2 id="kiosk-stage-heading" className="truncate text-xl font-title tracking-tight text-(--color-fg) sm:text-2xl 2xl:text-3xl">
                {SLIDES[pane].label}
              </h2>
              <KioskPill tone={paused ? 'warning' : 'neutral'} className="font-mono tabular-nums">
                {paused ? 'Dijeda' : `Tiap ${rot} dtk`}
              </KioskPill>
            </div>

            <div role="tablist" aria-label="Pilih tampilan zona rotasi" className="flex flex-wrap items-center gap-2">
              {SLIDES.map((s, i) => {
                const active = i === pane
                return (
                  <button
                    key={s.id}
                    id={`kiosk-tab-${s.id}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls={`kiosk-panel-${s.id}`}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setPane(i)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowRight') { e.preventDefault(); selectSlide((i + 1) % SLIDES.length) }
                      else if (e.key === 'ArrowLeft') { e.preventDefault(); selectSlide((i - 1 + SLIDES.length) % SLIDES.length) }
                      else if (e.key === 'Home') { e.preventDefault(); selectSlide(0) }
                      else if (e.key === 'End') { e.preventDefault(); selectSlide(SLIDES.length - 1) }
                    }}
                    className={cx(
                      'inline-flex min-h-11 cursor-pointer items-center gap-2.5 rounded-full border-2 px-4 text-body-lg font-title transition-colors duration-(--motion-dur-fast) motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 xl:px-5 xl:text-base',
                      active
                        ? 'border-(--color-accent) bg-(--color-surface-accent) text-(--color-accent)'
                        : 'border-(--color-border) bg-(--color-bg) text-(--color-muted) hover:border-(--color-border-strong) hover:text-(--color-fg)',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cx(
                        'size-3 rounded-full',
                        active ? 'bg-(--color-accent)' : 'bg-(--color-neutral)',
                      )}
                    />
                    <span>{s.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {!data && dataError ? (
            <div className="flex flex-1 items-center justify-center">
              <ErrorState className="w-full max-w-md" title="Gagal memuat layar dinding" description={dataError} onRetry={() => void loadData()} />
            </div>
          ) : !data ? (
            <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2" role="status" aria-label="Memuat tampilan layar dinding">
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full" />
            </div>
          ) : (
            <div className="relative min-h-[420px] flex-1 lg:min-h-0">
              {/* Slide 0: Status gedung */}
              <div
                id={`kiosk-panel-${SLIDES[0].id}`}
                role="tabpanel"
                aria-labelledby={`kiosk-tab-${SLIDES[0].id}`}
                tabIndex={pane === 0 ? 0 : -1}
                inert={pane !== 0}
                className={paneCls(0)}
              >
                {buildingRows.length ? (
                  <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {buildingRows.map((b) => (
                      <li
                        key={b.id}
                        className={cx(
                          'flex flex-col gap-3 rounded-frame border-2 p-4 xl:p-5',
                          CARD_TONE[b.tone],
                        )}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <span className="min-w-0 truncate text-lg font-title text-(--color-fg) xl:text-xl 2xl:text-2xl">
                            {b.name}
                          </span>
                          <span
                            className={cx(
                              'inline-flex shrink-0 items-center gap-1.5 text-body-lg font-title whitespace-nowrap xl:text-base',
                              STATUS_TEXT[b.tone],
                            )}
                          >
                            <ToneIcon tone={b.tone} />
                            <span>{b.statusLabel}</span>
                          </span>
                        </div>
                        <div className="flex items-baseline gap-2.5">
                          <span
                            className={cx(
                              'font-mono text-wall font-figure leading-none tracking-tight tabular-nums 2xl:text-5xl',
                              STATUS_TEXT[b.tone],
                            )}
                          >
                            {b.c.monitored ? `${b.c.up}/${b.c.monitored}` : '-'}
                          </span>
                          <span className="text-body-lg font-title text-(--color-muted) xl:text-base">
                            online
                          </span>
                        </div>
                        <p className="font-mono text-body-lg text-(--color-muted) tabular-nums xl:text-base">
                          {b.c.down > 0 ? `${b.c.down} mati` : '0 mati'}
                          {b.c.none > 0 ? `, ${b.c.none} tanpa data` : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-lg text-(--color-muted) xl:text-xl">Belum ada gedung terpantau.</p>
                )}
              </div>

              {/* Slide 1: Ringkasan jaringan + Peta digital twin */}
              <div
                id={`kiosk-panel-${SLIDES[1].id}`}
                role="tabpanel"
                aria-labelledby={`kiosk-tab-${SLIDES[1].id}`}
                inert={pane !== 1}
                className={cx(paneCls(1), 'gap-4 overflow-hidden')}
              >
                <div className="grid shrink-0 grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                  {kpiCards.map((k) => (
                    <div
                      key={k.id}
                      className={cx(
                        'flex min-w-0 flex-col gap-2 rounded-frame border-2 p-4 xl:p-5',
                        CARD_TONE[k.tone],
                      )}
                    >
                      <span className="truncate text-body-lg font-title text-(--color-muted) xl:text-base 2xl:text-lg">
                        {k.label}
                      </span>
                      <span
                        className={cx(
                          'font-mono text-3xl font-figure leading-none tracking-tight tabular-nums sm:text-wall xl:text-5xl 2xl:text-6xl',
                          STATUS_TEXT[k.tone],
                        )}
                      >
                        {k.value}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="min-h-[240px] flex-1 overflow-hidden rounded-frame border-2 border-(--color-border) bg-(--color-bg)">
                  <MapView {...data} preview />
                </div>
              </div>

              {/* Slide 2: Perangkat bermasalah & Kejadian terbaru */}
              <div
                id={`kiosk-panel-${SLIDES[2].id}`}
                role="tabpanel"
                aria-labelledby={`kiosk-tab-${SLIDES[2].id}`}
                tabIndex={pane === 2 ? 0 : -1}
                inert={pane !== 2}
                className={paneCls(2)}
              >
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <div className="flex flex-col gap-4 rounded-frame border-2 border-(--color-border) bg-(--color-bg) p-5">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-lg font-title text-(--color-fg) xl:text-xl 2xl:text-2xl">
                        Perangkat mati sekarang
                      </h3>
                      <KioskPill tone={downDevices.length > 0 ? 'error' : 'success'} className="font-mono tabular-nums">
                        {downDevices.length}
                      </KioskPill>
                    </div>
                    {downDevices.length ? (
                      <ul className="flex flex-col gap-2.5">
                        {downDevices.slice(0, 10).map((d) => (
                          <li
                            key={d.id}
                            className={cx(
                              'flex items-center justify-between gap-3 rounded-card border-2 px-4 py-3',
                              CARD_TONE.error,
                            )}
                          >
                            <div className="flex min-w-0 flex-col">
                              <span className="truncate text-base font-title text-(--color-fg) xl:text-lg 2xl:text-xl">
                                {d.name}
                              </span>
                              <span className="truncate text-body-lg text-(--color-muted) xl:text-base">
                                {buildingMap.get(d.building) ?? d.building}
                                {maintSet.has(d.id) ? ' (dalam pemeliharaan)' : ''}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-base font-title text-(--color-error) tabular-nums xl:text-lg">
                              {live[d.id] ? fmtDur(now - live[d.id].since) : '-'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className={cx('flex items-center gap-3 rounded-card border-2 p-4', CARD_TONE.success)}>
                        <CheckCircle2 aria-hidden="true" className="size-6 shrink-0 text-(--color-success)" />
                        <p className="text-base font-title text-(--color-success) xl:text-lg">
                          Tidak ada perangkat mati saat ini.
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-4 rounded-frame border-2 border-(--color-border) bg-(--color-bg) p-5">
                    <h3 className="text-lg font-title text-(--color-fg) xl:text-xl 2xl:text-2xl">
                      Kejadian terbaru
                    </h3>
                    {recentEvents.length ? (
                      <ul className="flex flex-col divide-y-2 divide-(--color-border)">
                        {recentEvents.map((e) => {
                          const up = e.status === 'up'
                          return (
                            <li key={`${e.t}-${e.id}`} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                              <span className="flex min-w-0 items-center gap-3">
                                <KioskPill tone={up ? 'success' : 'error'}>
                                  <ToneIcon tone={up ? 'success' : 'error'} />
                                  <span>{up ? 'Normal' : 'Mati'}</span>
                                </KioskPill>
                                <span className="truncate text-base font-title text-(--color-fg) xl:text-lg 2xl:text-xl">
                                  {e.name}
                                </span>
                              </span>
                              <span className="shrink-0 font-mono text-body-lg font-title text-(--color-muted) tabular-nums xl:text-base">
                                {jam(e.t)}
                              </span>
                            </li>
                          )
                        })}
                      </ul>
                    ) : (
                      <p className="text-base text-(--color-muted) xl:text-lg">Belum ada kejadian terbaru.</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}

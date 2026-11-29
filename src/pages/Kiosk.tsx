// Layar dinding NOC (/dinding): dua zona tetap (zona alarm aktif selalu terlihat + zona rotasi) dengan jeda/lanjut & indikator slide.
// Default tema gelap tanpa mengubah preferensi tersimpan; tetap kontras WCAG AA penuh di tema terang & gelap lewat token peran.
import { useEffect, useMemo, useState } from 'react'
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Maximize,
  Minimize,
  Pause,
  Play,
  Wrench,
} from 'lucide-react'
import MapView from '../components/MapView'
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
import { useTheme } from '../theme'
import { dataBasi, rotasiDetik } from '../kiosk'
import { Badge } from '../components/ui/Badge'
import { Button, IconButton } from '../components/ui/Button'
import { buttonCls } from '../components/ui/buttonStyles'
import { Skeleton } from '../components/ui/Skeleton'
import { StatusBadge, type DeviceStatusTone } from '../components/ui/StatusBadge'
import { cx } from '../ui'

const SLIDES = [
  { id: 'gedung', label: 'Status gedung' },
  { id: 'ringkasan', label: 'Ringkasan jaringan' },
  { id: 'bermasalah', label: 'Perangkat bermasalah' },
] as const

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
  state: 'open' | 'ack' | 'suppressed'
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

function WallClock({ now }: { now: number }) {
  const at = useLive((s) => s.at)
  const ok = useLive((s) => s.ok)
  const stale = useLive((s) => s.stale)
  const basi = !ok || stale || dataBasi(at, now, liveOverride.on ? POLL_MS : LIVE_POLL_MS)

  return (
    <div className="flex flex-wrap items-center gap-3 sm:gap-4">
      {basi && (
        <span role="alert">
          <Badge tone="error" variant="solid" className="px-3 py-1 text-body sm:text-title">
            <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
            <span>Data basi</span>
          </Badge>
        </span>
      )}
      <div className="flex flex-col items-start sm:items-end">
        <span className="text-3xl font-figure text-(--color-fg) tabular-nums sm:text-wall">
          {jam(now)}
        </span>
        <span className={cx('text-caption tabular-nums sm:text-body', basi ? 'text-(--color-error)' : 'text-(--color-muted)')}>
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

  // Default tampilan dinding gelap tanpa mengubah pilihan tersimpan; mode asal dipulihkan saat keluar
  useEffect(() => {
    const prev = useTheme.getState().mode
    useTheme.setState({ mode: 'dark', dark: true })
    document.documentElement.classList.add('dark')
    useEditor.getState().setEditing(false)
    return () => useTheme.getState().setMode(prev)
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
        const h = buildingHealth(c)
        const status: DeviceStatusTone = h === 'down' ? 'down' : h === 'warning' ? 'warning' : h === 'online' ? 'up' : 'unknown'
        const statusLabel = h === 'down' ? 'Mati' : h === 'warning' ? 'Sebagian mati' : h === 'online' ? 'Normal' : 'Tak diketahui'
        return { id: b.id, name: b.name, c, status, statusLabel }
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

  const healthyBuildings = buildingRows.filter((b) => b.status === 'up').length
  const hasCritical = openCount > 0 || totalCounts.down > 0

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
    <div className={cx('flex min-h-dvh flex-col gap-4 overflow-x-clip bg-(--color-bg) p-4 text-(--color-fg) sm:p-6 lg:h-dvh lg:overflow-hidden lg:p-7', idle && 'lg:cursor-none')}>
      {/* Header status kampus */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-(--color-border) pb-3 sm:gap-4 sm:pb-4">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className="truncate text-2xl font-title text-(--color-fg) sm:text-3xl">
            Layar dinding NetTwin
          </h1>
          {hasCritical ? (
            <Badge tone="error" variant="solid" className="px-2.5 py-1 text-caption sm:text-body">
              <AlertOctagon aria-hidden="true" className="size-4 shrink-0" />
              <span className="tabular-nums">
                {openCount > 0 ? `${openCount} alarm terbuka` : `${totalCounts.down} perangkat mati`}
              </span>
            </Badge>
          ) : totalCounts.monitored > 0 ? (
            <StatusBadge
              status="up"
              label={`Semua normal (${totalCounts.up}/${totalCounts.monitored})`}
              className="px-2.5 py-1 text-caption sm:text-body"
            />
          ) : (
            <StatusBadge status="unknown" label="Menunggu data" className="px-2.5 py-1 text-caption sm:text-body" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <WallClock now={now} />
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="md"
              pressed={paused}
              icon={paused ? <Play aria-hidden="true" className="size-4" /> : <Pause aria-hidden="true" className="size-4" />}
              onClick={() => setPaused((p) => !p)}
            >
              {paused ? 'Lanjut' : 'Jeda'}
            </Button>
            <IconButton
              label={full ? 'Keluar layar penuh' : 'Layar penuh'}
              variant="secondary"
              size="md"
              icon={full ? <Minimize aria-hidden="true" className="size-4" /> : <Maximize aria-hidden="true" className="size-4" />}
              onClick={toggleFull}
            />
            <a
              href="/"
              onClick={(e) => onLinkClick(e)}
              title="Keluar ke Ringkasan"
              className={buttonCls({ variant: 'ghost', size: 'md' })}
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              <span className="max-sm:sr-only">Keluar</span>
            </a>
          </div>
        </div>
      </header>

      {/* Dua zona tetap: Alarm aktif (kiri, selalu terlihat) + Zona rotasi (kanan) */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
        {/* Zona 1: Alarm aktif selalu terlihat */}
        <section
          aria-labelledby="kiosk-alarm-heading"
          className="flex min-h-0 flex-col gap-3 rounded-card border border-(--color-border) bg-(--color-surface) p-4 sm:p-5 lg:col-span-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-(--color-border) pb-3">
            <div className="flex min-w-0 items-center gap-2.5">
              {openCount > 0 && (
                <span aria-hidden="true" className="relative flex size-3 shrink-0">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-(--color-error) opacity-75 motion-reduce:animate-none" />
                  <span className="relative inline-flex size-3 rounded-full bg-(--color-error)" />
                </span>
              )}
              <h2 id="kiosk-alarm-heading" className="truncate text-lg font-title text-(--color-fg) sm:text-xl">
                Alarm aktif
              </h2>
            </div>
            <Badge tone={openCount > 0 ? 'error' : 'neutral'} variant={openCount > 0 ? 'solid' : 'soft'}>
              <span className="tabular-nums">{alarmRows.length}</span>
            </Badge>
          </div>

          {activeMaint.length > 0 && (
            <div className="flex items-start gap-2 rounded-ctl border border-(--color-border) bg-(--color-surface-2) px-3 py-2 text-caption text-(--color-muted) sm:text-body">
              <Wrench aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-(--color-fg)" />
              <span className="min-w-0">
                Pemeliharaan aktif: <strong className="font-title text-(--color-fg)">{activeMaint[0].title}</strong>
                {activeMaint.length > 1 ? ` (+${activeMaint.length - 1} lainnya)` : ''}
              </span>
            </div>
          )}

          {!data ? (
            <div className="flex flex-col gap-3" role="status" aria-label="Memuat alarm aktif">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : alarmRows.length > 0 ? (
            <ul
              tabIndex={0}
              aria-label="Daftar alarm aktif"
              className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto rounded-card focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
            >
              {alarmRows.slice(0, 8).map((a) => (
                <li
                  key={a.key}
                  className={cx(
                    'flex flex-col gap-1.5 rounded-card border border-(--color-border) border-l-4 bg-(--color-bg) p-3.5',
                    a.state === 'open'
                      ? 'border-l-(--color-error)'
                      : a.state === 'ack'
                        ? 'border-l-(--color-warning)'
                        : 'border-l-(--color-neutral)',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate text-base font-title text-(--color-fg) sm:text-lg">
                      {a.name}
                    </span>
                    {a.state === 'open' ? (
                      <StatusBadge status="down" label="Terbuka" compact />
                    ) : a.state === 'ack' ? (
                      <StatusBadge status="warning" label="Ditangani" compact />
                    ) : (
                      <StatusBadge status="maintenance" label="Diredam" compact />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-(--color-muted) sm:text-body">
                    <span className="tabular-nums">Durasi {fmtDur(now - a.since)}</span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      {a.kids > 0 && (
                        <Badge tone="error" size="sm">+{a.kids} terdampak</Badge>
                      )}
                      {a.escalations > 0 && (
                        <Badge tone="warning" size="sm">Eskalasi {a.escalations}×</Badge>
                      )}
                      {a.ackBy && <span>oleh {a.ackBy}</span>}
                    </span>
                  </div>
                  {a.note && (
                    <p className="truncate text-caption text-(--color-muted)">{a.note}</p>
                  )}
                </li>
              ))}
              {alarmRows.length > 8 && (
                <li className="text-center text-caption text-(--color-muted) tabular-nums sm:text-body">
                  +{alarmRows.length - 8} alarm lainnya
                </li>
              )}
            </ul>
          ) : (
            <div className="flex flex-1 flex-col items-start justify-center gap-2 rounded-card border border-(--color-border) bg-(--color-bg) p-5">
              <CheckCircle2 aria-hidden="true" className="size-7 text-(--color-success)" />
              <p className="text-lg font-title text-(--color-fg) sm:text-xl">
                Semua perangkat terpantau normal
              </p>
              <p className="text-body text-(--color-muted) sm:text-lg tabular-nums">
                {totalCounts.monitored > 0
                  ? `${totalCounts.up} dari ${totalCounts.monitored} perangkat beroperasi tanpa alarm terbuka.`
                  : 'Belum ada perangkat terpantau.'}
              </p>
            </div>
          )}
        </section>

        {/* Zona 2: Zona rotasi (Status gedung / Ringkasan jaringan / Perangkat bermasalah) */}
        <section
          aria-labelledby="kiosk-stage-heading"
          className="flex min-h-0 flex-col gap-3 rounded-card border border-(--color-border) bg-(--color-surface) p-4 sm:p-5 lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--color-border) pb-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <h2 id="kiosk-stage-heading" className="truncate text-lg font-title text-(--color-fg) sm:text-2xl">
                {SLIDES[pane].label}
              </h2>
              <Badge tone={paused ? 'warning' : 'neutral'} size="sm">
                {paused ? 'Dijeda' : `Tiap ${rot} dtk`}
              </Badge>
            </div>

            <div role="tablist" aria-label="Pilih tampilan zona rotasi" className="flex flex-wrap items-center gap-1.5">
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
                      'inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border px-3 text-caption font-title transition-colors duration-(--motion-dur-fast) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11',
                      active
                        ? 'border-(--color-accent) bg-(--color-surface-accent) text-(--color-accent)'
                        : 'border-(--color-border) bg-(--color-bg) text-(--color-muted) hover:text-(--color-fg)',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cx(
                        'size-2 rounded-full',
                        active ? 'bg-(--color-accent)' : 'bg-(--color-neutral)',
                      )}
                    />
                    <span>{s.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {!data ? (
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2" role="status" aria-label="Memuat tampilan layar dinding">
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : (
            <div className="relative min-h-[420px] flex-1 lg:min-h-0">
              {/* Slide 0: Status gedung */}
              <div id={`kiosk-panel-${SLIDES[0].id}`} role="tabpanel" aria-labelledby={`kiosk-tab-${SLIDES[0].id}`} tabIndex={pane === 0 ? 0 : -1} inert={pane !== 0} className={paneCls(0)}>
                {buildingRows.length ? (
                  <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {buildingRows.map((b) => (
                      <li
                        key={b.id}
                        className={cx(
                          'flex flex-col gap-2.5 rounded-card border border-(--color-border) bg-(--color-bg) p-4',
                          b.status === 'down' && 'border-l-4 border-l-(--color-error)',
                          b.status === 'warning' && 'border-l-4 border-l-(--color-warning)',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="min-w-0 truncate text-lg font-title text-(--color-fg) sm:text-xl">
                            {b.name}
                          </span>
                          <StatusBadge status={b.status} label={b.statusLabel} compact />
                        </div>
                        <div className="flex items-baseline gap-2 tabular-nums">
                          <span className="text-3xl font-figure text-(--color-fg) sm:text-wall">
                            {b.c.monitored ? `${b.c.up}/${b.c.monitored}` : '-'}
                          </span>
                          <span className="text-caption text-(--color-muted) sm:text-body">online</span>
                        </div>
                        <p className="text-caption text-(--color-muted) tabular-nums sm:text-body">
                          {b.c.down > 0 ? `${b.c.down} mati` : '0 mati'}
                          {b.c.none > 0 ? `, ${b.c.none} tanpa data` : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-lg text-(--color-muted) sm:text-xl">Belum ada gedung terpantau.</p>
                )}
              </div>

              {/* Slide 1: Ringkasan jaringan + Peta digital twin */}
              <div id={`kiosk-panel-${SLIDES[1].id}`} role="tabpanel" aria-labelledby={`kiosk-tab-${SLIDES[1].id}`} inert={pane !== 1} className={cx(paneCls(1), 'gap-3 overflow-hidden')}>
                <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="flex flex-col gap-1 rounded-card border border-(--color-border) bg-(--color-bg) p-3.5">
                    <span className="text-caption text-(--color-muted) sm:text-body">Perangkat online</span>
                    <span className="text-3xl font-figure text-(--color-fg) tabular-nums sm:text-wall">
                      {totalCounts.up}/{totalCounts.monitored}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 rounded-card border border-(--color-border) bg-(--color-bg) p-3.5">
                    <span className="text-caption text-(--color-muted) sm:text-body">Perangkat mati</span>
                    <span className={cx('text-3xl font-figure tabular-nums sm:text-wall', totalCounts.down > 0 ? 'text-(--color-error)' : 'text-(--color-fg)')}>
                      {totalCounts.down}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 rounded-card border border-(--color-border) bg-(--color-bg) p-3.5">
                    <span className="text-caption text-(--color-muted) sm:text-body">Gedung normal</span>
                    <span className="text-3xl font-figure text-(--color-fg) tabular-nums sm:text-wall">
                      {healthyBuildings}/{buildingRows.length}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 rounded-card border border-(--color-border) bg-(--color-bg) p-3.5">
                    <span className="text-caption text-(--color-muted) sm:text-body">Alarm terbuka</span>
                    <span className={cx('text-3xl font-figure tabular-nums sm:text-wall', openCount > 0 ? 'text-(--color-error)' : 'text-(--color-fg)')}>
                      {openCount}
                    </span>
                  </div>
                </div>
                <div className="min-h-[240px] flex-1 overflow-hidden rounded-card border border-(--color-border) bg-(--color-bg)">
                  <MapView {...data} preview />
                </div>
              </div>

              {/* Slide 2: Perangkat bermasalah & Kejadian terbaru */}
              <div id={`kiosk-panel-${SLIDES[2].id}`} role="tabpanel" aria-labelledby={`kiosk-tab-${SLIDES[2].id}`} tabIndex={pane === 2 ? 0 : -1} inert={pane !== 2} className={paneCls(2)}>
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <div className="flex flex-col gap-3 rounded-card border border-(--color-border) bg-(--color-bg) p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-title text-(--color-fg) sm:text-lg">
                        Perangkat mati sekarang
                      </h3>
                      <Badge tone={downDevices.length > 0 ? 'error' : 'success'}>
                        <span className="tabular-nums">{downDevices.length}</span>
                      </Badge>
                    </div>
                    {downDevices.length ? (
                      <ul className="flex flex-col divide-y divide-(--color-border)">
                        {downDevices.slice(0, 10).map((d) => (
                          <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                            <div className="flex min-w-0 flex-col">
                              <span className="truncate text-base font-title text-(--color-error) sm:text-lg">
                                {d.name}
                              </span>
                              <span className="truncate text-caption text-(--color-muted) sm:text-body">
                                {buildingMap.get(d.building) ?? d.building}
                                {maintSet.has(d.id) ? ' (dalam pemeliharaan)' : ''}
                              </span>
                            </div>
                            <span className="shrink-0 text-body text-(--color-muted) tabular-nums sm:text-lg">
                              {live[d.id] ? fmtDur(now - live[d.id].since) : '-'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-body text-(--color-success) sm:text-lg">
                        Tidak ada perangkat mati saat ini.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-3 rounded-card border border-(--color-border) bg-(--color-bg) p-4">
                    <h3 className="text-base font-title text-(--color-fg) sm:text-lg">
                      Kejadian terbaru
                    </h3>
                    {recentEvents.length ? (
                      <ul className="flex flex-col divide-y divide-(--color-border)">
                        {recentEvents.map((e) => (
                          <li key={`${e.t}-${e.id}`} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                            <span className="flex min-w-0 items-center gap-2.5">
                              <StatusBadge status={e.status === 'up' ? 'up' : 'down'} compact />
                              <span className="truncate text-base text-(--color-fg) sm:text-lg">{e.name}</span>
                            </span>
                            <span className="shrink-0 font-mono text-caption text-(--color-muted) tabular-nums sm:text-body">
                              {jam(e.t)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-body text-(--color-muted) sm:text-lg">Belum ada kejadian terbaru.</p>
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

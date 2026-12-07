// Layar dinding NOC (/dinding): dua zona tetap (zona alarm aktif selalu terlihat + zona rotasi) untuk TV 1920x1080 & proyektor.
// Chrome memakai Astryx. Tema ikut pengaturan sistem atau pilihan tersimpan di App; layar ini tidak punya tombol tema.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Heading } from '@astryxdesign/core/Heading'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
// Layar dinding dibaca dari jauh: ikon Solar gaya Bold, bukan Linear seperti bagian app lain.
import { ArrowLeftIcon as ArrowLeft } from '@solar-icons/react/bold/arrow-left'
import { FullScreenIcon as Maximize } from '@solar-icons/react/bold/full-screen'
import { QuitFullScreenIcon as Minimize } from '@solar-icons/react/bold/quit-full-screen'
import { PauseIcon as Pause } from '@solar-icons/react/bold/pause'
import { PlayIcon as Play } from '@solar-icons/react/bold/play'
import { WrenchIcon as Wrench } from '@solar-icons/react/bold/wrench'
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
import {
  alarmCardMeta,
  buildingCardMeta,
  dataBasi,
  rotasiDetik,
  semuaSehat,
  type AlarmCardState,
  type KioskTone,
} from '../kiosk'
import { cx } from '../ui'
import { dateTime } from '../format'

// Hairline dimuat malas: figur hanya tampil saat semua sehat, jadi tidak ikut bundel awal
const Hub = lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Hub })))

const SLIDES = [
  { id: 'gedung', label: 'Status gedung' },
  { id: 'ringkasan', label: 'Ringkasan jaringan' },
  { id: 'bermasalah', label: 'Perangkat bermasalah' },
] as const

// Jumlah alarm yang tampil di zona alarm; sisanya diringkas "+N alarm lainnya" di kaki zona (satu sumber untuk slice dan hitungan)
export const SHOWN = 5

const jam = (t: number) =>
  dateTime(t, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })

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

// Satu penanda status: titik StatusDot (warna) + teks (makna). Warna saja tidak dipakai membawa arti.
function Status({ tone, label, isPulsing = false }: { tone: KioskTone; label: string; isPulsing?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
      <StatusDot variant={tone} label={label} isPulsing={isPulsing} />
      <Text size="lg" weight="medium">{label}</Text>
    </span>
  )
}

function WallClock({ now, basi }: { now: number; basi: boolean }) {
  const at = useLive((s) => s.at)

  return (
    <div className="flex flex-wrap items-center gap-3 sm:gap-5">
      {basi && (
        <span role="alert">
          <Status tone="error" label="Data basi" />
        </span>
      )}
      <div className="flex flex-col items-start sm:items-end">
        <Text size="4xl" weight="semibold" hasTabularNumbers>{jam(now)}</Text>
        <Text size="lg" color="secondary" hasTabularNumbers>
          {at ? `Diperbarui ${jam(at)} (${fmtDur(now - at)} lalu)` : 'Belum ada sampel status'}
        </Text>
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
  const liveAt = useLive((s) => s.at)
  const liveOk = useLive((s) => s.ok)
  const liveStale = useLive((s) => s.stale)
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
    () => [...events].sort((a, b) => b.t - a.t).slice(0, 6),
    [events],
  )

  const basi = !liveOk || liveStale || dataBasi(liveAt, now, liveOverride.on ? POLL_MS : LIVE_POLL_MS)
  const healthyBuildings = buildingRows.filter((b) => b.tone === 'success').length
  const hasCritical = openCount > 0 || totalCounts.down > 0
  const hasMonitored = totalCounts.monitored > 0
  // Figur Hub hanya saat semua sehat; begitu ada masalah, layar menampilkan masalahnya
  const sehat = semuaSehat({ monitored: totalCounts.monitored, down: totalCounts.down, openAlarms: openCount, basi })

  // Kartu ringkasan netral; status dibawa titik StatusDot di header, bukan warna kartu
  const kpiCards = [
    {
      id: 'online',
      label: 'Perangkat online',
      value: `${totalCounts.up}/${totalCounts.monitored}`,
    },
    {
      id: 'down',
      label: 'Perangkat mati',
      value: String(totalCounts.down),
    },
    {
      id: 'buildings',
      label: 'Gedung normal',
      value: `${healthyBuildings}/${buildingRows.length}`,
    },
    {
      id: 'alarms',
      label: 'Alarm terbuka',
      value: String(openCount),
    },
  ] as const

  const paneCls = (i: number) =>
    cx(
      'absolute inset-0 flex flex-col overflow-y-auto transition-opacity duration-(--motion-dur-base) ease-(--motion-ease-out) motion-reduce:transition-none',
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
      <header className="flex flex-wrap items-center justify-between gap-4 rule-b pb-4">
        <div className="flex min-w-0 flex-wrap items-center gap-3 sm:gap-4">
          <Heading level={1}>Layar dinding NetTwin</Heading>
          {hasCritical ? (
            <Status
              tone="error"
              label={openCount > 0 ? `${openCount} alarm terbuka` : `${totalCounts.down} perangkat mati`}
              isPulsing
            />
          ) : hasMonitored ? (
            <Status tone="success" label={`Semua normal (${totalCounts.up}/${totalCounts.monitored})`} />
          ) : (
            <Status tone="neutral" label="Menunggu data" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-5">
          <WallClock now={now} basi={basi} />
          <div className="flex items-center gap-3">
            <Button
              label={paused ? 'Lanjut' : 'Jeda'}
              variant="secondary"
              size="lg"
              icon={paused ? <Play aria-hidden="true" className="size-5" /> : <Pause aria-hidden="true" className="size-5" />}
              onClick={() => setPaused((p) => !p)}
            />
            <IconButton
              label={full ? 'Keluar layar penuh' : 'Layar penuh'}
              variant="secondary"
              size="lg"
              icon={full ? <Minimize aria-hidden="true" className="size-6" /> : <Maximize aria-hidden="true" className="size-6" />}
              onClick={toggleFull}
            />
            <Button
              label="Keluar"
              variant="ghost"
              size="lg"
              icon={<ArrowLeft aria-hidden="true" className="size-5" />}
              href="/"
              onClick={(e) => onLinkClick(e)}
            />
          </div>
        </div>
      </header>

      {/* Dua zona tetap: Alarm aktif (kiri, selalu terlihat) + Zona rotasi (kanan) */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-12 xl:gap-6">
        {/* Zona 1: Alarm aktif selalu terlihat */}
        <section
          aria-labelledby="kiosk-alarm-heading"
          className="flex min-h-0 flex-col gap-4 rounded-frame bg-(--color-surface) p-4 sm:p-5 xl:p-6 lg:col-span-4"
        >
          <div className="flex items-center justify-between gap-3 rule-b pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <Heading level={2} id="kiosk-alarm-heading">Alarm aktif</Heading>
            </div>
            <Text size="xl" weight="semibold" hasTabularNumbers>{alarmRows.length}</Text>
          </div>

          {activeMaint.length > 0 && (
            <div className="flex items-start gap-3 rounded-card bg-(--color-surface-2) px-4 py-3">
              <Wrench aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <Text size="lg" color="secondary">
                Pemeliharaan aktif:{' '}
                <Text as="span" size="lg" weight="semibold" color="primary">{activeMaint[0].title}</Text>
                {activeMaint.length > 1 ? ` (+${activeMaint.length - 1} lainnya)` : ''}
              </Text>
            </div>
          )}

          {sehat && (
            <Suspense fallback={null}>
              <Hub play label="Ilustrasi: semua perangkat terpantau sehat" className="mx-auto w-32 shrink-0 xl:w-44" />
            </Suspense>
          )}

          {!data ? (
            <div className="flex flex-col gap-3" role="status" aria-label="Memuat alarm aktif">
              <div className="h-24"><Skeleton height="100%" /></div>
              <div className="h-24"><Skeleton height="100%" /></div>
              <div className="h-24"><Skeleton height="100%" /></div>
            </div>
          ) : alarmRows.length > 0 ? (
            <>
              {/* Baris bergaris rambut, bukan kartu: SHOWN baris muat tanpa terpotong mulai 1280x800.
                  Tanpa flex-1: kaki "+N" duduk tepat di bawah baris; daftar tetap menyusut dan bergulir bila ruang kurang. */}
              <ul
                tabIndex={0}
                aria-label="Daftar alarm aktif"
                className="flex min-h-0 flex-col divide-rule overflow-y-auto focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
              >
                {alarmRows.slice(0, SHOWN).map((a) => {
                  const meta = alarmCardMeta(a.state)
                  return (
                    <li key={a.key} className="flex flex-col gap-1 py-3 first:pt-0">
                      <div className="flex items-start justify-between gap-3">
                        <span className="min-w-0" title={a.name} data-trunc-ok>
                          <Text size="xl" weight="semibold" maxLines={1}>{a.name}</Text>
                        </span>
                        <Status tone={meta.tone} label={meta.label} />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <Text size="lg" color="secondary" hasTabularNumbers>Durasi {fmtDur(now - a.since)}</Text>
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          {a.kids > 0 && (
                            <Text size="lg" weight="medium" hasTabularNumbers>+{a.kids} terdampak</Text>
                          )}
                          {a.escalations > 0 && (
                            <Text size="lg" weight="medium" hasTabularNumbers>Eskalasi {a.escalations}×</Text>
                          )}
                          {a.ackBy && <Text size="lg" color="secondary">oleh {a.ackBy}</Text>}
                        </span>
                      </div>
                      {a.note && (
                        <span className="min-w-0" title={a.note} data-trunc-ok>
                          <Text size="lg" color="secondary" maxLines={1}>{a.note}</Text>
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
              {alarmRows.length > SHOWN && (
                <p className="shrink-0 rule-t pt-3">
                  <Text size="lg" color="secondary" hasTabularNumbers>+{alarmRows.length - SHOWN} alarm lainnya</Text>
                </p>
              )}
            </>
          ) : (
            <Card padding={6} variant="muted">
              <div className="flex flex-col items-start gap-3">
                <StatusDot variant={hasMonitored ? 'success' : 'neutral'} label={hasMonitored ? 'Normal' : 'Belum ada data'} />
                {hasMonitored && (
                  <Text size="4xl" weight="semibold" hasTabularNumbers>
                    {totalCounts.up}/{totalCounts.monitored}
                  </Text>
                )}
                <Text size="xl" weight="medium">Semua perangkat terpantau normal</Text>
                <Text size="lg" color="secondary" hasTabularNumbers>
                  {hasMonitored
                    ? `${totalCounts.up} dari ${totalCounts.monitored} perangkat beroperasi tanpa alarm terbuka.`
                    : 'Belum ada perangkat terpantau.'}
                </Text>
              </div>
            </Card>
          )}
        </section>

        {/* Zona 2: Zona rotasi (Status gedung / Ringkasan jaringan / Perangkat bermasalah) */}
        <section
          aria-labelledby="kiosk-stage-heading"
          className="flex min-h-0 flex-col gap-4 rounded-frame bg-(--color-surface) p-4 sm:p-5 xl:p-6 lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 rule-b pb-4">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <Heading level={2} id="kiosk-stage-heading">{SLIDES[pane].label}</Heading>
              <Text size="lg" color="secondary" hasTabularNumbers>
                {paused ? 'Dijeda' : `Tiap ${rot} dtk`}
              </Text>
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
                      'inline-flex min-h-11 cursor-pointer items-center gap-3 rounded-ctl border-2 px-4 text-lg font-medium transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 xl:px-5',
                      active
                        ? 'border-(--color-accent) bg-(--color-surface-accent) text-(--color-accent)'
                        : 'border-(--color-border) bg-(--color-bg) text-(--color-muted) hover:border-(--color-border-strong) hover:text-(--color-fg)',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cx('size-3 rounded-full', active ? 'bg-(--color-accent)' : 'bg-(--color-neutral)')}
                    />
                    <span>{s.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {!data && dataError ? (
            <div className="flex flex-1 flex-col items-start justify-center gap-4">
              <Text size="xl" weight="semibold">Gagal memuat layar dinding</Text>
              <Text size="lg" color="secondary">{dataError}</Text>
              <Button label="Coba lagi" variant="primary" size="lg" onClick={() => void loadData()} />
            </div>
          ) : !data ? (
            <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2" role="status" aria-label="Memuat tampilan layar dinding">
              <div className="h-36"><Skeleton height="100%" /></div>
              <div className="h-36"><Skeleton height="100%" /></div>
              <div className="h-36"><Skeleton height="100%" /></div>
              <div className="h-36"><Skeleton height="100%" /></div>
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
                className={cx(paneCls(0), 'scroll-fade-y')}
              >
                {buildingRows.length ? (
                  <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {buildingRows.map((b) => (
                      <li key={b.id}>
                        <Card padding={5} variant="muted">
                          {/* Nama selebar ubin (maks 2 baris); status pindah ke kaki ubin di samping jumlah mati */}
                          <div className="flex flex-col gap-3">
                            <span className="min-w-0" title={b.name} data-trunc-ok>
                              <Text size="xl" weight="semibold" maxLines={2}>{b.name}</Text>
                            </span>
                            <div className="flex items-baseline gap-3">
                              <Text size="4xl" weight="semibold" hasTabularNumbers>
                                {b.c.monitored ? `${b.c.up}/${b.c.monitored}` : '-'}
                              </Text>
                              <Text size="lg" color="secondary">online</Text>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                              <Text size="lg" color="secondary" hasTabularNumbers>
                                {b.c.down > 0 ? `${b.c.down} mati` : '0 mati'}
                                {b.c.none > 0 ? `, ${b.c.none} tanpa data` : ''}
                              </Text>
                              <Status tone={b.tone} label={b.statusLabel} />
                            </div>
                          </div>
                        </Card>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Text size="xl" color="secondary">Belum ada gedung terpantau.</Text>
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
                    <Card key={k.id} padding={5} variant="muted">
                      <div className="flex min-w-0 flex-col gap-2">
                        <Text size="lg" color="secondary">{k.label}</Text>
                        <Text size="4xl" weight="semibold" hasTabularNumbers>{k.value}</Text>
                      </div>
                    </Card>
                  ))}
                </div>
                <div className="min-h-[240px] flex-1 overflow-hidden rounded-card bg-(--color-bg)">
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
                className={cx(paneCls(2), 'scroll-fade-y')}
              >
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <div className="flex flex-col gap-4 p-5">
                    <div className="flex items-center justify-between gap-3">
                      <Heading level={3}>Perangkat mati sekarang</Heading>
                      <Text size="xl" weight="semibold" hasTabularNumbers>{downDevices.length}</Text>
                    </div>
                    {downDevices.length ? (
                      <ul className="flex flex-col gap-3">
                        {downDevices.slice(0, 6).map((d) => (
                          <li
                            key={d.id}
                            className="flex items-center justify-between gap-3 rounded-ctl border-2 border-(--color-border) px-4 py-3"
                          >
                            <div className="flex min-w-0 flex-col">
                              <span className="min-w-0" title={d.name} data-trunc-ok>
                                <Text size="lg" weight="semibold" maxLines={1}>{d.name}</Text>
                              </span>
                              <Text size="lg" color="secondary">
                                {buildingMap.get(d.building) ?? d.building}
                                {maintSet.has(d.id) ? ' (dalam pemeliharaan)' : ''}
                              </Text>
                            </div>
                            <span className="shrink-0">
                              <Text size="lg" weight="semibold" hasTabularNumbers>
                                {live[d.id] ? fmtDur(now - live[d.id].since) : '-'}
                              </Text>
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="flex items-center gap-3 rounded-ctl border-2 border-(--color-border) p-4">
                        <StatusDot variant="success" label="Normal" />
                        <Text size="lg" weight="medium">Tidak ada perangkat mati saat ini.</Text>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-4 p-5">
                    <Heading level={3}>Kejadian terbaru</Heading>
                    {recentEvents.length ? (
                      <ul className="flex flex-col divide-rule">
                        {recentEvents.map((e) => {
                          const up = e.status === 'up'
                          return (
                            <li key={`${e.t}-${e.id}`} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                              <span className="flex min-w-0 items-center gap-3">
                                <Status tone={up ? 'success' : 'error'} label={up ? 'Normal' : 'Mati'} />
                                <span className="min-w-0" title={e.name} data-trunc-ok>
                                  <Text size="lg" maxLines={1}>{e.name}</Text>
                                </span>
                              </span>
                              <span className="shrink-0">
                                <Text size="lg" color="secondary" hasTabularNumbers>{jam(e.t)}</Text>
                              </span>
                            </li>
                          )
                        })}
                      </ul>
                    ) : (
                      <Text size="lg" color="secondary">Belum ada kejadian terbaru.</Text>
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

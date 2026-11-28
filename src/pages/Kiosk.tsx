// Layar dinding NOC (/dinding): tanpa Shell, tema gelap paksa, isi bergilir tiap ?rotasi=N detik. Hanya baca, tanpa aksi tulis.
// Tetap di balik login biasa (server/auth.ts); tidak ada token di URL.
import { useEffect, useMemo, useState } from 'react'
import { Maximize, Minimize } from 'lucide-react'
import MapView from '../components/MapView'
import { useDataStore } from '../dataStore'
import { useEditor } from '../editorStore'
import { LIVE_POLL_MS, buildingHealth, countStatus, effStatus, fmtAgo, liveOverride, useLive, useLiveDevices } from '../live'
import { POLL_MS } from '../metrics/client'
import { useRoute } from '../router'
import { useTheme } from '../theme'
import { dataBasi, rotasiDetik } from '../kiosk'
import { TONE_BG, TONE_TEXT, type Tone } from '../formwork/styles'
import { cx } from '../ui'

const PANES = ['Kesehatan gedung', 'Peta digital twin', 'Kejadian terbaru'] as const
const jam = (t: number) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

// Jam, "terakhir diperbarui", dan indikator basi: satu-satunya bagian yang berdetak tiap detik
function Clock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [])
  const at = useLive((s) => s.at), ok = useLive((s) => s.ok), stale = useLive((s) => s.stale)
  const basi = !ok || stale || dataBasi(at, now, liveOverride.on ? POLL_MS : LIVE_POLL_MS)
  return (
    <div className="flex items-center gap-6">
      {basi && <span role="alert" className="rounded-lg bg-(--color-error-fill) px-5 py-2 text-3xl font-bold text-(--color-on-fill)">DATA BASI</span>}
      <div className="flex flex-col items-end">
        <span className="text-5xl font-bold tabular-nums">{jam(now)}</span>
        <span className={cx('text-xl tabular-nums', basi ? 'text-(--color-error)' : 'text-(--color-muted)')}>{at ? `Terakhir diperbarui ${jam(at)} (${fmtAgo(at)} lalu)` : 'Belum ada data'}</span>
      </div>
    </div>
  )
}

function Buildings() {
  const data = useDataStore((s) => s.data)
  const live = useLiveDevices()
  const rows = useMemo(() => {
    if (!data) return []
    const devs = data.devices.features.map((f) => f.properties)
    return data.buildings.map((b) => {
      const ds = devs.filter((d) => d.building === b.id)
      const c = countStatus(ds, live)
      const h = buildingHealth(c)
      const tone: Tone = h === 'down' ? 'error' : h === 'warning' ? 'warning' : h === 'online' ? 'success' : 'neutral'
      const label = h === 'down' ? 'Mati' : h === 'warning' ? 'Sebagian down' : h === 'online' ? 'Normal' : 'Tidak dipantau'
      return { id: b.id, name: b.name, c, tone, label }
    }).filter((r) => r.c.total).sort((a, b) => b.c.down - a.c.down || a.name.localeCompare(b.name))
  }, [data, live])
  if (!rows.length) return <p className="text-3xl text-(--color-muted)">Belum ada perangkat.</p>
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(22rem,1fr))] gap-5">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-col gap-3 rounded-2xl border border-(--color-border) bg-(--color-surface) p-6">
          <span className="flex items-center gap-3 text-3xl font-bold"><span aria-hidden className={cx('size-5 shrink-0 rounded-full', TONE_BG[r.tone])} /><span className="truncate">{r.name}</span></span>
          <span className={cx('text-2xl', TONE_TEXT[r.tone])}>{r.label}</span>
          <span className="text-xl text-(--color-muted) tabular-nums">{r.c.monitored ? `${r.c.up}/${r.c.monitored} online, ${r.c.down} down${r.c.none ? `, ${r.c.none} tanpa data` : ''}` : `${r.c.none} tanpa data`}</span>
        </li>
      ))}
    </ul>
  )
}

// Titik sambung tiket 01: bila /api/alarms sudah ada, ganti daftar "down sekarang" dengan alarm aktif.
function Events() {
  const data = useDataStore((s) => s.data)
  const live = useLiveDevices()
  const events = useLive((s) => s.events)
  const down = useMemo(() => (data?.devices.features.map((f) => f.properties) ?? []).filter((d) => effStatus(d, live) === 'down').sort((a, b) => (live[a.id]?.since ?? 0) - (live[b.id]?.since ?? 0)), [data, live])
  const recent = useMemo(() => [...events].sort((a, b) => b.t - a.t).slice(0, 12), [events])
  return (
    <div className="grid h-full grid-cols-2 gap-8 max-lg:grid-cols-1">
      <section className="flex min-h-0 flex-col gap-4">
        <h2 className="text-3xl font-bold">Down sekarang ({down.length})</h2>
        {down.length ? (
          <ul className="flex flex-col gap-2 overflow-hidden">
            {down.slice(0, 12).map((d) => <li key={d.id} className="flex items-baseline justify-between gap-4 text-2xl"><span className="truncate text-(--color-error)">{d.name}</span><span className="shrink-0 text-xl text-(--color-muted) tabular-nums">{live[d.id] ? `${fmtAgo(live[d.id].since)}` : ''}</span></li>)}
          </ul>
        ) : <p className="text-2xl text-(--color-success)">Semua perangkat terpantau online.</p>}
      </section>
      <section className="flex min-h-0 flex-col gap-4">
        <h2 className="text-3xl font-bold">Kejadian terbaru</h2>
        {recent.length ? (
          <ul className="flex flex-col gap-2 overflow-hidden">
            {recent.map((e) => <li key={`${e.t}-${e.id}`} className="flex items-baseline justify-between gap-4 text-2xl"><span className="truncate"><span className={e.status === 'up' ? 'text-(--color-success)' : 'text-(--color-error)'}>{e.status === 'up' ? 'Online' : 'Down'}</span> {e.name}</span><span className="shrink-0 text-xl text-(--color-muted) tabular-nums">{jam(e.t)}</span></li>)}
          </ul>
        ) : <p className="text-2xl text-(--color-muted)">Belum ada kejadian.</p>}
      </section>
    </div>
  )
}

export default function Kiosk() {
  const search = useRoute((s) => s.search)
  const rot = rotasiDetik(search)
  const data = useDataStore((s) => s.data)
  const [pane, setPane] = useState(0)
  const [idle, setIdle] = useState(false)
  const [full, setFull] = useState(() => !!document.fullscreenElement)

  // Tema gelap paksa tanpa menyentuh pilihan tersimpan; mode asal dipulihkan saat keluar
  useEffect(() => {
    const prev = useTheme.getState().mode
    useTheme.setState({ mode: 'dark', dark: true })
    document.documentElement.classList.add('dark')
    useEditor.getState().setEditing(false)
    return () => useTheme.getState().setMode(prev)
  }, [])
  useEffect(() => { const id = setInterval(() => setPane((p) => (p + 1) % PANES.length), rot * 1000); return () => clearInterval(id) }, [rot])
  // Kursor disembunyikan setelah 3 detik diam
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const wake = () => { setIdle(false); clearTimeout(t); t = setTimeout(() => setIdle(true), 3000) }
    wake()
    addEventListener('pointermove', wake)
    return () => { clearTimeout(t); removeEventListener('pointermove', wake) }
  }, [])
  useEffect(() => { const on = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', on); return () => document.removeEventListener('fullscreenchange', on) }, [])
  // Peta di-resize saat panelnya tampil lagi (MapLibre tidak tahu kontainernya pernah tak terlihat)
  useEffect(() => { if (pane === 1) dispatchEvent(new Event('resize')) }, [pane])

  const toggleFull = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => { /* ditolak browser */ }) }
  // Semua panel tetap terpasang dan hanya disembunyikan: peta (WebGL) tidak dibuat ulang tiap putaran
  // opacity, bukan visibility: kontrol MapLibre memasang visibility sendiri dan akan tetap tampak
  const paneCls = (i: number) => cx('absolute inset-0 overflow-hidden', pane !== i && 'pointer-events-none opacity-0')
  return (
    <div className={cx('flex h-dvh flex-col gap-6 bg-(--color-bg) p-8 text-(--color-fg)', idle && 'cursor-none')}>
      <header className="flex items-center justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="truncate text-4xl font-bold">{PANES[pane]}</h1>
          <ol aria-label="Urutan tampilan" className="flex gap-2">{PANES.map((p, i) => <li key={p} aria-current={i === pane ? 'step' : undefined} className={cx('h-1.5 w-10 rounded-full', i === pane ? 'bg-(--color-accent)' : 'bg-(--color-border)')}><span className="sr-only">{p}</span></li>)}</ol>
        </div>
        <div className="flex items-center gap-6">
          <Clock />
          <button type="button" onClick={toggleFull} aria-label={full ? 'Keluar layar penuh' : 'Layar penuh'} title={full ? 'Keluar layar penuh' : 'Layar penuh'} className={cx('flex size-14 cursor-pointer items-center justify-center rounded-xl border border-(--color-border) text-(--color-muted) hover:text-(--color-fg)', idle && 'invisible')}>
            {full ? <Minimize aria-hidden className="size-7" /> : <Maximize aria-hidden className="size-7" />}
          </button>
        </div>
      </header>
      <main className="relative min-h-0 flex-1">
        {!data ? <p className="text-3xl text-(--color-muted)">Memuat data…</p> : <>
          <section inert={pane !== 0} className={cx(paneCls(0), 'overflow-auto')}><Buildings /></section>
          <section inert={pane !== 1} className={cx(paneCls(1), 'rounded-2xl border border-(--color-border)')}><MapView {...data} preview /></section>
          <section inert={pane !== 2} className={paneCls(2)}><Events /></section>
        </>}
      </main>
    </div>
  )
}

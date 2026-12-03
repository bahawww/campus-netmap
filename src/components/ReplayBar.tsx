import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from '../icons'
import { authed, useReplay, type LiveState } from '../live'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Button, IconButton } from './ui/Button'
import { cx, floating } from '../ui'
import { dateTime } from '../format'

// Putar ulang status peta dari /api/status/at (status_events di server). Status historis ditaruh di useReplay (src/live.ts)
// sehingga warna peta mengikuti waktu yang dipilih; status live tidak menimpa selama mode ini aktif.
type Range = { oldest: number | null; now: number; marks: { t: number; status: 'up' | 'down' }[] }
type Speed = '1' | '10' | '60'
const DEBOUNCE_MS = 250, STEP_MS = 1000
const fmt = (t: number) => dateTime(t, { dateStyle: 'medium', timeStyle: 'medium' })

export default function ReplayBar() {
  const [range, setRange] = useState<Range | null>(null)
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<Speed>('1')
  const [error, setError] = useState('')
  const seq = useRef(0)

  useEffect(() => {
    let live = true
    ;(async () => {
      const r = authed(await fetch('/api/status/range'))
      if (!r.ok) throw new Error(String(r.status))
      const j = (await r.json()) as Range
      if (!live) return
      setRange(j); setT(j.now)
    })().catch((e) => { if (live) setError(`Gagal memuat riwayat: ${e}`) })
    return () => { live = false }
  }, [])

  // Debounce: geseran slider hanya memicu satu request setelah berhenti sebentar; respons lama tidak menimpa yang baru
  useEffect(() => {
    if (!range?.oldest) return
    const mine = ++seq.current
    const id = setTimeout(async () => {
      try {
        const r = authed(await fetch(`/api/status/at?t=${t}`))
        const j = (await r.json()) as { t: number; devices: Record<string, 'up' | 'down' | 'unknown'>; error?: string }
        if (mine !== seq.current) return
        if (!r.ok) { setError(j.error ?? String(r.status)); return }
        const devices: Record<string, LiveState> = {}
        for (const [id, s] of Object.entries(j.devices)) if (s !== 'unknown') devices[id] = { status: s, since: j.t, last: j.t }
        setError('')
        useReplay.setState({ t: j.t, devices })
      } catch (e) { if (mine === seq.current) setError(String(e)) }
    }, DEBOUNCE_MS)
    return () => clearTimeout(id)
  }, [t, range])

  // Berhenti sendiri di ujung slider (active jadi false, interval dibersihkan)
  const active = playing && !!range && t < range.now
  useEffect(() => {
    if (!active || !range) return
    const id = setInterval(() => setT((x) => Math.min(range.now, x + Number(speed) * STEP_MS)), STEP_MS)
    return () => clearInterval(id)
  }, [active, speed, range])

  const exit = () => useReplay.setState({ on: false, t: null, devices: {} })
  const min = range?.oldest ?? 0, max = range?.now ?? 0, span = Math.max(1, max - min)
  const shown = useReplay((s) => s.t)

  return (
    <div role="region" aria-label="Putar ulang status" className={cx(floating, 'pointer-events-auto flex w-[min(720px,100%)] flex-col gap-1.5 px-3 py-2 text-caption text-(--color-fg)')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="font-title text-(--color-accent)">Putar ulang</span>
        <span aria-live="polite" className="tabular-nums">{shown !== null ? <>Menampilkan <strong className="font-title">{fmt(shown)}</strong></> : range && !range.oldest ? 'Belum ada riwayat status.' : 'Memuat riwayat…'}</span>
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          <IconButton
            variant="secondary"
            size="sm"
            disabled={!range?.oldest}
            label={active ? 'Jeda' : 'Putar'}
            icon={active ? <Pause aria-hidden="true" className="size-4 shrink-0" /> : <Play aria-hidden="true" className="size-4" />}
            onClick={() => { if (t >= max) { setT(min); setPlaying(true) } else setPlaying(!active) }}
          />
          <SegmentedControl label="Kecepatan" size="sm" value={speed} onChange={(v) => setSpeed(v as Speed)}>
            <SegmentedControlItem value="1" label="1x" />
            <SegmentedControlItem value="10" label="10x" />
            <SegmentedControlItem value="60" label="60x" />
          </SegmentedControl>
          <Button variant="secondary" size="sm" onClick={exit}>Kembali ke live</Button>
        </span>
      </div>
      {range?.oldest ? (
        <div className="relative pb-2">
          <input type="range" aria-label="Waktu" aria-valuetext={fmt(t)} className="w-full cursor-pointer accent-(--color-accent)" min={min} max={max} step={1000} value={t} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)) }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1.5">
            {range.marks.map((m, i) => <span key={i} className={cx('absolute h-full w-px', m.status === 'down' ? 'bg-(--color-error-fill)' : 'bg-(--color-success-fill)')} style={{ left: `${((m.t - min) / span) * 100}%` }} />)}
          </div>
          <div className="flex justify-between text-micro text-(--color-muted) tabular-nums"><span>{fmt(min)}</span><span>{fmt(max)}</span></div>
        </div>
      ) : null}
      {error && <span role="alert" className="text-(--color-error)">{error}</span>}
    </div>
  )
}

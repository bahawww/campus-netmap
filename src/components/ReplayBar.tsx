import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from '../icons'
import { authed, useReplay, type LiveState } from '../live'
import { dateTime } from '../format'
import { TWIN_FOCUS, refocus } from './refocus'
import { cn } from '../ui/cn'
import { SegmentedControl, SegmentedControlItem, Button, IconButton } from '../ui'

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
  const rangeAbort = useRef<AbortController | null>(null)
  const atAbort = useRef<AbortController | null>(null)

  useEffect(() => {
    // Kosongkan frame lama saat masuk mode putar ulang agar tidak berkedip
    useReplay.setState({ t: null, devices: {} })
    const ac = new AbortController()
    rangeAbort.current = ac
    ;(async () => {
      const r = authed(await fetch('/api/status/range', { signal: ac.signal }))
      if (!r.ok) throw new Error(String(r.status))
      const j = (await r.json()) as Range
      if (ac.signal.aborted || !useReplay.getState().on) return
      setRange(j); setT(j.now)
    })().catch((e) => {
      if (ac.signal.aborted || !useReplay.getState().on || (e instanceof Error && e.name === 'AbortError')) return
      setError(`Gagal memuat riwayat: ${e}`)
    })
    return () => {
      seq.current++
      ac.abort()
      atAbort.current?.abort()
      useReplay.setState({ t: null, devices: {} })
    }
  }, [])

  // Debounce: geseran slider hanya memicu satu request setelah berhenti sebentar; respons lama dibatalkan dan diabaikan
  useEffect(() => {
    if (!range?.oldest) return
    const mine = ++seq.current
    atAbort.current?.abort()
    let ac: AbortController | null = null
    const id = setTimeout(async () => {
      if (mine !== seq.current || !useReplay.getState().on) return
      ac = new AbortController()
      atAbort.current = ac
      try {
        const r = authed(await fetch(`/api/status/at?t=${t}`, { signal: ac.signal }))
        const j = (await r.json()) as { t: number; devices: Record<string, 'up' | 'down' | 'unknown'>; error?: string }
        if (ac.signal.aborted || mine !== seq.current || !useReplay.getState().on) return
        if (!r.ok) { setError(j.error ?? String(r.status)); return }
        const devices: Record<string, LiveState> = {}
        for (const [id, s] of Object.entries(j.devices)) if (s !== 'unknown') devices[id] = { status: s, since: j.t, last: j.t }
        setError('')
        useReplay.setState({ t: j.t, devices })
      } catch (e) {
        if (ac?.signal.aborted || mine !== seq.current || !useReplay.getState().on || (e instanceof Error && e.name === 'AbortError')) return
        setError(String(e))
      }
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(id)
      ac?.abort()
    }
  }, [t, range])

  // Berhenti sendiri di ujung slider (active jadi false, interval dibersihkan)
  const active = playing && !!range && t < range.now
  useEffect(() => {
    if (!active || !range) return
    const id = setInterval(() => setT((x) => Math.min(range.now, x + Number(speed) * STEP_MS)), STEP_MS)
    return () => clearInterval(id)
  }, [active, speed, range])

  const exit = () => {
    seq.current++
    rangeAbort.current?.abort()
    atAbort.current?.abort()
    useReplay.setState({ on: false, t: null, devices: {} })
    refocus(TWIN_FOCUS.replay, TWIN_FOCUS.more)
  }
  const min = range?.oldest ?? 0, max = range?.now ?? 0, span = Math.max(1, max - min)
  const shown = useReplay((s) => s.t)

  return (
    <div role="region" aria-label="Putar ulang status" className="nm-material pointer-events-auto flex w-full max-w-180 flex-col gap-2 rounded-card border border-line px-4 py-3 text-caption text-fg shadow-popover">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="font-emphasis text-interactive">Putar ulang</span>
        <span aria-live="polite" className="tabular-nums">{shown !== null ? <>Menampilkan <strong className="font-emphasis">{fmt(shown)}</strong></> : range && !range.oldest ? 'Belum ada riwayat status.' : 'Memuat riwayat…'}</span>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <IconButton variant="secondary" size="sm" isDisabled={!range?.oldest} label={active ? 'Jeda' : 'Putar'} icon={active ? <Pause aria-hidden="true" className="w-4 h-4 shrink-0" /> : <Play aria-hidden="true" size={16} />} onClick={() => { if (t >= max) { setT(min); setPlaying(true) } else setPlaying(!active) }} />
          <SegmentedControl label="Kecepatan" size="sm" value={speed} onChange={(v) => setSpeed(v as Speed)}>
            <SegmentedControlItem value="1" label="1x" />
            <SegmentedControlItem value="10" label="10x" />
            <SegmentedControlItem value="60" label="60x" />
          </SegmentedControl>
          <Button label="Kembali ke live" variant="secondary" size="sm" onClick={exit} />
        </span>
      </div>
      {range?.oldest ? (
        <div className="relative pb-2">
          <input type="range" aria-label="Waktu" aria-valuetext={fmt(t)} className="w-full cursor-pointer accent-accent" min={min} max={max} step={1000} value={t} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)) }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1.5">
            {range.marks.map((m, i) => <span key={i} className={cn('absolute h-full w-px', m.status === 'down' ? 'bg-status-danger' : 'bg-status-ok')} style={{ left: `${((m.t - min) / span) * 100}%` }} />)}
          </div>
          <div className="flex justify-between text-fg-muted tabular-nums text-caption"><span>{fmt(min)}</span><span>{fmt(max)}</span></div>
        </div>
      ) : null}
      {error && <span role="alert" className="text-status-danger">{error}</span>}
    </div>
  )
}

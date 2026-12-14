import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from '../icons'
import { authed, useReplay, type LiveState } from '../live'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import * as stylex from '@stylexjs/stylex'
import { c } from '../styles/app.stylex'
import { t as ty, fw, withClass } from '../styles/ui'
import { mf } from './mapFloat'
import { dateTime } from '../format'
import { TWIN_FOCUS, refocus } from './refocus'

// Putar ulang status peta dari /api/status/at (status_events di server). Status historis ditaruh di useReplay (src/live.ts)
// sehingga warna peta mengikuti waktu yang dipilih; status live tidak menimpa selama mode ini aktif.
type Range = { oldest: number | null; now: number; marks: { t: number; status: 'up' | 'down' }[] }
type Speed = '1' | '10' | '60'
const DEBOUNCE_MS = 250, STEP_MS = 1000
const styles = stylex.create({
  root: { pointerEvents: 'auto', display: 'flex', width: 'min(720px,100%)', flexDirection: 'column', gap: '0.375rem', paddingInline: '1rem', paddingBlock: '0.625rem', color: c.fg },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '0.75rem', rowGap: '0.375rem' },
  accent: { color: c.accent },
  num: { fontVariantNumeric: 'tabular-nums' },
  tools: { marginLeft: 'auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.375rem' },
  icon: { width: 16, height: 16, flexShrink: 0 },
  track: { position: 'relative', paddingBottom: '0.5rem' },
  range: { width: '100%', cursor: 'pointer', accentColor: c.accent },
  marks: { pointerEvents: 'none', position: 'absolute', left: 0, right: 0, bottom: 0, height: '0.375rem' },
  mark: { position: 'absolute', height: '100%', width: 1 },
  markDown: { backgroundColor: c.errorFill },
  markUp: { backgroundColor: c.successFill },
  ends: { display: 'flex', justifyContent: 'space-between', color: c.muted, fontVariantNumeric: 'tabular-nums' },
  error: { color: c.error },
})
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

  const exit = () => { useReplay.setState({ on: false, t: null, devices: {} }); refocus(TWIN_FOCUS.replay, TWIN_FOCUS.more) }
  const min = range?.oldest ?? 0, max = range?.now ?? 0, span = Math.max(1, max - min)
  const shown = useReplay((s) => s.t)

  return (
    <div role="region" aria-label="Putar ulang status" {...withClass('nm-material', stylex.props(mf.float, styles.root, ty.caption))}>
      <div {...stylex.props(styles.head)}>
        <span {...stylex.props(fw.title, styles.accent)}>Putar ulang</span>
        <span aria-live="polite" {...stylex.props(styles.num)}>{shown !== null ? <>Menampilkan <strong {...stylex.props(fw.title)}>{fmt(shown)}</strong></> : range && !range.oldest ? 'Belum ada riwayat status.' : 'Memuat riwayat…'}</span>
        <span {...stylex.props(styles.tools)}>
          <IconButton variant="secondary" size="sm" isDisabled={!range?.oldest} label={active ? 'Jeda' : 'Putar'} icon={active ? <Pause aria-hidden="true" {...stylex.props(styles.icon)} /> : <Play aria-hidden="true" size={16} />} onClick={() => { if (t >= max) { setT(min); setPlaying(true) } else setPlaying(!active) }} />
          <SegmentedControl label="Kecepatan" size="sm" value={speed} onChange={(v) => setSpeed(v as Speed)}>
            <SegmentedControlItem value="1" label="1x" />
            <SegmentedControlItem value="10" label="10x" />
            <SegmentedControlItem value="60" label="60x" />
          </SegmentedControl>
          <Button label="Kembali ke live" variant="secondary" size="sm" onClick={exit} />
        </span>
      </div>
      {range?.oldest ? (
        <div {...stylex.props(styles.track)}>
          <input type="range" aria-label="Waktu" aria-valuetext={fmt(t)} {...stylex.props(styles.range)} min={min} max={max} step={1000} value={t} onChange={(e) => { setPlaying(false); setT(Number(e.target.value)) }} />
          <div aria-hidden="true" {...stylex.props(styles.marks)}>
            {range.marks.map((m, i) => <span key={i} {...stylex.props(styles.mark, m.status === 'down' ? styles.markDown : styles.markUp)} style={{ left: `${((m.t - min) / span) * 100}%` }} />)}
          </div>
          <div {...stylex.props(styles.ends, ty.micro)}><span>{fmt(min)}</span><span>{fmt(max)}</span></div>
        </div>
      ) : null}
      {error && <span role="alert" {...stylex.props(styles.error)}>{error}</span>}
    </div>
  )
}

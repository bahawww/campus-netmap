import { useEffect, useState, type RefObject } from 'react'
import type { Map as MLMap } from 'maplibre-gl'
import type { MapRef } from 'react-map-gl/maplibre'
import { bbox, mPerDeg, type Pt } from '../geo'
import { usePointer } from '../editorStore'
import { useTheme } from '../theme'
import { MAP } from '../mapPalette'
import { num } from '../format'
import * as stylex from '@stylexjs/stylex'
import { c as col } from '../styles/app.stylex'
import { t } from '../styles/ui'

const styles = stylex.create({
  root: { pointerEvents: 'none', position: 'absolute', inset: 0, zIndex: 1, overflow: 'hidden' },
  svg: { position: 'absolute', top: 0, left: 0 },
  corner: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '1.375rem',
    height: '1.375rem',
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderStyle: 'solid',
    borderColor: col.border,
    backgroundColor: col.surface2,
    textAlign: 'center',
    lineHeight: '1.375rem',
    color: col.muted,
  },
  guideV: { position: 'absolute', top: '1.375rem', bottom: 0, width: 0, borderLeftWidth: 1, borderStyle: 'dashed', borderColor: 'color-mix(in oklab, var(--color-sig-select) 60%, transparent)' },
  guideH: { position: 'absolute', right: 0, left: '1.375rem', height: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: 'color-mix(in oklab, var(--color-sig-select) 60%, transparent)' },
})
const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500]
const R = 22 // tebal penggaris (px)
const ticks = (a: number, b: number, step: number) => {
  const out: number[] = []
  for (let i = Math.ceil(a / step); i * step <= b && out.length < 400; i++) out.push(i * step)
  return out
}

// Penggaris mode fokus: skala dalam meter dari pojok kiri-bawah denah gedung, plus garis bidik mengikuti kursor
export default function Ruler({ mapRef, outline }: { mapRef: RefObject<MapRef | null>; outline: Pt[] }) {
  const [, setTick] = useState(0)
  const dark = useTheme((s) => s.dark)
  const p = usePointer((s) => s.p)
  const [m, setM] = useState<MLMap | null>(null)
  useEffect(() => {
    const map = mapRef.current?.getMap() ?? null
    setM(map)
    if (!map) return
    const h = () => setTick((n) => n + 1)
    map.on('move', h)
    map.on('resize', h)
    return () => { map.off('move', h); map.off('resize', h) }
  }, [mapRef])
  if (!m) return null

  const b = bbox(outline), k = mPerDeg((b.minY + b.maxY) / 2)
  const c = m.getContainer(), W = c.clientWidth, H = c.clientHeight
  const px = (x: number) => m.project([b.minX + x / k.x, b.minY]).x
  const py = (y: number) => m.project([b.minX, b.minY + y / k.y]).y
  const step = STEPS.find((s) => Math.abs(px(s) - px(0)) >= 60) ?? 500
  const tl = m.unproject([0, 0]), br = m.unproject([W, H])
  const xs = ticks((tl.lng - b.minX) * k.x, (br.lng - b.minX) * k.x, step)
  const ys = ticks((br.lat - b.minY) * k.y, (tl.lat - b.minY) * k.y, step)
  const xm = ticks((tl.lng - b.minX) * k.x, (br.lng - b.minX) * k.x, step / 5)
  const ym = ticks((br.lat - b.minY) * k.y, (tl.lat - b.minY) * k.y, step / 5)
  const fmt = (v: number) => (step < 1 ? num(v, 1) : String(Math.round(v)))
  const cp = p ? m.project(p) : null
  const pal = dark ? MAP.dark : MAP.light
  const bg = pal.surface.surface
  const bd = pal.surface.border
  const tk = pal.surface.muted
  const tx = pal.surface.fg
  const sel = pal.sig.select

  return (
    <div {...stylex.props(styles.root)}>
      <svg {...stylex.props(styles.svg)} width={W} height={R}>
        <rect width={W} height={R} fill={bg} /><line x1="0" y1={R} x2={W} y2={R} stroke={bd} />
        {xm.map((v) => <line key={`m${v}`} x1={px(v)} x2={px(v)} y1={R - 4} y2={R} stroke={pal.surface.subtle} />)}
        {xs.map((v) => <g key={v}><line x1={px(v)} x2={px(v)} y1={R - 10} y2={R} stroke={tk} /><text x={px(v) + 3} y={10} fontSize="10" fill={tx}>{fmt(v)}</text></g>)}
        {cp && <line x1={cp.x} x2={cp.x} y1="0" y2={R} stroke={sel} strokeWidth="2" />}
      </svg>
      <svg {...stylex.props(styles.svg)} width={R} height={H}>
        <rect width={R} height={H} fill={bg} /><line x1={R} y1="0" x2={R} y2={H} stroke={bd} />
        {ym.map((v) => <line key={`m${v}`} y1={py(v)} y2={py(v)} x1={R - 4} x2={R} stroke={pal.surface.subtle} />)}
        {ys.map((v) => <g key={v}><line y1={py(v)} y2={py(v)} x1={R - 10} x2={R} stroke={tk} /><text transform={`translate(10 ${py(v) - 3}) rotate(-90)`} fontSize="10" fill={tx}>{fmt(v)}</text></g>)}
        {cp && <line y1={cp.y} y2={cp.y} x1="0" x2={R} stroke={sel} strokeWidth="2" />}
      </svg>
      <div {...stylex.props(t.micro, styles.corner)}>m</div>
      {cp && <><div {...stylex.props(styles.guideV)} style={{ left: cp.x }} /><div {...stylex.props(styles.guideH)} style={{ top: cp.y }} /></>}
    </div>
  )
}

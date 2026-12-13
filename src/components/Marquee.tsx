import { useEffect } from 'react'
import * as stylex from '@stylexjs/stylex'
import { c } from '../styles/app.stylex'
import { useMap } from 'react-map-gl/maplibre'
import { markDragEnd, useEditor } from '../editorStore'
import { getTwinPicker } from './twin3dEdit'

const styles = stylex.create({
  box: {
    pointerEvents: 'none',
    position: 'absolute',
    zIndex: 5,
    borderRadius: 0,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: c.sigSelect,
    backgroundColor: { default: c.sigSelect, '@supports (color: color-mix(in lab, red, red))': `color-mix(in oklab, ${c.sigSelect} 15%, transparent)` },
  },
})

// Shift + seret di peta = kotak pilih. Selama Shift ditekan, geser peta dimatikan.
// Ke kanan = terlingkup penuh (garis utuh), ke kiri = tersentuh (garis putus), Shift+Alt = kurangi dari pilihan.
// Di 3D kotak layar tidak sama dengan kotak lantai (kamera miring): dimatikan.
export default function Marquee() {
  const { current: map } = useMap()
  const active = useEditor((s) => s.editing && s.tool === 'select')

  useEffect(() => {
    if (!map || !active) return
    const m = map.getMap()
    const el = m.getCanvasContainer()
    const box = document.createElement('div')
    box.className = stylex.props(styles.box).className ?? ''
    box.style.display = 'none'
    el.appendChild(box)
    let start: { x: number; y: number } | null = null
    let twin = false
    const pos = (e: MouseEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    const key = (e: KeyboardEvent) => { if (e.key !== 'Shift') return
      if (e.type === 'keydown' && !getTwinPicker()) m.dragPan.disable()
      else m.dragPan.enable() }
    const off = () => m.dragPan.enable()
    const down = (e: MouseEvent) => {
      if (!e.shiftKey || e.button !== 0 || (e.target as Element).closest('.maplibregl-marker')) return
      start = pos(e)
      twin = !!getTwinPicker()
    }
    const move = (e: MouseEvent) => {
      if (!start) return
      const p = pos(e)
      // 3D: Shift+klik tetap toggle; baru saat benar-benar menyeret, beri tahu lalu berhenti
      if (twin) { if (Math.hypot(p.x - start.x, p.y - start.y) >= 4) { start = null; useEditor.getState().setNotice('Kotak pilih hanya di peta 2D · di 3D pakai Shift+klik') } return }
      box.style.borderStyle = p.x < start.x ? 'dashed' : 'solid'
      Object.assign(box.style, { display: 'block', left: `${Math.min(p.x, start.x)}px`, top: `${Math.min(p.y, start.y)}px`, width: `${Math.abs(p.x - start.x)}px`, height: `${Math.abs(p.y - start.y)}px` })
    }
    const up = (e: MouseEvent) => {
      if (!start) return
      const s = start, p = pos(e)
      start = null
      box.style.display = 'none'
      if (twin) return
      if (Math.hypot(p.x - s.x, p.y - s.y) < 4) return
      const a = m.unproject([s.x, s.y]), b = m.unproject([p.x, p.y])
      useEditor.getState().marquee({ minX: Math.min(a.lng, b.lng), maxX: Math.max(a.lng, b.lng), minY: Math.min(a.lat, b.lat), maxY: Math.max(a.lat, b.lat) }, p.x < s.x ? 'crossing' : 'enclosed', e.altKey ? 'sub' : 'add')
      markDragEnd()
    }
    el.addEventListener('mousedown', down)
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)
    window.addEventListener('blur', off)
    return () => {
      el.removeEventListener('mousedown', down)
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
      window.removeEventListener('blur', off)
      box.remove()
      off()
    }
  }, [map, active])

  return null
}

import { useEffect } from 'react'
import { Marker, useMap } from 'react-map-gl/maplibre'
import { angleDeg, areaM2, bbox, center, isSimpleRing, mPerDeg, open, rotatePt, scaleAround, snapTol, translate, type Guide, type Pt } from '../geo'
import { useDataStore } from '../dataStore'
import { useMapStore } from '../store'
import { categoryOf, isPickable, useEditorLayers } from '../editorLayers'
import { cn } from '../ui/cn'
import { devicePt, flushFrame, justDragged, markDragEnd, mods, onFrame, othersBoxes, snapMove, snapPoint, useEditor, useEditorStable } from '../editorStore'
import { beginDragUndo, deltaLabel, dragUndoOpen, endDragUndo, pushEdge, pushOffset, spaceSnap } from '../dragAssist'
import { unit } from '../format'
import { toast } from '../toast'

const MIN_SCALE = 0.02
const NO_OUTLINE = 'Denah tidak boleh memotong isi gedung atau menimpa gedung lain'
let lastOutlineWarn = 0
const warnOutline = () => {
  useEditor.setState({ notice: NO_OUTLINE })
  const now = Date.now()
  if (now - lastOutlineWarn > 1200) {
    lastOutlineWarn = now
    toast.error(NO_OUTLINE)
  }
}
const ROT_STEP = 15 // derajat; tahan Shift saat memutar
// Putaran bebas yang sedang berjalan: titik poros tetap, sudut kursor terakhir, total sudut dan yang sudah diterapkan
let rot: { pivot: Pt; last: number; total: number; applied: number } | null = null
// Seret badan (mover): titik tengah saat mulai, untuk Δ total. Dorong dinding: bentuk saat mulai + indeks sisi.
let moveFrom: Pt | null = null
let push: { pts: Pt[]; i: number } | null = null
// Pegangan edit di atas peta (Marker): area sentuh diperbesar lewat ::after, layar sentuh lebih besar lagi.
const HANDLE = 'relative touch-none after:absolute after:-inset-2 after:rounded-pill coarse:after:-inset-4'
const HANDLE_HOVER = 'hover:scale-125'
const RING = 'ring-1 ring-line-strong'
const VERTEX = 'h-3.5 w-3.5 cursor-grab rounded-pill border-2 border-sig-select bg-canvas'
const MID = 'h-2.5 w-2.5 cursor-copy rounded-pill bg-sig-select/35'
const RESIZE = 'h-3.5 w-3.5 cursor-nwse-resize border-2 border-canvas bg-sig-select'
const ROTATE = 'h-4.5 w-4.5 cursor-grab rounded-pill border-2 border-canvas bg-fg'
const MOVE = 'h-6 w-6 cursor-move rounded-pill border-2 border-canvas bg-sig-select/60'
const DEV = 'h-6.5 w-6.5 cursor-move rounded-pill border-3 border-sig-select bg-sig-select/20'

// Seret handle sedang berjalan. Handle bisa hilang di tengah seretan (pilihan/alat berubah) tanpa dragend: kurung undo ditutup di sini.
let handleDrag = false
const begin = () => { handleDrag = true; beginDragUndo() }
// Ketuk dua kali pegangan titik di layar sentuh = klik dua kali (hapus titik); mouse tetap pakai dblclick
const touchOnly = () => matchMedia('(pointer: coarse)').matches
let lastVertexTap = { key: '', t: 0 }
const twiceTapped = (key: string) => {
  const now = Date.now(), hit = lastVertexTap.key === key && now - lastVertexTap.t < 350
  lastVertexTap = hit ? { key: '', t: 0 } : { key, t: now }
  return hit
}
// Esc menutup kurung (batal); frame sesudahnya dari marker yang masih diseret tidak boleh menulis lagi
const frame = (fn: () => void) => onFrame(() => { if (dragUndoOpen()) fn() })
// data-nograb: handle bentuk (sisi, titik, sudut, putar) tidak boleh ikut memulai seret badan ruangan di MapView.
// Handle perangkat/pintu/geser tidak diberi: seret badan MapView menangkap lebih dulu (ketik jarak).
// Sudut bbox: barat laut, timur laut, tenggara, barat daya. Offset piksel mendorong kotak resize keluar dari sudut.
const CORNERS: { x: 'minX' | 'maxX'; y: 'minY' | 'maxY'; off: [number, number] }[] = [
  { x: 'minX', y: 'maxY', off: [-10, -10] },
  { x: 'maxX', y: 'maxY', off: [10, -10] },
  { x: 'maxX', y: 'minY', off: [10, 10] },
  { x: 'minX', y: 'minY', off: [-10, 10] },
]

// Handle edit item terpilih. Ruangan: geser + resize + putar bebas (satu atau banyak), bentuk (satu saja).
// Semua drag snap ke ruangan lain / grid dan menampilkan garis bantu (align = oranye, ukuran sama = ungu).
export default function EditorLayer() {
  const { editing, tool, mode, shape, selectedIds, setGuides, setSnap, setFloorShape } = useEditorStable()
  const buildingId = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const building = useDataStore((s) => s.data?.buildings.find((b) => b.id === buildingId))
  const setOutline = useDataStore((s) => s.setOutline)
  const canPlace = useDataStore((s) => s.canPlace)
  const bmode = mode === 'building'
  const fmode = bmode && shape === 'floor' // bentuk lantai aktif (Floor.outline) yang diedit, bukan denah gedung
  const rooms = useDataStore((s) => s.data?.rooms.features)
  const devices = useDataStore((s) => s.data?.devices.features)
  const setPts = useDataStore((s) => s.setPts)
  const moveDevices = useDataStore((s) => s.moveDevices)
  const doors = useDataStore((s) => s.data?.doors.features)
  const moveDoor = useDataStore((s) => s.moveDoor)
  const { current: map } = useMap()
  useEffect(() => () => { endDragUndo() }, []) // tertutup di tengah seretan: pulihkan undo
  const lay = useEditorLayers((s) => s.layers)
  // Layer tersembunyi/terkunci (panel layer): tanpa handle seret
  const free = (f: { properties: object }) => isPickable(categoryOf(f), lay)
  const sel = (rooms ?? []).filter((f) => selectedIds.includes(f.properties.id) && free(f))
  const selDoors = bmode ? [] : (doors ?? []).filter((f) => selectedIds.includes(f.properties.id) && free(f))
  const selDev = bmode ? [] : (devices ?? []).filter((f) => selectedIds.includes(f.properties.id) && free(f))
  // item yang diedit: ruangan terpilih, atau denah gedung aktif (mode gedung), atau bentuk sendiri lantai aktif (tanpa itu: tanpa handle)
  const lockedSel = !bmode && sel.some((f) => f.properties.locked) // ruangan terkunci: tanpa handle
  const floorOutline = fmode ? building?.floors.find((f) => f.level === level)?.outline as Pt[] | undefined : undefined
  const items: { id: string; pts: Pt[] }[] = lockedSel ? [] : fmode ? (building && floorOutline ? [{ id: building.id, pts: floorOutline }] : []) : bmode ? (building ? [{ id: building.id, pts: building.outline as Pt[] }] : []) : sel.map((f) => ({ id: f.properties.id, pts: open(f.geometry.coordinates[0]) }))
  const shown = editing && tool === 'select' && !!(items.length || selDev.length || selDoors.length) && !!map
  useEffect(() => { if (!shown && handleDrag) { handleDrag = false; endDragUndo() } }, [shown])
  if (!shown) return null

  const stop = (e: { originalEvent: { stopPropagation: () => void } }) => e.originalEvent.stopPropagation()
  // Satu seretan handle = satu langkah undo
  const drag = { draggable: true, onClick: stop, onDragStart: begin, onDragEnd: () => { flushFrame(); endDragUndo(); handleDrag = false; markDragEnd(); setGuides([]); setSnap('', null) } }

  // Pintu terpilih: seret tanda untuk menggeser di sepanjang sisi ruangan induknya
  const doorMarkers = selDoors.map((f) => {
    const [a, b] = f.geometry.coordinates
    return (
      <Marker key={f.properties.id} longitude={(a[0] + b[0]) / 2} latitude={(a[1] + b[1]) / 2} {...drag} onDrag={(e) => { const q: Pt = [e.lngLat.lng, e.lngLat.lat]; frame(() => moveDoor(f.properties.id, q)) }}>
        <div className={cn(HANDLE, HANDLE_HOVER, DEV)} title="Seret: geser pintu di sepanjang sisi ruangan" />
      </Marker>
    )
  })
  const devMarkers = selDev.map((f) => (
    <Marker key={f.properties.id} longitude={f.geometry.coordinates[0]} latitude={f.geometry.coordinates[1]} {...drag}
      onDrag={(e) => { const q: Pt = [e.lngLat.lng, e.lngLat.lat]; frame(() => { const s = devicePt(q, map.getZoom(), [f.properties.id]); setGuides(s.guides); setSnap(s.label, null); moveDevices([[f.properties.id, s.p]]) }) }}>
      <div className={cn(HANDLE, HANDLE_HOVER, DEV)} title={`Seret: pindah ${f.properties.name}`} />
    </Marker>
  ))
  if (!items.length) return <>{devMarkers}{doorMarkers}</>

  const tol = () => snapTol(map.getZoom())
  const excl = bmode ? [building?.id ?? ''] : selectedIds
  const others = othersBoxes(excl)
  // Mode ruangan: setPts (ditolak kalau keluar denah gedung). Mode gedung: seluruh isi gedung ikut bergerak.
  const apply = (entries: [string, Pt[]][], carry?: (p: Pt) => Pt) => {
    if (fmode) return setFloorShape(entries[0][1])
    if (bmode) {
      const ok = setOutline(entries[0][0], entries[0][1], carry)
      if (!ok) warnOutline()
      return ok
    }
    return setPts(entries, carry)
  }
  const allPts = items.flatMap((i) => i.pts)
  const c = center(allPts)
  const b = bbox(allPts)

  const move = (lng: number, lat: number) => {
    let dx = lng - c[0], dy = lat - c[1]
    const s = snapMove({ minX: b.minX + dx, maxX: b.maxX + dx, minY: b.minY + dy, maxY: b.maxY + dy }, excl, map.getZoom())
    dx += s.dx; dy += s.dy
    const sp = spaceSnap({ minX: b.minX + dx, maxX: b.maxX + dx, minY: b.minY + dy, maxY: b.maxY + dy }, excl, map.getZoom(), s.guides)
    dx += sp.dx; dy += sp.dy
    let moved: Pt = [0, 0]
    let okMove = false
    // Menabrak dinding gedung: coba geser sepanjang dinding (hanya x atau y)
    for (const [mx, my] of [[dx, dy], [dx, 0], [0, dy]]) {
      const entries = items.map((i) => [i.id, translate(i.pts, mx, my)] as [string, Pt[]])
      if (fmode ? setFloorShape(entries[0][1]) : bmode ? setOutline(entries[0][0], entries[0][1], (p) => [p[0] + mx, p[1] + my]) : canPlace(entries)) {
        if (!bmode) apply(entries, (p) => [p[0] + mx, p[1] + my])
        moved = [mx, my]
        okMove = true
        break
      }
    }
    if (!okMove && bmode && !fmode) warnOutline()
    setGuides([...s.guides, ...sp.guides])
    const from = moveFrom ?? c
    useEditor.getState().setSnapLabel(deltaLabel(c[0] + moved[0] - from[0], c[1] + moved[1] - from[1], c[1]))
  }
  const mover = (
    // Digambar sedikit di bawah titik tengah supaya tidak menutupi nama & ukuran ruangan (posisi geser tetap titik tengah)
    <Marker longitude={c[0]} latitude={c[1]} offset={bmode ? [0, 0] : [0, 30]} {...drag} onDragStart={() => { moveFrom = c; begin() }} onDrag={(e) => { const { lng, lat } = e.lngLat; frame(() => move(lng, lat)) }}>
      <div className={cn(HANDLE, HANDLE_HOVER, RING, MOVE)} title="Seret: geser" />
    </Marker>
  )

  const snap1 = (p: Pt) => {
    const s = snapPoint(p, map.getZoom(), excl)
    setSnap(s.label, s.mark)
    return { p: s.p, guides: s.guides }
  }

  // Resize bbox seluruh pilihan dari satu sudut; sudut seberangnya tetap. Perangkat di dalam ikut diskala.
  const resize = (i: number, raw: Pt) => {
    const cur: Pt = [b[CORNERS[i].x], b[CORNERS[i].y]]
    const opp = CORNERS[(i + 2) % 4]
    const anchor: Pt = [b[opp.x], b[opp.y]]
    let { p, guides } = snap1(raw)
    // Ukuran sama dengan ruangan lain: lebar/tinggi menempel ke ukuran yang ada
    const m = mPerDeg((anchor[1] + p[1]) / 2)
    const tm = tol() * m.x
    const sizes = others.map((o) => ({ o, w: (o.maxX - o.minX) * m.x, h: (o.maxY - o.minY) * m.y }))
    const w = Math.abs(p[0] - anchor[0]) * m.x, h = Math.abs(p[1] - anchor[1]) * m.y
    const extra: Guide[] = []
    const mw = sizes.find((s) => Math.abs(s.w - w) <= tm)
    const mh = sizes.find((s) => Math.abs(s.h - h) <= tm)
    if (mw) p = [anchor[0] + Math.sign(p[0] - anchor[0]) * (mw.w / m.x), p[1]]
    if (mh) p = [p[0], anchor[1] + Math.sign(p[1] - anchor[1]) * (mh.h / m.y)]
    const nb = { minX: Math.min(anchor[0], p[0]), maxX: Math.max(anchor[0], p[0]), minY: Math.min(anchor[1], p[1]), maxY: Math.max(anchor[1], p[1]) }
    if (mw) extra.push({ kind: 'size', line: [[mw.o.minX, mw.o.minY], [mw.o.maxX, mw.o.minY]] }, { kind: 'size', line: [[nb.minX, nb.minY], [nb.maxX, nb.minY]] })
    if (mh) extra.push({ kind: 'size', line: [[mh.o.minX, mh.o.minY], [mh.o.minX, mh.o.maxY]] }, { kind: 'size', line: [[nb.minX, nb.minY], [nb.minX, nb.maxY]] })
    setGuides([...guides, ...extra])
    let sx = (p[0] - anchor[0]) / (cur[0] - anchor[0])
    let sy = (p[1] - anchor[1]) / (cur[1] - anchor[1])
    if (sx < MIN_SCALE || sy < MIN_SCALE) return
    const place = (x: number, y: number) => canPlace(items.map((i) => [i.id, scaleAround(i.pts, anchor, x, y)] as [string, Pt[]]))
    // Ruangan: melewati dinding gedung (bentuk tidak kotak/miring) = mentok di dinding, bukan ditolak. Tiap sumbu dicari skala terbesar yang masih muat, jadi sudut bisa meluncur di sepanjang dinding.
    if (!bmode && !place(sx, sy)) {
      const fit = (t: (v: number) => boolean, goal: number) => { // goal tidak muat: cari terdekat ke goal yang muat, mulai dari 1 (kondisi sekarang)
        let lo = 1, hi = goal
        if (!t(1)) return 1
        for (let k = 0; k < 16; k++) { const mid = (lo + hi) / 2; if (t(mid)) lo = mid; else hi = mid }
        return lo
      }
      sx = Math.max(MIN_SCALE, fit((v) => place(v, 1), sx))
      sy = Math.max(MIN_SCALE, fit((v) => place(sx, v), sy))
    }
    const entries = items.map((i) => [i.id, scaleAround(i.pts, anchor, sx, sy)] as [string, Pt[]])
    // Ubah ukuran gedung: isi (ruangan, perangkat, pintu) TIDAK ikut diskala; ditolak kalau isi jadi keluar denah
    if (fmode) setFloorShape(entries[0][1])
    else if (bmode) { if (!setOutline(entries[0][0], entries[0][1])) warnOutline() }
    else apply(entries, (q) => scaleAround([q], anchor, sx, sy)[0])
  }

  // Putar bebas mengelilingi titik tengah pilihan (poros dikunci sejak awal drag). Shift = kelipatan 15°.
  const rotate = (raw: Pt, shift: boolean) => {
    const ang = angleDeg(c, raw)
    if (!rot) rot = { pivot: c, last: ang, total: 0, applied: 0 }
    let d = ang - rot.last
    while (d > 180) d -= 360
    while (d < -180) d += 360
    rot.last = ang; rot.total += d
    const want = shift ? Math.round(rot.total / ROT_STEP) * ROT_STEP : rot.total
    const step = want - rot.applied
    if (!step) return
    rot.applied = want
    const { pivot } = rot
    apply(items.map((i) => [i.id, i.pts.map((p) => rotatePt(p, pivot, step))] as [string, Pt[]]), (q) => rotatePt(q, pivot, step))
    useEditor.setState({ notice: '' })
  }
  const rotator = (
    <Marker longitude={c[0]} latitude={b.maxY} offset={[0, -34]} draggable onClick={stop}
      onDrag={(e) => { const q: Pt = [e.lngLat.lng, e.lngLat.lat], sh = mods.shift; frame(() => rotate(q, sh)) }}
      onDragStart={() => { rot = null; begin() }}
      onDragEnd={() => { flushFrame(); endDragUndo(); handleDrag = false; rot = null; markDragEnd() }}>
      <div data-nograb className={cn(HANDLE, HANDLE_HOVER, ROTATE)} title="Seret: putar bebas (tahan Shift: kelipatan 15°)" />
    </Marker>
  )

  const resizers = CORNERS.map((k, i) => (
    <Marker key={`c${i}`} longitude={b[k.x]} latitude={b[k.y]} offset={k.off} {...drag} onDrag={(e) => { const q: Pt = [e.lngLat.lng, e.lngLat.lat]; frame(() => resize(i, q)) }}>
      <div data-nograb className={cn(HANDLE, HANDLE_HOVER, RING, RESIZE)} title="Seret: ubah ukuran" />
    </Marker>
  ))
  if (items.length > 1) return <>{resizers}{rotator}{mover}{devMarkers}{doorMarkers}</>

  const id = items[0].id
  const pts = items[0].pts
  // Dorong dinding: sisi bergeser sepanjang normalnya (snap OSNAP/grid lewat titik tengah); mentok = dorong terjauh yang muat
  const pushTo = (raw: Pt) => {
    if (!push) return
    const { pts: p0, i } = push
    const s = snap1(raw)
    let off = pushOffset(p0, i, s.p)
    const ok = (o: number) => { const r = pushEdge(p0, i, o); return isSimpleRing(r) && areaM2(r) > 0.01 && (bmode || canPlace([[id, r]])) }
    if (!ok(off)) {
      if (!ok(0)) return
      let lo = 0, hi = off
      for (let k = 0; k < 16; k++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid }
      off = lo
    }
    setGuides(s.guides)
    useEditor.getState().setSnapLabel(`Dorong ${unit(off, 'm', 2)}`)
    // denah gedung ditolak (isi jadi di luar / menimpa gedung lain): beri alasan, bukan diam
    if (bmode && !fmode) { if (!setOutline(id, pushEdge(p0, i, off))) warnOutline() }
    else apply([[id, pushEdge(p0, i, off)]])
  }
  return (
    <>
      {pts.map((p, i) => {
        const q = pts[(i + 1) % pts.length]
        const mid: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
        return (
          <Marker key={`m${i}/${pts.length}`} longitude={mid[0]} latitude={mid[1]} {...drag} clickTolerance={4}
            onClick={(e) => {
              stop(e)
              if (justDragged()) return
              const next = [...pts.slice(0, i + 1), mid, ...pts.slice(i + 1)]
              if (isSimpleRing(next)) apply([[id, next]])
            }}
            onDragStart={() => { push = { pts, i }; begin() }}
            onDrag={(e) => { const q: Pt = [e.lngLat.lng, e.lngLat.lat]; frame(() => pushTo(q)) }}
            onDragEnd={() => { drag.onDragEnd(); push = null }}>
            <div data-nograb className={cn(HANDLE, RING, MID)} title="Klik: tambah titik. Seret: dorong dinding" />
          </Marker>
        )
      })}
      {resizers}
      {pts.map((p, i) => (
        <Marker key={`v${i}`} longitude={p[0]} latitude={p[1]} {...drag} onDrag={(e) => {
          const q: Pt = [e.lngLat.lng, e.lngLat.lat]
          frame(() => {
            const s = snap1(q)
            setGuides(s.guides)
            const next = pts.map((r, j) => (j === i ? s.p : r))
            if (isSimpleRing(next)) apply([[id, next]])
          })
        }}>
          <div data-nograb className={cn(HANDLE, HANDLE_HOVER, RING, VERTEX)} title="Seret: ubah bentuk. Klik dua kali: hapus titik" onClick={(e) => {
            if (!touchOnly() || justDragged() || !twiceTapped(`${id}:${i}`)) return
            e.stopPropagation()
            if (pts.length > 3) {
              const next = pts.filter((_, j) => j !== i)
              if (isSimpleRing(next)) apply([[id, next]])
            }
          }} onDoubleClick={(e) => {
            e.stopPropagation()
            if (touchOnly()) return // ketuk dua kali di sentuh sudah ditangani onClick di atas
            if (pts.length > 3) {
              const next = pts.filter((_, j) => j !== i)
              if (isSimpleRing(next)) apply([[id, next]])
            }
          }} />
        </Marker>
      ))}
      {rotator}
      {mover}
      {devMarkers}
      {doorMarkers}
    </>
  )
}

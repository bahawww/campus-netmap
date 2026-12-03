// @vitest-environment happy-dom
import React from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { distM, open, rectRing, type Pt } from '../src/geo'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati (store tetap jalan lokal di Y.Doc)
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/', search: '', hash: '' })

type MarkerProps = { children?: React.ReactElement<{ title?: string }>; onDragStart?: () => void; onDrag?: (e: { lngLat: { lng: number; lat: number } }) => void; onDragEnd?: () => void }
const markers: MarkerProps[] = []
vi.mock('react-map-gl/maplibre', () => ({
  Marker: (p: MarkerProps) => { markers.push(p); return null },
  useMap: () => ({ current: { getZoom: () => 19 } }),
}))

const { useDataStore } = await import('../src/dataStore')
const { useEditor, flushFrame } = await import('../src/editorStore')
const { useMapStore } = await import('../src/store')
const { maps, ydoc, provider, undoManager } = await import('../src/collab')
const { pushEdge, endDragUndo } = await import('../src/dragAssist')
const { withSideLength } = await import('../src/components/editor/SideLengths')
const L = await import('../src/editorLayers')
const { default: EditorLayer } = await import('../src/components/EditorLayer')

const OUT = rectRing([0, 0], [0.002, 0.002])
const R1 = rectRing([0.0005, 0.0005], [0.001, 0.001]) // sisi 0 = bawah, sisi 1 = kanan
const room = (id: string, pts: Pt[], locked = false) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] }, properties: { id, building: 'b1', level: 0, kind: 'room', name: id, ...(locked ? { locked: true } : {}) } })
const door = (id: string, pts: Pt[]) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: pts }, properties: { id, building: 'b1', level: 0, room: 'r1', width: distM(pts[0], pts[1]) } })
function seed(rooms = [room('r1', R1)], doors: ReturnType<typeof door>[] = []) {
  ydoc.transact(() => {
    for (const k of Object.keys(maps) as (keyof typeof maps)[]) for (const key of [...maps[k].keys()]) maps[k].delete(key)
    maps.buildings.set('b1', { id: 'b1', name: 'G', center: [0.001, 0.001], outline: OUT, zoom: 19, floors: [{ level: 0, name: 'L1' }] })
    rooms.forEach((r) => maps.rooms.set(r.properties.id, r))
    doors.forEach((d) => maps.doors.set(d.properties.id, d))
  }, 'seed')
  undoManager.clear()
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  useEditor.setState({ editing: true, mode: 'rooms', shape: 'building', tool: 'select', selectedIds: [], notice: '', clipboard: { rooms: [], devices: [], links: [], from: { bid: '', level: 0 } } as never })
  L.useEditorLayers.getState().reset()
}
const D = () => useDataStore.getState().data!
const ring = (id: string) => open(D().rooms.features.find((f) => f.properties.id === id)!.geometry.coordinates[0] as Pt[])
const handle = (title: string) => markers.filter((m) => m.children?.props.title?.startsWith(title)).at(-1)!
const keydown = (target: EventTarget, key: string) => { const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }); target.dispatchEvent(e); return e }

provider.synced = true
provider.disconnect()
seed()
await useDataStore.getState().load()

beforeEach(() => { markers.length = 0; seed() })
afterEach(() => { cleanup(); endDragUndo() })

describe('seret handle ditinggal (handle hilang di tengah seretan)', () => {
  const startVertex = () => {
    render(<EditorLayer />)
    act(() => useEditor.setState({ selectedIds: ['r1'] }))
    act(() => handle('Seret: ubah bentuk').onDragStart!())
    expect(undoManager.captureTimeout).toBe(Infinity)
  }
  it('pilihan kosong (Esc/Delete/hapus remote) menutup kurung undo', () => {
    startVertex()
    act(() => useEditor.setState({ selectedIds: [] }))
    expect(undoManager.captureTimeout).toBe(500)
  })
  it.each(['mouseup', 'touchend', 'touchcancel'])('%s di window menutup kurung walau dragend tidak datang', (type) => {
    startVertex()
    window.dispatchEvent(new Event(type))
    expect(undoManager.captureTimeout).toBe(500)
  })
  it('angka di isian tetap sampai sesudah seretan ditinggal', () => {
    startVertex()
    const input = document.body.appendChild(document.createElement('input'))
    let reached = false
    const l = () => { reached = true }
    window.addEventListener('keydown', l)
    const e = keydown(input, '1')
    window.removeEventListener('keydown', l)
    expect(e.defaultPrevented).toBe(false)
    expect(reached).toBe(true)
    input.remove()
  })
  it('angka di luar isian tetap ditahan selama seretan (bukan pintasan alat)', () => {
    startVertex()
    expect(keydown(window, '1').defaultPrevented).toBe(true)
  })
})

describe('Esc saat menyeret handle = batal (invarian 40)', () => {
  it('bentuk kembali, kurung tertutup, pilihan tetap, gerakan sesudahnya tidak menulis', () => {
    render(<EditorLayer />)
    act(() => useEditor.setState({ selectedIds: ['r1'] }))
    const before = ring('r1'), steps = undoManager.undoStack.length
    const v = handle('Seret: ubah bentuk')
    act(() => { v.onDragStart!(); v.onDrag!({ lngLat: { lng: 0.0004, lat: 0.0004 } }); flushFrame() })
    expect(ring('r1')).not.toEqual(before)
    let reached = false
    const l = () => { reached = true }
    window.addEventListener('keydown', l)
    act(() => { keydown(window, 'Escape') })
    window.removeEventListener('keydown', l)
    expect(reached).toBe(false) // tidak sampai ke editorShortcuts (yang mengosongkan pilihan)
    expect(ring('r1')).toEqual(before)
    expect(undoManager.captureTimeout).toBe(500)
    expect(useEditor.getState().selectedIds).toEqual(['r1'])
    act(() => { v.onDrag!({ lngLat: { lng: 0.0003, lat: 0.0003 } }); flushFrame(); v.onDragEnd!() })
    expect(ring('r1')).toEqual(before)
    expect(undoManager.undoStack.length).toBe(steps)
  })
  it('seret biasa tetap satu langkah undo', () => {
    render(<EditorLayer />)
    act(() => useEditor.setState({ selectedIds: ['r1'] }))
    const steps = undoManager.undoStack.length
    const v = handle('Seret: ubah bentuk')
    act(() => { v.onDragStart!(); v.onDrag!({ lngLat: { lng: 0.0004, lat: 0.0004 } }); flushFrame() })
    act(() => { v.onDrag!({ lngLat: { lng: 0.00035, lat: 0.00035 } }); flushFrame(); v.onDragEnd!() })
    expect(undoManager.undoStack.length).toBe(steps + 1)
  })
})

describe('pintu ikut sisi yang bergeser', () => {
  const onSeg = (p: Pt, a: Pt, b: Pt) => { // jarak titik ke garis a-b (meter, kira-kira)
    const dx = b[0] - a[0], dy = b[1] - a[1], t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)
    return distM(p, [a[0] + t * dx, a[1] + t * dy])
  }
  const doorPts = (id: string) => D().doors.features.find((f) => f.properties.id === id)!.geometry.coordinates as Pt[]
  it('dorong dinding: pintu di sisi itu pindah ke sisi baru, pintu sisi lain tetap, satu langkah undo', () => {
    seed([room('r1', R1)], [door('dB', [[0.0007, 0.0005], [0.00078, 0.0005]]), door('dL', [[0.0005, 0.0007], [0.0005, 0.00078]])])
    const steps = undoManager.undoStack.length
    const next = pushEdge(R1, 0, 1)
    useDataStore.getState().setPts([['r1', next]])
    const [a, b] = doorPts('dB')
    expect(onSeg(a, next[0], next[1])).toBeLessThan(0.01)
    expect(onSeg(b, next[0], next[1])).toBeLessThan(0.01)
    expect(distM(a, b)).toBeCloseTo(distM([0.0007, 0.0005], [0.00078, 0.0005]), 6)
    expect(doorPts('dL')).toEqual([[0.0005, 0.0007], [0.0005, 0.00078]])
    expect(undoManager.undoStack.length).toBe(steps + 1)
  })
  it('panjang sisi: pintu di sisi tetangga yang miring ikut menempel', () => {
    seed([room('r1', R1)], [door('dR', [[0.001, 0.0007], [0.001, 0.00078]])])
    const next = withSideLength(R1, 0, distM(R1[0], R1[1]) + 3)!
    useDataStore.getState().setPts([['r1', next]])
    const [a, b] = doorPts('dR')
    expect(onSeg(a, next[1], next[2])).toBeLessThan(0.01)
    expect(onSeg(b, next[1], next[2])).toBeLessThan(0.01)
  })
})

describe('potong tidak menggandakan ruangan terkunci', () => {
  it('ruangan terkunci tidak masuk papan klip dan tetap terpilih', () => {
    seed([room('r1', R1, true), room('r2', rectRing([0.0012, 0.0012], [0.0015, 0.0015]))])
    useEditor.setState({ selectedIds: ['r1', 'r2'] })
    useEditor.getState().cut()
    expect(useEditor.getState().clipboard.rooms).toHaveLength(1)
    expect(D().rooms.features.map((f) => f.properties.id)).toEqual(['r1'])
    expect(useEditor.getState().selectedIds).toEqual(['r1'])
    useEditor.getState().pasteInPlace()
    expect(D().rooms.features).toHaveLength(2)
  })
})

describe('dorong denah gedung yang ditolak memberi alasan', () => {
  it('dorong ke dalam melewati ruangan: notice muncul', () => {
    render(<EditorLayer />)
    act(() => useEditor.setState({ mode: 'building', selectedIds: [] }))
    const m = markers.filter((x) => x.children?.props.title?.startsWith('Klik: tambah titik')).slice(-4)[0] // sisi 0 = bawah
    act(() => { m.onDragStart!(); m.onDrag!({ lngLat: { lng: 0.001, lat: 0.0015 } }); flushFrame(); m.onDragEnd!() })
    expect(useEditor.getState().notice).toMatch(/Denah/)
  })
})

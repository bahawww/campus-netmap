import { stubGlobal } from './helpers/jestCompat'
import { drag3dCommit, drag3dFrame, getTwinPicker, setTwinPicker, type Drag3d } from '../src/components/twin3dEdit'
import { rectRing, type Pt } from '../src/geo'
import type { Building } from '../src/types'

// Seam P0: seret 3D, picker twin, penyedia snap, setter store lintas slice
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useEditor, snapProviders, snapPoint, alignTargets } = require('../src/editorStore')
const { useMapStore } = require('../src/store')
const B: Building = { id: 'b1', name: 'G', center: [0.001, 0.001], zoom: 19, outline: rectRing([0, 0], [0.002, 0.002]), floors: [{ level: 0, name: 'L1' }] }
const grab = (): Drag3d => ({ ids: ['d1', 'd2'], level: 0, orig: { d1: [0.001, 0.001], d2: [0.0011, 0.001] }, startPt: [0.001, 0.001], lastEntries: null, moved: true })
const extra = { zoom: 19, snap: jest.fn((p: Pt) => ({ p, guides: [], label: '' })), setSnapLabel: jest.fn() } // S2: snap kini dipakai; identitas
const layer = (hit: Pt | null) => ({ pickPlane: jest.fn(() => hit), setDragPreview: jest.fn(), setEditGuides: jest.fn(), slabLevelAt: jest.fn(() => null) })

describe('drag3dFrame / drag3dCommit', () => {
  it('frame: geser semua id, pratinjau + notice sesuai validitas, simpan lastEntries', () => {
    const g = grab(), l = layer([0.0012, 0.001]), notes: string[] = []
    const r = drag3dFrame({ layer: l, point: { x: 1, y: 2 }, g, building: B, toLngLat: (p) => p, setNotice: (n) => notes.push(n), ...extra })!
    expect(l.pickPlane).toHaveBeenCalledWith({ x: 1, y: 2 }, 0)
    expect(r.valid).toBe(true)
    expect(r.level).toBe(0)
    expect(r.guides).toEqual([])
    expect(r.entries[1][1][0]).toBeCloseTo(0.0013)
    expect(g.lastEntries).toBe(r.entries)
    expect(l.setDragPreview).toHaveBeenCalledWith({ ids: ['d1', 'd2'], pts: r.entries.map(([, p]) => p), valid: true, level: 0 })
    expect(notes).toEqual([''])
    drag3dFrame({ layer: l, point: { x: 0, y: 0 }, g, building: B, toLngLat: () => [0.5, 0.5], setNotice: (n) => notes.push(n), ...extra })
    expect(notes[1]).toBe('Perangkat tidak bisa keluar dari bentuk lantai')
  })
  it('frame: tanpa titik bidang = null, tanpa efek', () => {
    const g = grab(), l = layer(null), setNotice = jest.fn()
    expect(drag3dFrame({ layer: l, point: { x: 0, y: 0 }, g, building: B, toLngLat: (p) => p, setNotice, ...extra })).toBeNull()
    expect(drag3dFrame({ layer: null, point: { x: 0, y: 0 }, g, building: B, toLngLat: (p) => p, setNotice, ...extra })).toBeNull()
    expect(setNotice).not.toHaveBeenCalled()
    expect(g.lastEntries).toBeNull()
  })
  it('commit: hapus pratinjau; tulis sekali bila sudah bergerak', () => {
    const l = layer(null), setNotice = jest.fn()
    const ds = { moveDevices: jest.fn(() => true) }
    const g = { ...grab(), lastEntries: [['d1', [0.001, 0.0012]]] as [string, Pt][] }
    expect(drag3dCommit(g, { layer: l, ds, setNotice })).toBe(true)
    expect(l.setDragPreview).toHaveBeenCalledWith(null)
    expect(ds.moveDevices).toHaveBeenCalledWith(g.lastEntries)
    expect(setNotice).toHaveBeenLastCalledWith('')
    ds.moveDevices.mockReturnValue(false)
    expect(drag3dCommit(g, { layer: l, ds, setNotice })).toBe(false)
    expect(setNotice).toHaveBeenLastCalledWith('Perangkat tidak bisa keluar dari bentuk lantai')
    const still = { ...g, moved: false }
    ds.moveDevices.mockClear()
    expect(drag3dCommit(still, { layer: l, ds, setNotice })).toBe(false)
    expect(ds.moveDevices).not.toHaveBeenCalled()
  })
})

describe('twin picker', () => {
  it('set / get / clear', () => {
    expect(getTwinPicker()).toBeNull()
    const fn = () => null
    setTwinPicker(fn)
    expect(getTwinPicker()).toBe(fn)
    setTwinPicker(null)
    expect(getTwinPicker()).toBeNull()
  })
})

describe('snapProviders', () => {
  it('titik & kotak penyedia ikut OSNAP dan panduan sejajar', () => {
    useMapStore.setState({ buildingId: 'none', level: 0 })
    useEditor.setState({ snapOn: true, mode: 'rooms', tool: 'select', shape: 'building' })
    const p: Pt = [0.0005, 0.0005]
    const prov = { boxes: () => [{ minX: 0.0009, maxX: 0.001, minY: 0.0009, maxY: 0.001 }], points: () => [{ p, label: 'Lantai bawah' }] }
    expect(snapPoint([0.0005 + 1e-8, 0.0005], 19).label).not.toBe('Lantai bawah')
    snapProviders.push(prov)
    try {
      const s = snapPoint([0.0005 + 1e-8, 0.0005], 19)
      expect(s.label).toBe('Lantai bawah')
      expect(s.p).toEqual(p)
      expect(alignTargets([])).toContainEqual(prov.boxes()[0])
    } finally { snapProviders.splice(snapProviders.indexOf(prov), 1) }
  })
})

describe('setter store lintas slice', () => {
  it('setNumInput / setSnapLabel / setNotice', () => {
    const s = useEditor.getState()
    useEditor.setState({ snapMark: [1, 2] })
    s.setNumInput('3x-2'); s.setSnapLabel('Δ 1,50 m'); s.setNotice('2 dilewati')
    expect(useEditor.getState()).toMatchObject({ numInput: '3x-2', snapLabel: 'Δ 1,50 m', notice: '2 dilewati', snapMark: [1, 2] })
  })
})

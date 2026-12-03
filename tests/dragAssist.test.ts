import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mPerDeg, rectRing, type Pt } from '../src/geo'

// Jam palsu dipasang sebelum yjs diimpor: lib0 menyimpan rujukan Date.now saat dimuat
vi.useFakeTimers()
// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../src/dataStore')
const { maps, provider, undoManager, useUndo, ydoc } = await import('../src/collab')
const { beginDragUndo, endDragUndo, parseMove, pushEdge } = await import('../src/dragAssist')

const OUT = rectRing([110.43, -7.05], [110.432, -7.048])
const DEV = 'dev-ap'
const dev = (lng: number, lat: number) => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] },
  properties: { id: DEV, building: 'b1', level: 0, name: 'AP-1', type: 'ap', ip: '10.0.0.2', status: 'up', room: '' },
})
const seed = () => ydoc.transact(() => {
  for (const k of Object.keys(maps) as (keyof typeof maps)[]) for (const key of [...maps[k].keys()]) maps[k].delete(key)
  maps.buildings.set('b1', { id: 'b1', name: 'Gedung A', center: [110.431, -7.049], outline: OUT, zoom: 19, floors: [{ level: 0, name: 'Lantai 1' }] })
  maps.devices.set(DEV, dev(110.4305, -7.0495))
}, 'seed')
const moveTo = (lng: number) => useDataStore.getState().moveDevices([[DEV, [lng, -7.0495]]])
const posX = () => (maps.devices.get(DEV) as { geometry: { coordinates: number[] } }).geometry.coordinates[0]

// window/document palsu (lingkungan uji node): cukup EventTarget
const win = new EventTarget()
const doc = Object.assign(new EventTarget(), { hidden: false })
vi.stubGlobal('window', win)
vi.stubGlobal('document', doc)

beforeAll(async () => {
  provider.synced = true
  provider.disconnect()
  seed()
  await useDataStore.getState().load()
})
beforeEach(() => {
  endDragUndo()
  seed()
  undoManager.clear()
  vi.advanceTimersByTime(1000)
})
afterEach(() => { endDragUndo() })

describe('satu seretan = satu langkah undo (F04)', () => {
  it('tanpa kurung: dua tulisan berjarak 600 ms = dua langkah', () => {
    moveTo(110.4306)
    vi.advanceTimersByTime(600)
    moveTo(110.4307)
    expect(undoManager.undoStack.length).toBe(2)
  })
  it('dengan kurung: dua tulisan berjarak 600 ms = satu langkah, undo kembali ke posisi awal', () => {
    beginDragUndo()
    moveTo(110.4306)
    vi.advanceTimersByTime(600)
    moveTo(110.4307)
    endDragUndo()
    expect(undoManager.undoStack.length).toBe(1)
    undoManager.undo()
    expect(posX()).toBeCloseTo(110.4305, 9)
  })
  it('tulisan sebelum seretan tidak tergabung ke langkah seretan', () => {
    moveTo(110.4306)
    beginDragUndo()
    moveTo(110.4307)
    endDragUndo()
    expect(undoManager.undoStack.length).toBe(2)
  })
  it('captureTimeout kembali 500 sesudah akhir; tulisan berikutnya langkah baru; idempoten', () => {
    beginDragUndo()
    beginDragUndo()
    expect(undoManager.captureTimeout).toBe(Infinity)
    moveTo(110.4306)
    endDragUndo()
    endDragUndo()
    expect(undoManager.captureTimeout).toBe(500)
    moveTo(110.4307)
    expect(undoManager.undoStack.length).toBe(2)
  })
  it('batal tanpa tulisan: tidak mengurungkan edit sebelumnya', () => {
    moveTo(110.4306)
    beginDragUndo()
    expect(endDragUndo(true)).toBe(false)
    expect(posX()).toBeCloseTo(110.4306, 9)
    expect(undoManager.undoStack.length).toBe(1)
  })
  it.each([
    ['blur', () => win.dispatchEvent(new Event('blur'))],
    ['visibilitychange (tersembunyi)', () => { doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange')); doc.hidden = false }],
    ['mouseup (handle hilang, dragend tidak datang)', () => win.dispatchEvent(new Event('mouseup'))],
  ])('%s memulihkan captureTimeout', (_n, fire) => {
    beginDragUndo()
    fire()
    expect(undoManager.captureTimeout).toBe(500)
  })
  it('batal (Esc): langkah seretan dibuang, undo tidak menyentuh edit sebelumnya', () => {
    moveTo(110.4306)
    vi.advanceTimersByTime(600)
    beginDragUndo()
    moveTo(110.4307)
    vi.advanceTimersByTime(600)
    moveTo(110.4308)
    expect(endDragUndo(true)).toBe(true)
    expect(posX()).toBeCloseTo(110.4306, 9) // kembali ke posisi sebelum seret
    expect(undoManager.undoStack.length).toBe(1)
    expect(useUndo.getState()).toMatchObject({ canUndo: true, canRedo: false })
    undoManager.undo()
    expect(posX()).toBeCloseTo(110.4305, 9)
  })
})

describe('tombol selama seretan', () => {
  const press = (key: string) => { const e = Object.assign(new Event('keydown', { cancelable: true }), { key, ctrlKey: false, metaKey: false, altKey: false }); let reached = false; const l = () => { reached = true }; win.addEventListener('keydown', l); win.dispatchEvent(e); win.removeEventListener('keydown', l); return reached }
  it('angka tidak sampai ke pintasan alat selama seretan; sesudahnya sampai lagi', () => {
    beginDragUndo()
    expect(press('1')).toBe(false)
    endDragUndo()
    expect(press('1')).toBe(true)
  })
  it('Esc selama seretan handle = batal: tidak sampai ke pintasan, kurung tertutup', () => {
    moveTo(110.4306)
    vi.advanceTimersByTime(600)
    beginDragUndo()
    moveTo(110.4307)
    expect(press('Escape')).toBe(false)
    expect(posX()).toBeCloseTo(110.4306, 9)
    expect(undoManager.captureTimeout).toBe(500)
    expect(press('Escape')).toBe(true)
  })
})

describe('parseMove (ketik jarak saat menyeret, F13)', () => {
  it('angka saja = sepanjang arah seret', () => {
    const r = parseMove('3', 90)!
    expect(r.dx).toBeCloseTo(0)
    expect(r.dy).toBeCloseTo(3)
  })
  it('dx x dy, koma = pemisah seperti saat menggambar', () => {
    expect(parseMove('3x-2', 0)).toEqual({ dx: 3, dy: -2 })
    expect(parseMove('1.5,2', 0)).toEqual({ dx: 1.5, dy: 2 })
  })
  it('panjang a sudut', () => {
    const r = parseMove('3a45', 0)!
    expect(r.dx).toBeCloseTo(3 / Math.SQRT2)
    expect(r.dy).toBeCloseTo(3 / Math.SQRT2)
  })
  it.each(['', 'x', '3x', 'a45', '--3', '3..2', '3x2x1'])('tidak valid: %j', (s) => {
    expect(parseMove(s, 0)).toBeNull()
  })
})

describe('pushEdge (dorong dinding, F14)', () => {
  const lat = -7.05, m = mPerDeg(lat)
  const R = rectRing([110.43, lat], [110.43 + 4 / m.x, lat + 3 / m.y]) // 4 m x 3 m, sisi 0 = bawah
  it('sisi bawah didorong 1 m keluar: tinggi jadi 4 m, sisi lain tetap', () => {
    const r = pushEdge(R, 0, 1)
    expect(r[0][1]).toBeCloseTo(lat - 1 / m.y, 10)
    expect(r[1][1]).toBeCloseTo(lat - 1 / m.y, 10)
    expect(r[0][0]).toBeCloseTo(R[0][0], 10)
    expect(r[1][0]).toBeCloseTo(R[1][0], 10)
    expect(r.slice(2)).toEqual(R.slice(2))
  })
  it('arah ring terbalik tetap keluar untuk offset positif', () => {
    const rev = [...R].reverse() as Pt[] // sisi 0 = R[3]→R[2] (atas)
    const r = pushEdge(rev, 0, 1)
    expect(r[0][1]).toBeCloseTo(R[3][1] + 1 / m.y, 10)
  })
  it('poligon miring: titik ujung meluncur di sisi tetangga (arah sisi tetap)', () => {
    const T: Pt[] = [[110.43, lat], [110.43 + 4 / m.x, lat], [110.43 + 3 / m.x, lat + 2 / m.y], [110.43 + 1 / m.x, lat + 2 / m.y]]
    const r = pushEdge(T, 2, 1) // sisi atas naik 1 m
    expect(r[2][1]).toBeCloseTo(lat + 3 / m.y, 10)
    expect(r[2][0]).toBeCloseTo(110.43 + 2.5 / m.x, 10) // sepanjang sisi miring 1→2
  })
})

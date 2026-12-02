import { describe, expect, it, vi } from 'vitest'
import { center, linkPath, mPerDeg, pointInRing, rectRing, type Pt } from '../src/geo'

// collab.ts membuka WebSocket saat diimpor: beri location palsu ke port mati (store tetap jalan lokal di Y.Doc)
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { cableGrid, routeOnGrid } = await import('../src/cableRoute')
type Floor = Parameters<typeof cableGrid>[0]
const routeCable = (a: Pt, b: Pt, f: Floor, o?: { cellM?: number; budgetMs?: number }) => { const g = cableGrid(f, o?.cellM); return g && routeOnGrid(g, a, b, o?.budgetMs) }
const { cableRouteActions } = await import('../src/cableRouteActions')
const { useDataStore } = await import('../src/dataStore')
const { useEditor } = await import('../src/editorStore')
const { useMapStore } = await import('../src/store')
const { maps, ydoc, provider, undo } = await import('../src/collab')

// Bangun poligon dalam meter relatif terhadap titik referensi [0, -7]
const ORIGIN: Pt = [107.6, -6.9]
const M = mPerDeg(ORIGIN[1])
const pt = (xM: number, yM: number): Pt => [ORIGIN[0] + xM / M.x, ORIGIN[1] + yM / M.y]
const rectM = (x0: number, y0: number, x1: number, y1: number): Pt[] => rectRing(pt(x0, y0), pt(x1, y1))

// Denah gedung 20x20 m dengan koridor bentuk L dan dua ruangan di sisinya:
// Koridor L: lengan horizontal y=[0..4], x=[0..20] dan lengan vertikal x=[16..20], y=[0..20]
// Ruangan A di [0..15, 5..12], Ruangan B di [0..15, 13..20]
const L_CORRIDOR: Pt[] = [
  pt(0, 0),
  pt(20, 0),
  pt(20, 20),
  pt(16, 20),
  pt(16, 4),
  pt(0, 4),
]
const ROOM_A = rectM(0, 5, 15, 12)
const ROOM_B = rectM(0, 13, 15, 20)
const BLD_OUTLINE = rectM(0, 0, 20, 20)

const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => {
  m.clear()
  items.forEach((i) => m.set(i.id, i.v))
}

function seedStore() {
  ydoc.transact(() => {
    put(
      [
        {
          id: 'b1',
          v: {
            id: 'b1',
            name: 'Gedung A',
            center: center(BLD_OUTLINE),
            outline: BLD_OUTLINE,
            zoom: 19,
            floors: [
              { level: 0, name: 'L1' },
              { level: 1, name: 'L2' },
            ],
          },
        },
        {
          id: 'b2',
          v: {
            id: 'b2',
            name: 'Gedung B',
            center: center(rectM(30, 0, 40, 10)),
            outline: rectM(30, 0, 40, 10),
            zoom: 19,
            floors: [{ level: 0, name: 'L1' }],
          },
        },
      ],
      maps.buildings as never,
    )
    put(
      [
        {
          id: 'r-corr',
          v: {
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: ring(L_CORRIDOR) },
            properties: { id: 'r-corr', building: 'b1', level: 0, kind: 'corridor', name: 'Koridor L' },
          },
        },
        {
          id: 'r-a',
          v: {
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: ring(ROOM_A) },
            properties: { id: 'r-a', building: 'b1', level: 0, kind: 'room', name: 'Ruang A' },
          },
        },
        {
          id: 'r-b',
          v: {
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: ring(ROOM_B) },
            properties: { id: 'r-b', building: 'b1', level: 0, kind: 'room', name: 'Ruang B' },
          },
        },
      ],
      maps.rooms as never,
    )
    put(
      [
        {
          id: 'd1',
          v: {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: pt(2.2, 2.1) },
            properties: { id: 'd1', building: 'b1', level: 0, type: 'switch', name: 'SW-1', ip: '10.0.0.1', status: 'up', room: 'Koridor L' },
          },
        },
        {
          id: 'd2',
          v: {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: pt(18.1, 18.2) },
            properties: { id: 'd2', building: 'b1', level: 0, type: 'ap', name: 'AP-1', ip: '10.0.0.2', status: 'up', room: 'Koridor L' },
          },
        },
        {
          id: 'd3',
          v: {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: pt(18.1, 18.2) },
            properties: { id: 'd3', building: 'b1', level: 1, type: 'ap', name: 'AP-L2', ip: '10.0.0.3', status: 'up', room: '' },
          },
        },
        {
          id: 'd4',
          v: {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: pt(35, 5) },
            properties: { id: 'd4', building: 'b2', level: 0, type: 'router', name: 'RT-B', ip: '10.0.0.4', status: 'up', room: '' },
          },
        },
      ],
      maps.devices as never,
    )
    put(
      [
        { id: 'l-floor', v: { id: 'l-floor', a: 'd1', b: 'd2', kind: 'utp', via: [pt(5, 10)], route: 'straight' } },
        { id: 'l-cross', v: { id: 'l-cross', a: 'd2', b: 'd3', kind: 'fiber' } },
        { id: 'l-backbone', v: { id: 'l-backbone', a: 'd1', b: 'd4', kind: 'fiber' } },
      ],
      maps.links as never,
    )
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
}

provider.synced = true
provider.disconnect()
seedStore()
await useDataStore.getState().load()

describe('routeCable', () => {
  it('rute mengikuti koridor L, tidak memotong lewat ruangan', () => {
    const a = pt(2.1, 2.2)
    const b = pt(18.2, 18.1)
    const via = routeCable(a, b, {
      outline: BLD_OUTLINE,
      rooms: [
        { ring: L_CORRIDOR, kind: 'corridor' },
        { ring: ROOM_A, kind: 'room' },
        { ring: ROOM_B, kind: 'room' },
      ],
    })

    expect(via).not.toBeNull()
    expect(via!.length).toBeGreaterThanOrEqual(1)
    expect(via!.length).toBeLessThanOrEqual(3)

    // Semua titik belok harus tetap di dalam koridor dan tidak masuk ke ruang A/B
    for (const p of via!) {
      expect(pointInRing(p, L_CORRIDOR)).toBe(true)
      expect(pointInRing(p, ROOM_A)).toBe(false)
      expect(pointInRing(p, ROOM_B)).toBe(false)
    }

    // Semua segmen jalur penuh [a, ...via, b] sejajar sumbu X atau Y dalam frame meter
    const full = linkPath({ via, route: 'straight' }, a, b)
    const origin = center(BLD_OUTLINE)
    const m = mPerDeg(origin[1])
    for (let i = 1; i < full.length; i++) {
      const dx = Math.abs((full[i][0] - full[i - 1][0]) * m.x)
      const dy = Math.abs((full[i][1] - full[i - 1][1]) * m.y)
      expect(Math.min(dx, dy)).toBeLessThan(1e-3)
    }
  })

  it('mengembalikan null jika tujuan terputus oleh void/lubang', () => {
    const wallVoid = rectM(9, 0, 11, 20)
    const via = routeCable(pt(2, 2), pt(18, 18), {
      outline: BLD_OUTLINE,
      rooms: [
        { ring: L_CORRIDOR, kind: 'corridor' },
        { ring: wallVoid, kind: 'void' },
      ],
    })
    expect(via).toBeNull()
  })

  it('mengembalikan null jika tidak terjangkau karena lubang gedung (holes)', () => {
    const hole = rectM(9, 0, 11, 20)
    const via = routeCable(pt(2, 2), pt(18, 18), {
      outline: BLD_OUTLINE,
      holes: [hole],
      rooms: [],
    })
    expect(via).toBeNull()
  })
})

describe('autoRouteLinks & undo', () => {
  it('merutekan kabel satu lantai, melewati antar-lantai/gedung, dan satu undo() memulihkan via sebelumnya', () => {
    seedStore()
    const beforeVia = useDataStore.getState().data!.links.find((l) => l.id === 'l-floor')!.via
    expect(beforeVia).toEqual([pt(5, 10)])

    const res = useDataStore.getState().autoRouteLinks(['l-floor', 'l-cross', 'l-backbone'])
    expect(res).toEqual({ routed: 1, crossFloor: 2, failed: 0 })

    const after = useDataStore.getState().data!.links.find((l) => l.id === 'l-floor')!
    expect(after.via).toBeDefined()
    expect(after.via).not.toEqual(beforeVia)
    expect(after.route).toBe('straight')
    expect(pointInRing(after.via![0], L_CORRIDOR)).toBe(true)

    undo()
    const restored = useDataStore.getState().data!.links.find((l) => l.id === 'l-floor')!
    expect(restored.via).toEqual(beforeVia)
  })

  it('cableRouteActions aktif sesuai pilihan dan lantai aktif', () => {
    seedStore()
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    const actSel = cableRouteActions.find((a) => a.id === 'link-autoroute')!
    const actFloor = cableRouteActions.find((a) => a.id === 'link-autoroute-floor')!

    useEditor.setState({ selectedIds: [] })
    expect(actSel.enabled()).toBe(false)
    expect(actFloor.enabled()).toBe(true)

    useEditor.setState({ selectedIds: ['l-floor'] })
    expect(actSel.enabled()).toBe(true)
  })
})

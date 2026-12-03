import { describe, expect, it, vi } from 'vitest'
import { mPerDeg, rectRing, type Pt } from '../src/geo'
import type { DeviceProps, Link } from '../src/types'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati (store tetap jalan lokal di Y.Doc)
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { planUplinks, fillPorts } = await import('../src/autoConnect')
const { commitUplinks, setLinksKind, fillLinkPorts, cablingActions } = await import('../src/cablingActions')
const { useDataStore } = await import('../src/dataStore')
const { useEditor } = await import('../src/editorStore')
const { maps, provider, undoManager, ydoc, SEED } = await import('../src/collab')
const { setFloorHeights } = await import('../src/links')

const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
type D = Pick<DeviceProps, 'id' | 'type' | 'level'> & Partial<DeviceProps>
const feat = (p: D, pt: Pt) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: pt }, properties: { building: 'b1', name: p.id.toUpperCase(), ip: '', status: 'up' as const, room: '', ...p } })
const data = (devs: [D, Pt][], links: Link[] = []) => ({ devices: { type: 'FeatureCollection' as const, features: devs.map(([p, pt]) => feat(p, pt)) }, links })

describe('planUplinks', () => {
  it('pilih switch terdekat di lantai sama, isi port kosong terkecil di kedua ujung', () => {
    const d = data([
      [{ id: 'ap1', type: 'ap', level: 0, ports: 1 }, P(0, 0)],
      [{ id: 'swFar', type: 'switch', level: 0, ports: 8 }, P(30, 0)],
      [{ id: 'swNear', type: 'switch', level: 0, ports: 8 }, P(5, 0)],
      [{ id: 'swUp', type: 'switch', level: 1, ports: 8 }, P(0, 0)], // jarak datar 0 tapi beda lantai
    ], [{ id: 'x', a: 'swNear', b: 'zz', kind: 'utp', portA: 'ether1' }])
    const r = planUplinks(d, ['ap1'])
    expect(r.items).toEqual([{ a: 'ap1', b: 'swNear', kind: 'utp', portA: 'ether1', portB: 'ether2', meters: expect.closeTo(5, 1) }])
  })

  it('lantai lain hanya bila lantai sama tak punya switch; jarak = datar + tinggi lantai', () => {
    setFloorHeights([{ id: 'b1', floors: [{ level: 0, height: 4 }, { level: 1 }, { level: 2 }] }])
    const d = data([
      [{ id: 'ap1', type: 'ap', level: 0 }, P(0, 0)],
      [{ id: 's1', type: 'switch', level: 1, ports: 4 }, P(10, 0)],
      [{ id: 's2', type: 'switch', level: 2, ports: 4 }, P(0, 0)],
    ])
    const r = planUplinks(d, ['ap1'])
    // s1: 10 m datar + 4 m naik = 14; s2: 0 datar + 4 + 3,5 naik = 7,5
    expect(r.items[0].b).toBe('s2')
    expect(r.items[0].meters).toBeCloseTo(7.5, 5)
    setFloorHeights([])
  })

  it('perangkat yang sudah punya uplink dilewati; router tidak dicarikan; switch disambung ke router', () => {
    const d = data([
      [{ id: 'ap1', type: 'ap', level: 0 }, P(0, 0)],
      [{ id: 'ap2', type: 'ap', level: 0 }, P(1, 0)],
      [{ id: 'sw', type: 'switch', level: 0, ports: 8 }, P(5, 0)],
      [{ id: 'rt', type: 'router', level: 0, ports: 4 }, P(9, 0)],
    ], [{ id: 'l1', a: 'ap1', b: 'sw', kind: 'utp' }])
    const r = planUplinks(d, ['rt', 'ap1', 'ap2', 'sw', 'room-x'])
    expect(r.items.map((i) => [i.a, i.b])).toEqual([['ap2', 'sw'], ['sw', 'rt']])
    expect(r.skipped).toEqual([{ id: 'ap1', reason: 'linked' }, { id: 'rt', reason: 'router' }])
  })

  it('kapasitas: kabel tanpa label ikut dihitung; switch penuh dilewati ke switch berikutnya', () => {
    const d = data([
      [{ id: 'a1', type: 'ap', level: 0 }, P(0, 0)],
      [{ id: 'a2', type: 'ap', level: 0 }, P(0, 1)],
      [{ id: 'a3', type: 'ap', level: 0 }, P(0, 2)],
      [{ id: 'sSmall', type: 'switch', level: 0, ports: 2 }, P(1, 0)],
      [{ id: 'sBig', type: 'switch', level: 0, ports: 8 }, P(50, 0)],
    ], [{ id: 'loose', a: 'sSmall', b: 'zz', kind: 'utp' }])
    const r = planUplinks(d, ['a3', 'a1', 'a2'])
    expect(r.items.map((i) => [i.a, i.b, i.portB])).toEqual([['a1', 'sSmall', 'ether1'], ['a2', 'sBig', 'ether1'], ['a3', 'sBig', 'ether2']])
    expect(r.noPortData).toBe(0)
  })

  it('jumlah port switch belum diketahui: kapasitas tak terbatas, tanpa label port, switch terdekat lantai sama, deterministik', () => {
    const d = data([
      [{ id: 'a1', type: 'ap', level: 0 }, P(0, 0)],
      [{ id: 'a2', type: 'ap', level: 0 }, P(0, 1)],
      [{ id: 'a3', type: 'ap', level: 0 }, P(0, 2)],
      [{ id: 'swNear', type: 'switch', level: 0 }, P(3, 0)],
      [{ id: 'swFar', type: 'switch', level: 0 }, P(20, 0)],
      [{ id: 'swUp', type: 'switch', level: 1 }, P(0, 0)],
    ])
    const r = planUplinks(d, ['a3', 'a1', 'a2'])
    expect(r.items.map((i) => [i.a, i.b, i.portA, i.portB])).toEqual([['a1', 'swNear', undefined, undefined], ['a2', 'swNear', undefined, undefined], ['a3', 'swNear', undefined, undefined]])
    expect(r.noPortData).toBe(1)
    expect(planUplinks(d, ['a2', 'a1', 'a3'])).toEqual(r)
  })

  it('campuran: switch berkapasitas penuh dilewati, switch tanpa data port yang lebih jauh tetap dipakai', () => {
    const d = data([
      [{ id: 'a1', type: 'ap', level: 0 }, P(0, 0)],
      [{ id: 'sFull', type: 'switch', level: 0, ports: 1 }, P(1, 0)],
      [{ id: 'sUnknown', type: 'switch', level: 0 }, P(9, 0)],
    ], [{ id: 'x', a: 'sFull', b: 'zz', kind: 'utp' }])
    expect(planUplinks(d, ['a1']).items.map((i) => [i.b, i.portB])).toEqual([['sUnknown', undefined]])
  })

  it('tanpa switch berkapasitas → alasan none; port perangkat penuh → alasan full', () => {
    const d = data([
      [{ id: 'a1', type: 'ap', level: 0 }, P(0, 0)],
      [{ id: 's', type: 'server', level: 0, ports: 1 }, P(0, 1)],
      [{ id: 'sw', type: 'switch', level: 0, ports: 1 }, P(1, 0)],
    ], [{ id: 'l', a: 's', b: 'zz', kind: 'utp', portA: 'eth1' }])
    expect(planUplinks(d, ['s']).skipped).toEqual([{ id: 's', reason: 'full' }])
    const r = planUplinks(d, ['a1', 'a1'])
    expect(r.items.length).toBe(1)
    const other = data([[{ id: 'a1', type: 'ap', level: 0 }, P(0, 0)], [{ id: 'sw', type: 'switch', level: 0, ports: 1 }, P(1, 0)]], [{ id: 'l', a: 'sw', b: 'q', kind: 'utp' }])
    expect(planUplinks(other, ['a1']).skipped).toEqual([{ id: 'a1', reason: 'none' }])
  })

  it('deterministik: urutan pilihan tidak mengubah hasil', () => {
    const devs: [D, Pt][] = [
      ...[0, 1, 2, 3, 4].map((i): [D, Pt] => [{ id: `ap${i}`, type: 'ap', level: 0 }, P(i * 3, 0)]),
      [{ id: 'sA', type: 'switch', level: 0, ports: 3 }, P(2, 2)],
      [{ id: 'sB', type: 'switch', level: 0, ports: 3 }, P(10, 2)],
    ]
    const a = planUplinks(data(devs), ['ap0', 'ap1', 'ap2', 'ap3', 'ap4'])
    const b = planUplinks(data(devs), ['ap4', 'ap2', 'ap0', 'ap3', 'ap1'])
    expect(b).toEqual(a)
    expect(a.items.length).toBe(5)
  })
})

describe('fillPorts', () => {
  it('isi sisi kosong dengan port bebas terkecil; wireless & tanpa data port dilewati; satu batch tidak bentrok', () => {
    const d = data([
      [{ id: 'sw', type: 'switch', level: 0, ports: 4 }, P(0, 0)],
      [{ id: 'a1', type: 'ap', level: 0, ports: 1 }, P(1, 0)],
      [{ id: 'a2', type: 'ap', level: 0 }, P(2, 0)],
    ], [
      { id: 'l1', a: 'sw', b: 'a1', kind: 'utp', portA: 'Gi0/1' },
      { id: 'l2', a: 'a2', b: 'sw', kind: 'utp' },
      { id: 'l3', a: 'sw', b: 'a2', kind: 'utp' },
      { id: 'w', a: 'sw', b: 'a2', kind: 'wireless' },
    ])
    expect(fillPorts(d, ['l1', 'l2', 'l3', 'w'])).toEqual([
      ['l1', { portB: 'ether1' }],
      ['l2', { portB: 'Gi0/2' }],
      ['l3', { portA: 'Gi0/3' }],
    ])
  })
})

// ---- store: satu undo ----
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
function seed() {
  ydoc.transact(() => {
    for (const k of Object.keys(maps) as (keyof typeof maps)[]) for (const key of [...maps[k].keys()]) maps[k].delete(key)
    maps.buildings.set('b1', { id: 'b1', name: 'G', center: P(15, 15), outline: rectRing(P(0, 0), P(30, 30)), zoom: 19, floors: [{ level: 0, name: 'L1' }] })
    maps.rooms.set('cor', { type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(rectRing(P(0, 0), P(30, 4))) }, properties: { id: 'cor', building: 'b1', level: 0, kind: 'corridor', name: 'Koridor' } })
    for (const [id, type, x, ports] of [['ap1', 'ap', 2, 1], ['ap2', 'ap', 6, undefined], ['ap3', 'ap', 10, undefined], ['sw', 'switch', 28, 24]] as const)
      maps.devices.set(id, feat({ id, type, level: 0, ...(ports ? { ports } : {}) }, P(x, 2)))
    maps.links.set('l0', { id: 'l0', a: 'ap3', b: 'sw', kind: 'utp' })
  }, SEED)
  undoManager.clear()
}
provider.synced = true
provider.disconnect()
seed()
await useDataStore.getState().load()
const S = () => useDataStore.getState()
const snap = () => JSON.stringify(S().data!.links)

describe('commit (store)', () => {
  it('sambungkan + rute koridor = satu undo; yang sudah tersambung dilewati', () => {
    seed()
    const before = snap()
    const plan = planUplinks(S().data!, ['ap1', 'ap2', 'ap3'])
    expect(plan.skipped).toEqual([{ id: 'ap3', reason: 'linked' }])
    const r = commitUplinks(plan.items, true)
    expect(r.ids.length).toBe(2)
    expect(r.routed).toBe(2)
    const made = S().data!.links.filter((l) => r.ids.includes(l.id))
    expect(made.map((l) => [l.a, l.b, l.portA, l.portB])).toEqual([['ap1', 'sw', 'ether1', 'ether1'], ['ap2', 'sw', undefined, 'ether2']])
    expect(made.every((l) => l.route === 'straight')).toBe(true)
    expect(undoManager.undoStack.length).toBe(1)
    undoManager.undo()
    expect(snap()).toBe(before)
  })

  it('switch tanpa jumlah port: kabel tetap dibuat tanpa nomor port, satu undo, undo memulihkan', () => {
    seed()
    ydoc.transact(() => maps.devices.set('sw', feat({ id: 'sw', type: 'switch', level: 0 }, P(28, 2))), SEED)
    undoManager.clear()
    const before = snap(), n0 = S().data!.links.length
    const plan = planUplinks(S().data!, ['ap2', 'ap1'])
    expect(plan.items.map((i) => [i.a, i.b, i.portB])).toEqual([['ap1', 'sw', undefined], ['ap2', 'sw', undefined]])
    const r = commitUplinks(plan.items, false)
    expect(r.ids.length).toBe(2)
    expect(S().data!.links.length).toBe(n0 + 2)
    expect(undoManager.undoStack.length).toBe(1)
    undoManager.undo()
    expect(snap()).toBe(before)
  })

  it('ubah jenis dan isi port kabel terpilih: masing-masing satu undo', () => {
    seed()
    S().addLinks([{ a: 'ap1', b: 'sw', kind: 'utp' }, { a: 'ap2', b: 'sw', kind: 'utp' }])
    undoManager.clear()
    const ids = S().data!.links.map((l) => l.id)
    const before = snap()
    setLinksKind(ids, 'fiber')
    expect(S().data!.links.every((l) => l.kind === 'fiber')).toBe(true)
    expect(undoManager.undoStack.length).toBe(1)
    expect(fillLinkPorts(ids)).toBeGreaterThan(0)
    expect(undoManager.undoStack.length).toBe(2)
    undoManager.undo(); undoManager.undo()
    expect(snap()).toBe(before)
  })

  it('aksi cable-* terdaftar dan aktif sesuai pilihan', () => {
    seed()
    expect(cablingActions.every((a) => a.id.startsWith('cable-') && !a.keys)).toBe(true)
    const auto = cablingActions.find((a) => a.id === 'cable-autoconnect')!
    useEditor.setState({ selectedIds: ['ap3'] })
    expect(auto.enabled()).toBe(false)
    useEditor.setState({ selectedIds: ['ap1', 'ap3'] })
    expect(auto.enabled()).toBe(true)
    auto.run()
    expect(S().data!.links.some((l) => l.a === 'ap1' && l.b === 'sw')).toBe(true)
    expect(undoManager.undoStack.length).toBe(1)
    useEditor.setState({ selectedIds: [] })
  })
})

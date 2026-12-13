import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { getFloor, listBuildings, plan, recheck, validateMap, type Change, type Op } from '../server/mcpMap.ts'

// Op MCP baru dan perbaikan bug, langsung pada logika peta (tanpa server): gedung, lantai, tangga, hapus ruangan/gedung,
// geometri ruangan (ring sederhana, denah cekung), perangkat tidak menumpuk, dan nama/IP unik saat apply.
type Pt = [number, number]
const LNG = 107.6, LAT = -6.9
const mx = 111320 * Math.cos((LAT * Math.PI) / 180), my = 110574
const at = (x: number, y: number): Pt => [LNG + x / mx, LAT + y / my]

function baseDoc() {
  const doc = new Y.Doc()
  // gedung L (cekung): 0..40 x 0..10 ditambah 0..10 x 10..30
  const outline: Pt[] = [at(0, 0), at(40, 0), at(40, 10), at(10, 10), at(10, 30), at(0, 30)]
  doc.getMap('buildings').set('B1', { id: 'B1', name: 'Gedung L', center: at(20, 15), outline, zoom: 19, floors: [{ level: 0, name: 'Lantai 1' }] })
  const room = (id: string, name: string, pts: Pt[], kind = 'room') => doc.getMap('rooms').set(id, { type: 'Feature', properties: { id, building: 'B1', level: 0, kind, name }, geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] } })
  room('R1', 'Ruang A', [at(0, 0), at(10, 0), at(10, 10), at(0, 10)])
  room('R2', 'Ruang B', [at(20, 0), at(30, 0), at(30, 10), at(20, 10)])
  const dev = (id: string, name: string, p: Pt, ip: string) => doc.getMap('devices').set(id, { type: 'Feature', properties: { id, building: 'B1', level: 0, type: 'switch', name, ip, status: 'up', room: 'Ruang A' }, geometry: { type: 'Point', coordinates: p } })
  dev('SW-1', 'Switch 1', at(5, 5), '10.0.1.10')
  return doc
}
function commit(doc: Y.Doc, changes: Change[]) {
  doc.transact(() => { for (const c of changes) { const m = doc.getMap(c.kind); if (c.after === undefined) m.delete(c.key); else m.set(c.key, c.after) } })
}
const ok = (doc: Y.Doc, ops: Op[]) => {
  const r = plan(doc, ops)
  expect(r.errors).toEqual([])
  commit(doc, r.changes)
  return r
}
const errOf = (doc: Y.Doc, ops: Op[]) => {
  const r = plan(doc, ops)
  expect(r.ok).toBe(false)
  return JSON.stringify(r.errors)
}
const bld = (doc: Y.Doc, name: string) => listBuildings(doc).buildings.find((b) => b.name === name)!

describe('MCP: gedung, lantai, tangga', () => {
  it('add_building rect: ukuran dalam meter, lantai bernama, lalu ruangan dan perangkat dalam rencana yang sama', () => {
    const doc = baseDoc()
    const r = ok(doc, [
      { op: 'add_building', name: 'Demo Riset', rect: { center: at(100, 50), widthM: 40, depthM: 20 }, floors: 3, floorHeightM: 4 },
      { op: 'add_room', building: 'Demo Riset', level: 1, name: 'Lab', polygonM: [[0, 0], [10, 0], [10, 8], [0, 8]] },
      { op: 'add_device', name: 'AP Lab', type: 'ap', building: 'Demo Riset', level: 'Lantai 2', at: { room: 'Lab' } },
    ])
    expect(r.changes.map((c) => c.kind).sort()).toEqual(['buildings', 'devices', 'rooms'])
    const b = bld(doc, 'Demo Riset')
    expect(b.floors.map((f) => f.name)).toEqual(['Lantai 1', 'Lantai 2', 'Lantai 3'])
    expect(b.sizeM[0]).toBeCloseTo(40, 0)
    expect(b.sizeM[1]).toBeCloseTo(20, 0)
    const f = getFloor(doc, 'Demo Riset', 1)
    expect(f.devices[0]).toMatchObject({ name: 'AP Lab', room: 'Lab', ip: '10.0.2.10' })
    expect(f.devices[0].roomId).toBe(f.rooms[0].id)
    expect(validateMap(doc).ok).toBe(true)
  })

  it('ruangan polygonM yang pas di keempat tepi gedung rect diterima (pembulatan koordinat tidak membuatnya keluar)', () => {
    for (const [cx, cy, w, d] of [[100, 50, 36, 18], [137.3, -41.9, 24, 16], [-80.25, 12.7, 30, 20], [55.5, 77.7, 33.3, 17.7]]) {
      const doc = baseDoc()
      ok(doc, [{ op: 'add_building', name: 'Demo Tepi', rect: { center: at(cx, cy), widthM: w, depthM: d }, floors: 1 }])
      const rooms: Op[] = []
      for (let i = 0; i < 3; i++) for (const [y0, y1] of [[0, d / 3], [d / 3, (2 * d) / 3], [(2 * d) / 3, d]]) {
        const x0 = (i * w) / 3, x1 = ((i + 1) * w) / 3
        rooms.push({ op: 'add_room', building: 'Demo Tepi', level: 0, name: `R ${i} ${y0}`, polygonM: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] })
      }
      const r = ok(doc, rooms)
      expect(r.warnings).toEqual([])
      const f = getFloor(doc, 'Demo Tepi', 0)
      expect(f.rooms).toHaveLength(9)
      expect(validateMap(doc).errors).toEqual([])
    }
  })

  it('add_building rect diputar tetap berukuran sama', () => {
    const doc = baseDoc()
    ok(doc, [{ op: 'add_building', name: 'Miring', rect: { center: at(200, 200), widthM: 30, depthM: 10, rotationDeg: 30 }, floors: ['Dasar', 'Atas'] }])
    const f = getFloor(doc, 'Miring', 'Atas')
    const o = f.outline.localM
    const len = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1])
    expect(len(o[0], o[1])).toBeCloseTo(30, 1)
    expect(len(o[1], o[2])).toBeCloseTo(10, 1)
  })

  it('add_building ditolak: nama sama, menimpa gedung lain, denah bersilang, luas terlalu kecil', () => {
    const doc = baseDoc()
    expect(errOf(doc, [{ op: 'add_building', name: 'gedung l', rect: { center: at(300, 300), widthM: 10, depthM: 10 }, floors: 1 }])).toContain('sudah dipakai')
    expect(errOf(doc, [{ op: 'add_building', name: 'Tumpuk', rect: { center: at(5, 5), widthM: 10, depthM: 10 }, floors: 1 }])).toContain('menimpa gedung lain')
    expect(errOf(doc, [{ op: 'add_building', name: 'Dasi', outline: [at(300, 0), at(310, 10), at(310, 0), at(300, 10)], floors: 1 }])).toContain('saling silang')
    expect(errOf(doc, [{ op: 'add_building', name: 'Kecil', outline: [at(300, 0), at(301, 0), at(301, 1)], floors: 1 }])).toContain('terlalu kecil')
    expect(errOf(doc, [{ op: 'add_building', name: 'Dua', outline: [at(300, 0), at(310, 0), at(310, 10)], rect: { center: at(400, 0), widthM: 5, depthM: 5 }, floors: 1 }])).toContain('tepat satu')
  })

  it('add_floor menambah lantai di atas; nama lantai ganda ditolak', () => {
    const doc = baseDoc()
    ok(doc, [{ op: 'add_floor', building: 'Gedung L' }, { op: 'add_floor', building: 'Gedung L', name: 'Atap' }])
    expect(bld(doc, 'Gedung L').floors.map((f) => [f.level, f.name])).toEqual([[0, 'Lantai 1'], [1, 'Lantai 2'], [2, 'Atap']])
    expect(errOf(doc, [{ op: 'add_floor', building: 'Gedung L', name: 'atap' }])).toContain('sudah ada')
  })

  it('add_stair: satu salinan per lantai, id tangga sama; rename dan delete_room berlaku untuk semua salinan', () => {
    const doc = baseDoc()
    ok(doc, [{ op: 'add_building', name: 'T', rect: { center: at(100, 100), widthM: 20, depthM: 20 }, floors: 3 },
      { op: 'add_stair', building: 'T', fromLevel: 0, toLevel: 2, polygonM: [[0, 0], [3, 0], [3, 6], [0, 6]] }])
    const stairs = () => [...doc.getMap('rooms').values()].map((r) => (r as { properties: Record<string, unknown> }).properties).filter((p) => p.kind === 'stair')
    expect(stairs().map((p) => p.level).sort()).toEqual([0, 1, 2])
    expect(new Set(stairs().map((p) => p.stair)).size).toBe(1)
    expect(stairs()[0].name).toBe('Tangga Lantai 1 – Lantai 3')
    ok(doc, [{ op: 'rename', kind: 'room', ref: stairs()[0].id as string, name: 'Tangga Utama' }])
    expect(stairs().every((p) => p.name === 'Tangga Utama')).toBe(true)
    expect(errOf(doc, [{ op: 'add_room', building: 'T', level: 0, name: 'Tangga', kind: 'stair', polygonM: [[10, 10], [12, 10], [12, 12], [10, 12]] }])).toContain('add_stair')
    expect(errOf(doc, [{ op: 'add_stair', building: 'T', fromLevel: 2, toLevel: 1, polygonM: [[10, 10], [12, 10], [12, 12], [10, 12]] }])).toContain('fromLevel')
    expect(errOf(doc, [{ op: 'add_stair', building: 'T', fromLevel: 0, toLevel: 1, polygonM: [[1, 1], [4, 1], [4, 4], [1, 4]] }])).toContain('menimpa tangga')
    ok(doc, [{ op: 'delete_room', room: stairs()[1].id as string }])
    expect(stairs()).toEqual([])
  })

  it('move_stair: jejak baru di semua salinan, sifat tetap; dua tangga boleh bertukar tempat dalam satu rencana', () => {
    const doc = baseDoc()
    ok(doc, [{ op: 'add_building', name: 'T', rect: { center: at(100, 100), widthM: 20, depthM: 20 }, floors: 3 }])
    // dua potongan tangga bersebelahan seperti data GKT: lajur 4 × 3 m dan bordes landai 2 × 3 m, di lantai 0..2
    const bid = bld(doc, 'T').id, o: Pt = [90, 90]
    const put = (sid: string, name: string, x0: number, x1: number, extra: Record<string, unknown> = {}) => doc.transact(() => {
      for (const level of [0, 1, 2]) {
        const id = `${sid}-${level}`, pts = [at(o[0] + x0, o[1]), at(o[0] + x1, o[1]), at(o[0] + x1, o[1] + 3), at(o[0] + x0, o[1] + 3)]
        doc.getMap('rooms').set(id, { type: 'Feature', properties: { id, building: bid, level, kind: 'stair', name, stair: sid, ...extra }, geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] } })
      }
    })
    put('sL', 'Lajur', 0, 4)
    put('sB', 'Bordes', 4, 6, { ramp: true })
    const rooms = () => [...doc.getMap('rooms').values()] as { properties: Record<string, unknown>; geometry: { coordinates: Pt[][] } }[]
    const of = (name: string) => rooms().filter((r) => r.properties.name === name)
    const x0 = (name: string) => of(name).map((r) => Math.min(...r.geometry.coordinates[0].map((q) => q[0])))
    const before = x0('Lajur')[0]
    const r = ok(doc, [
      { op: 'move_stair', stair: 'sB-1', polygon: [at(90, 90), at(92, 90), at(92, 93), at(90, 93)] },
      { op: 'move_stair', stair: 'sL-0', polygon: [at(92, 90), at(96, 90), at(96, 93), at(92, 93)] },
    ])
    expect(r.changes.length).toBe(6)
    expect(new Set(x0('Bordes').map((x) => x.toFixed(9))).size).toBe(1)
    expect(x0('Bordes')[0]).toBeLessThan(x0('Lajur')[0])
    expect(x0('Lajur')[0]).toBeGreaterThan(before)
    expect(of('Bordes').every((b) => b.properties.ramp === true && b.properties.kind === 'stair')).toBe(true)
    expect(of('Lajur').map((b) => b.properties.level).sort()).toEqual([0, 1, 2])
    expect(errOf(doc, [{ op: 'move_stair', stair: 'R1', polygonM: [[0, 0], [2, 0], [2, 2], [0, 2]] }])).toContain('bukan tangga')
    expect(errOf(doc, [{ op: 'move_stair', stair: 'sL-2', polygon: [at(105, 105), at(130, 105), at(130, 108), at(105, 108)] }])).toContain('di luar denah')
  })
})

describe('MCP: geometri ruangan', () => {
  it('sisi ruangan yang lewat tepat di titik sudut cekung denah (selisih pembulatan < 1 mm) diterima, yang keluar tetap ditolak', () => {
    const doc = baseDoc()
    // sisi atas y ≈ 10 melewati sudut cekung (10, 10): kanan menempel tepi bawah, kiri masuk kaki atas gedung L
    ok(doc, [{ op: 'add_room', building: 'B1', level: 0, name: 'Pas Sudut', kind: 'corridor', polygonM: [[12, 2], [18, 2], [18, 10.0005], [12.5, 10.0005], [8, 10.0005], [8, 6]] }])
    expect(errOf(doc, [{ op: 'add_room', building: 'B1', level: 0, name: 'Keluar', kind: 'corridor', polygonM: [[22, 2], [28, 2], [28, 12], [22, 12]] }])).toMatch(/di luar|keluar/)
  })
  it('ruangan yang memotong lekuk gedung cekung ditolak walau semua sudutnya di dalam', () => {
    const doc = baseDoc()
    // sudut (2,8), (38,8), (38,9)... semua di dalam L, tapi sisi (8,28)->... memotong takik? pakai segitiga dari kaki bawah ke kaki atas
    const e = errOf(doc, [{ op: 'add_room', building: 'B1', level: 0, name: 'Lintas', polygonM: [[2, 2], [35, 2], [5, 28]] }])
    expect(e).toContain('keluar dari denah')
  })
  it('poligon bersilang (dasi) ditolak', () => {
    const doc = baseDoc()
    expect(errOf(doc, [{ op: 'add_room', building: 'B1', level: 0, name: 'Dasi', polygonM: [[11, 1], [19, 9], [19, 1], [11, 9]] }])).toContain('saling silang')
  })
  it('tumpang tindih tanpa sudut di dalam (bentuk plus) tetap diberi peringatan', () => {
    const doc = baseDoc()
    // ruang B = 20..30 x 0..10; ruangan baru 18..32 x 3..7: tidak ada sudut di dalam yang lain
    const r = plan(doc, [{ op: 'add_room', building: 'B1', level: 0, name: 'Silang', polygonM: [[18, 3], [32, 3], [32, 7], [18, 7]] }])
    expect(r.ok).toBe(true)
    expect(r.warnings.join()).toContain('tumpang tindih dengan Ruang B')
  })
})

describe('MCP: perangkat', () => {
  it('dua perangkat at.room tanpa titik tidak ditaruh di titik yang sama', () => {
    const doc = baseDoc()
    ok(doc, [
      { op: 'add_device', name: 'AP 1', type: 'ap', building: 'B1', level: 0, at: { room: 'Ruang B' } },
      { op: 'add_device', name: 'AP 2', type: 'ap', building: 'B1', level: 0, at: { room: 'Ruang B' } },
      { op: 'add_device', name: 'AP 3', type: 'ap', building: 'B1', level: 0, at: { room: 'Ruang B' } },
    ])
    const pts = getFloor(doc, 'B1', 0).devices.filter((d) => d.name.startsWith('AP')).map((d) => d.localM)
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])).toBeGreaterThan(1)
    expect(getFloor(doc, 'B1', 0).devices.filter((d) => d.name.startsWith('AP')).every((d) => d.room === 'Ruang B')).toBe(true)
  })
  it('ip kosong diisi otomatis; IP otomatis habis ditolak dengan pesan jelas', () => {
    const doc = baseDoc()
    ok(doc, [{ op: 'add_device', name: 'AP Kosong', type: 'ap', building: 'B1', level: 0, at: { room: 'Ruang B' }, ip: '  ' }])
    expect(getFloor(doc, 'B1', 0).devices.find((d) => d.name === 'AP Kosong')!.ip).toBe('10.0.1.11')
    doc.transact(() => { for (let h = 10; h <= 254; h++) doc.getMap('devices').set(`X-${h}`, { type: 'Feature', properties: { id: `X-${h}`, building: 'B1', level: 0, type: 'ap', name: `X ${h}`, ip: `10.0.1.${h}`, status: 'up', room: 'Ruang A' }, geometry: { type: 'Point', coordinates: at(5, 5) } }) })
    expect(errOf(doc, [{ op: 'add_device', name: 'AP Penuh', type: 'ap', building: 'B1', level: 0, at: { room: 'Ruang B' } }])).toContain('Isi ip sendiri')
  })
  it('dua rencana bersamaan dengan nama/IP sama: rencana kedua ditolak saat apply', () => {
    const doc = baseDoc()
    const a = plan(doc, [{ op: 'add_device', name: 'AP Kembar', type: 'ap', building: 'B1', level: 0, at: { room: 'Ruang B' } }])
    const b = plan(doc, [{ op: 'add_device', name: 'AP Kembar', type: 'ap', building: 'B1', level: 0, at: { room: 'Ruang A' } }])
    expect(a.ok && b.ok).toBe(true)
    commit(doc, a.changes)
    const rc = recheck(doc, b.changes)
    expect(rc.conflicts).toEqual([])
    expect(JSON.stringify(rc.errors)).toContain('sudah dipakai')
  })
  it('dua rencana bersamaan menambah gedung bernama sama: yang kedua ditolak saat apply', () => {
    const doc = baseDoc()
    const op: Op = { op: 'add_building', name: 'Kembar', rect: { center: at(500, 500), widthM: 10, depthM: 10 }, floors: 1 }
    const a = plan(doc, [op]), b = plan(doc, [{ ...op, rect: { center: at(700, 500), widthM: 10, depthM: 10 } } as Op])
    commit(doc, a.changes)
    expect(JSON.stringify(recheck(doc, b.changes).errors)).toContain('sudah dipakai')
  })
})

describe('MCP: hapus', () => {
  it('delete_room berperangkat ditolak; withDevices ikut menghapus perangkat dan kabelnya', () => {
    const doc = baseDoc()
    ok(doc, [{ op: 'add_device', name: 'AP B', type: 'ap', building: 'B1', level: 0, at: { room: 'Ruang B' } }, { op: 'add_link', a: 'AP B', b: 'Switch 1', kind: 'utp' }])
    expect(errOf(doc, [{ op: 'delete_room', room: 'Ruang B' }])).toContain('masih berisi 1 perangkat')
    ok(doc, [{ op: 'delete_room', room: 'Ruang B', withDevices: true }])
    expect(doc.getMap('links').size).toBe(0)
    expect(getFloor(doc, 'B1', 0).devices.map((d) => d.name)).toEqual(['Switch 1'])
    expect(validateMap(doc).ok).toBe(true)
  })
  it('update_room mengubah kode/pemakaian; set kosong ditolak', () => {
    const doc = baseDoc()
    ok(doc, [{ op: 'update_room', room: 'Ruang A', set: { code: 'A.01', use: 'Lab', capacity: 30 } }])
    expect(getFloor(doc, 'B1', 0).rooms.find((r) => r.name === 'Ruang A')).toMatchObject({ code: 'A.01', use: 'Lab' })
    expect(errOf(doc, [{ op: 'update_room', room: 'Ruang A', set: {} }])).toContain('set kosong')
  })
  it('delete_building berisi ditolak; withContents menghapus semuanya tanpa sisa rujukan', () => {
    const doc = baseDoc()
    ok(doc, [{ op: 'add_device', name: 'AP B', type: 'ap', building: 'B1', level: 0, at: { room: 'Ruang B' } }, { op: 'add_link', a: 'AP B', b: 'Switch 1', kind: 'utp' }])
    doc.getMap('doors').set('D1', { type: 'Feature', properties: { id: 'D1', building: 'B1', level: 0, room: 'R1', width: 0.9 }, geometry: { type: 'LineString', coordinates: [at(10, 2), at(10, 3)] } })
    expect(errOf(doc, [{ op: 'delete_building', building: 'Gedung L' }])).toContain('withContents')
    ok(doc, [{ op: 'delete_building', building: 'Gedung L', withContents: true }])
    for (const k of ['buildings', 'rooms', 'devices', 'links', 'doors']) expect(doc.getMap(k).size).toBe(0)
  })
  it('rename gedung ke nama gedung lain ditolak', () => {
    const doc = baseDoc()
    ok(doc, [{ op: 'add_building', name: 'Kedua', rect: { center: at(500, 500), widthM: 10, depthM: 10 }, floors: 1 }])
    expect(errOf(doc, [{ op: 'rename', kind: 'building', ref: 'Kedua', name: 'GEDUNG L' }])).toContain('sudah dipakai')
  })
})

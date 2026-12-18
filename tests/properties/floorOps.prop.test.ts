import { stubGlobal } from '../helpers/jestCompat'
import fc from 'fast-check'
import { isIPv4 } from '../../src/checks'
import { freeIp, roomAt } from '../../src/dataUtil'
import { fitsBuilding, floorShape, inBuilding, inRing, mPerDeg, open, pointInRing, rectRing, type Pt } from '../../src/geo'
import { needsStairMigration, stairIndex } from '../../src/stairs'
import { closeRing } from './_arb'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../../src/dataStore')
const { maps, provider, redo, undo, undoManager, ydoc } = require('../../src/collab')
const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
const BIG = rectRing(P(0, 0), P(30, 30))

const put = (items: { id: string; v: unknown }[], mp: Map<string, unknown>) => {
  mp.clear()
  items.forEach((i) => mp.set(i.id, i.v))
}

function seedFloorOps(floors: { level: number; name: string; outline?: Pt[] }[] = [{ level: 0, name: 'L1' }]) {
  ydoc.transact(() => {
    put([{ id: 'b1', v: { id: 'b1', name: 'G', center: P(15, 15), outline: BIG, zoom: 19, floors } }], maps.buildings as never)
    put([], maps.rooms as never)
    put([], maps.devices as never)
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
  undoManager.clear()
}

provider.synced = true
provider.disconnect()
beforeAll(async () => {
  seedFloorOps()
  await useDataStore.getState().load()
})

const S = () => useDataStore.getState()
const D = () => S().data!
const B = () => D().buildings.find((b) => b.id === 'b1')!

// Model ringan untuk model-based testing operasi lantai
interface Model {
  floorCount: number
  roomBoxes: { level: number; x0: number; y0: number; x1: number; y1: number }[]
  devPts: { level: number; x: number; y: number }[]
}

const checkInvariants = () => {
  const b = B()
  const levels = b.floors.map((f) => f.level)
  const expected = Array.from({ length: b.floors.length }, (_, i) => i)
  expect(levels).toEqual(expected) // unik & berurutan 0..n-1
  const lvSet = new Set(levels)

  for (const f of b.floors) {
    if (f.outline) {
      expect(f.outline.length).toBeGreaterThanOrEqual(3)
      for (const p of f.outline) expect(inRing(p as Pt, b.outline as Pt[])).toBe(true)
    }
  }
  for (const r of D().rooms.features) {
    if (r.properties.building !== 'b1') continue
    expect(lvSet.has(r.properties.level)).toBe(true)
    expect(fitsBuilding(open(r.geometry.coordinates[0]), floorShape(b, r.properties.level))).toBe(true)
  }
  for (const dv of D().devices.features) {
    if (dv.properties.building !== 'b1') continue
    expect(lvSet.has(dv.properties.level)).toBe(true)
    expect(inBuilding(dv.geometry.coordinates as Pt, floorShape(b, dv.properties.level))).toBe(true)
  }
  for (const dr of D().doors.features) {
    if (dr.properties.building !== 'b1') continue
    expect(lvSet.has(dr.properties.level)).toBe(true)
    expect(D().rooms.features.some((r) => r.properties.id === dr.properties.room)).toBe(true)
  }
  const devIds = new Set(D().devices.features.map((f) => f.properties.id))
  for (const l of D().links) {
    expect(devIds.has(l.a)).toBe(true)
    expect(devIds.has(l.b)).toBe(true)
  }
}

class AddFloorCmd implements fc.Command<Model, typeof useDataStore> {
  constructor(readonly copyIdx: number | undefined, readonly shapeIdx: number | undefined) {}
  check = (m: Readonly<Model>) => m.floorCount < 6
  run(m: Model) {
    const copyLv = this.copyIdx === undefined ? undefined : this.copyIdx % m.floorCount
    const shapeLv = this.shapeIdx === undefined ? undefined : this.shapeIdx % m.floorCount
    // Bila menyalin isi ruangan sekaligus bentuk, pakai sumber yang sama agar ruangan tetap muat di bentuk lantai baru
    const actualShape = copyLv !== undefined ? copyLv : shapeLv
    const lv = S().addFloor('b1', `L${m.floorCount + 1}`, copyLv, undefined, actualShape)
    expect(lv).toBe(m.floorCount)
    m.floorCount++
    checkInvariants()
  }
  toString = () => `addFloor(${this.copyIdx}, ${this.shapeIdx})`
}

class RemoveFloorCmd implements fc.Command<Model, typeof useDataStore> {
  constructor(readonly idx: number) {}
  check = (m: Readonly<Model>) => m.floorCount > 1
  run(m: Model) {
    const lv = this.idx % m.floorCount
    S().removeFloor('b1', lv)
    m.floorCount--
    checkInvariants()
  }
  toString = () => `removeFloor(${this.idx})`
}

class SwapFloorsCmd implements fc.Command<Model, typeof useDataStore> {
  constructor(readonly a: number, readonly b: number) {}
  check = (m: Readonly<Model>) => m.floorCount >= 2
  run(m: Model) {
    const la = this.a % m.floorCount
    const lb = this.b % m.floorCount
    S().swapFloors('b1', la, lb)
    checkInvariants()
  }
  toString = () => `swapFloors(${this.a}, ${this.b})`
}

class MergeFloorsCmd implements fc.Command<Model, typeof useDataStore> {
  constructor(readonly a: number, readonly b: number) {}
  check = (m: Readonly<Model>) => m.floorCount >= 2
  run(m: Model) {
    const la = this.a % m.floorCount
    const lb = this.b % m.floorCount
    if (la === lb) return
    const res = S().mergeFloors('b1', [la, lb])
    expect(res).toBe(Math.min(la, lb))
    m.floorCount--
    checkInvariants()
  }
  toString = () => `mergeFloors(${this.a}, ${this.b})`
}

class SetFloorOutlineCmd implements fc.Command<Model, typeof useDataStore> {
  constructor(readonly idx: number, readonly reset: boolean, readonly pad: number) {}
  check = () => true
  run(m: Model) {
    const lv = this.idx % m.floorCount
    if (this.reset) {
      expect(S().setFloorOutline('b1', lv, null)).toBe(true)
    } else {
      const cand = rectRing(P(this.pad, this.pad), P(30 - this.pad, 30 - this.pad))
      const ok = S().setFloorOutline('b1', lv, cand)
      // Verifikasi kesesuaian keputusan menerima/menolak dengan isi lantai
      const fitsAll = D().rooms.features
        .filter((f) => f.properties.building === 'b1' && f.properties.level === lv)
        .every((f) => fitsBuilding(open(f.geometry.coordinates[0]), { outline: cand }))
        && D().devices.features
          .filter((f) => f.properties.building === 'b1' && f.properties.level === lv)
          .every((f) => inBuilding(f.geometry.coordinates as Pt, { outline: cand }))
      expect(ok).toBe(fitsAll)
    }
    checkInvariants()
  }
  toString = () => `setFloorOutline(${this.idx}, ${this.reset}, ${this.pad})`
}

class AddRoomCmd implements fc.Command<Model, typeof useDataStore> {
  constructor(readonly idx: number, readonly x0: number, readonly y0: number) {}
  check = () => true
  run(m: Model) {
    const lv = this.idx % m.floorCount
    const pts = rectRing(P(this.x0, this.y0), P(this.x0 + 4, this.y0 + 4))
    const ids = S().addRooms('b1', lv, [{ pts }])
    const shouldFit = fitsBuilding(pts, floorShape(B(), lv))
    expect(ids.length).toBe(shouldFit ? 1 : 0)
    if (ids.length) {
      m.roomBoxes.push({ level: lv, x0: this.x0, y0: this.y0, x1: this.x0 + 4, y1: this.y0 + 4 })
      S().addDoor('b1', lv, ids[0], P(this.x0 + 2, this.y0), 0.9)
    }
    checkInvariants()
  }
  toString = () => `addRoom(${this.idx}, ${this.x0}, ${this.y0})`
}

class AddDeviceAndLinkCmd implements fc.Command<Model, typeof useDataStore> {
  constructor(readonly idx: number, readonly x: number, readonly y: number) {}
  check = () => true
  run(m: Model) {
    const lv = this.idx % m.floorCount
    const pt = P(this.x, this.y)
    const ids = S().addDevices('b1', lv, [{ type: 'switch', pt }])
    const shouldFit = inBuilding(pt, floorShape(B(), lv))
    expect(ids.length).toBe(shouldFit ? 1 : 0)
    if (ids.length) {
      m.devPts.push({ level: lv, x: this.x, y: this.y })
      const allDevs = D().devices.features
      if (allDevs.length >= 2) {
        S().addLink(allDevs[0].properties.id, ids[0], 'utp')
      }
    }
    checkInvariants()
  }
  toString = () => `addDevLink(${this.idx}, ${this.x}, ${this.y})`
}

describe('properti floorOps & dataStore (src/dataStore.ts, src/dataUtil.ts, src/collab.ts)', () => {
  it('freeIp selalu valid IPv4, bebas bentrok, dan tercatat di used (commit 7ec1617)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10 }),
        fc.array(fc.integer({ min: 10, max: 253 }), { maxLength: 60 }),
        (level, usedHosts) => {
          const used = new Set(usedHosts.map((h) => `10.0.${level + 1}.${h}`))
          const before = new Set(used)
          const ip = freeIp(used, level)
          expect(isIPv4(ip)).toBe(true)
          expect(before.has(ip)).toBe(false)
          expect(used.has(ip)).toBe(true)
        },
      ),
      { numRuns: 150 },
    )
  })

  it('roomAt mengutamakan room daripada corridor yang tumpang-tindih (commit c0a3c53)', () => {
    fc.assert(
      fc.property(fc.double({ min: 1, max: 9, noNaN: true }), fc.double({ min: 1, max: 9, noNaN: true }), (x, y) => {
        const ring = closeRing(rectRing(P(0, 0), P(10, 10)))
        const rooms = [
          { type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: [ring] }, properties: { id: 'c1', building: 'b1', level: 0, kind: 'corridor' as const, name: 'Koridor' } },
          { type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: [ring] }, properties: { id: 'r1', building: 'b1', level: 0, kind: 'room' as const, name: 'Lab' } },
        ]
        expect(roomAt(rooms, 'b1', 0, P(x, y))).toBe('Lab')
      }),
      { numRuns: 80 },
    )
  })

  it('moveDevices & setPts bersifat all-or-nothing terhadap batas Floor.outline & ruangan terkunci (commit eaae6b8, 13238b7)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 11, max: 28, noNaN: true }),
        fc.double({ min: 11, max: 28, noNaN: true }),
        (outX, outY) => {
          seedFloorOps([{ level: 0, name: 'L1', outline: rectRing(P(0, 0), P(10, 10)) }])
          const [d1, d2] = S().addDevices('b1', 0, [{ type: 'switch', pt: P(2, 2) }, { type: 'ap', pt: P(4, 4) }])
          const beforeDevs = JSON.stringify(D().devices)
          expect(S().moveDevices([[d1, P(3, 3)], [d2, P(outX, outY)]])).toBe(false)
          expect(JSON.stringify(D().devices)).toBe(beforeDevs)

          const [r1, r2] = S().addRooms('b1', 0, [
            { pts: rectRing(P(1, 1), P(3, 3)) },
            { pts: rectRing(P(5, 5), P(7, 7)) },
          ])
          S().updateRoom(r1, { locked: true })
          const beforeRooms = JSON.stringify(D().rooms)
          S().setPts([[r1, rectRing(P(1, 2), P(3, 4))], [r2, rectRing(P(5, 6), P(7, 8))]])
          expect(JSON.stringify(D().rooms)).toBe(beforeRooms)
        },
      ),
      { numRuns: 40 },
    )
  })

  it('model-based testing (fc.commands): barisan operasi lantai acak menjaga semua invarian struktur & Floor.outline (commit 13238b7, 2d65216)', () => {
    const cmds = [
      fc.tuple(fc.option(fc.integer({ min: 0, max: 5 }), { nil: undefined }), fc.option(fc.integer({ min: 0, max: 5 }), { nil: undefined })).map(([c, s]) => new AddFloorCmd(c, s)),
      fc.integer({ min: 0, max: 5 }).map((i) => new RemoveFloorCmd(i)),
      fc.tuple(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 0, max: 5 })).map(([a, b]) => new SwapFloorsCmd(a, b)),
      fc.tuple(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 0, max: 5 })).map(([a, b]) => new MergeFloorsCmd(a, b)),
      fc.tuple(fc.integer({ min: 0, max: 5 }), fc.boolean(), fc.integer({ min: 1, max: 10 })).map(([i, rst, pad]) => new SetFloorOutlineCmd(i, rst, pad)),
      fc.tuple(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 1, max: 24 }), fc.integer({ min: 1, max: 24 })).map(([i, x, y]) => new AddRoomCmd(i, x, y)),
      fc.tuple(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 1, max: 28 }), fc.integer({ min: 1, max: 28 })).map(([i, x, y]) => new AddDeviceAndLinkCmd(i, x, y)),
    ]

    fc.assert(
      fc.property(fc.commands(cmds, { maxCommands: 15 }), (seq) => {
        seedFloorOps([{ level: 0, name: 'L1' }])
        const model: Model = { floorCount: 1, roomBoxes: [], devPts: [] }
        fc.modelRun(() => ({ model, real: useDataStore }), seq)
      }),
      { numRuns: 50 },
    )
  })

  it('undoManager.undo() dan redo() mengembalikan snapshot terstruktur identik pada edit tunggal berjarak stopCapturing()', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 1, max: 20 }),
        (x, y) => {
          seedFloorOps([{ level: 0, name: 'L1' }])
          const snap = () => JSON.stringify({ b: D().buildings, r: D().rooms, d: D().devices, l: D().links, dr: D().doors })
          const s0 = snap()
          undoManager.stopCapturing()
          S().addRooms('b1', 0, [{ pts: rectRing(P(x, y), P(x + 3, y + 3)) }])
          const s1 = snap()
          expect(s1).not.toBe(s0)
          undo()
          expect(snap()).toBe(s0)
          redo()
          expect(snap()).toBe(s1)
        },
      ),
      { numRuns: 40 },
    )
  })

  // BUG NYATA #1 di src/dataStore.ts:304-321:
  // addFloor dengan `at` di antara rentang tangga [lo, hi] menaikkan salinan atas sebesar +1 tanpa menambah salinan di lantai sisipan `at`.
  // Contoh balasan minimal: lantai [0, 1], tangga di [0, 1], lalu addFloor('b1', 'Sisipan', undefined, 1) -> salinan tangga menjadi [0, 2], melompati lantai 1!
  it('REGRESI: addFloor(at) di tengah rentang tangga menyebabkan tangga melompati lantai sisipan', () => {
    seedFloorOps([{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }])
    S().addStair('b1', 0, 1, { pts: rectRing(P(2, 2), P(5, 4)) })
    S().addFloor('b1', 'Sisipan', undefined, 1)
    const segs = [...stairIndex(D().rooms.features).values()][0]
    const levels = segs.map((f) => f.properties.level)
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i] - levels[i - 1]).toBe(1)
    }
  })

  // BUG NYATA #2 di src/dataStore.ts:326-337:
  // swapFloors(bid, a, b) menukar level semua ruangan termasuk satu ujung tangga tanpa memperluas/menyesuaikan rentang lantai tangga.
  // Contoh balasan minimal: lantai [0, 1, 2], tangga di [0, 1], lalu swapFloors('b1', 1, 2) -> salinan tangga menjadi [0, 2], melompati lantai 1!
  it('REGRESI: swapFloors memindahkan salinan tangga sehingga tangga melompati lantai tengah', () => {
    seedFloorOps([{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }, { level: 2, name: 'L3' }])
    S().addStair('b1', 0, 1, { pts: rectRing(P(2, 2), P(5, 4)) })
    S().swapFloors('b1', 1, 2)
    const segs = [...stairIndex(D().rooms.features).values()][0]
    const levels = segs.map((f) => f.properties.level)
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i] - levels[i - 1]).toBe(1)
    }
  })

  // BUG NYATA #3 di src/dataStore.ts:404-424:
  // mergeFloors tidak menduplikasi-hapus salinan tangga yang jatuh ke target level yang sama.
  // Contoh balasan minimal: lantai [0, 1], tangga di [0, 1], lalu mergeFloors('b1', [0, 1]) -> ada 2 poligon tangga dengan `stair` ID sama di level 0!
  it('REGRESI: mergeFloors pada lantai bertangga menyisakan dua salinan tangga bertumpuk di level yang sama', () => {
    seedFloorOps([{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }])
    S().addStair('b1', 0, 1, { pts: rectRing(P(2, 2), P(5, 4)) })
    S().mergeFloors('b1', [0, 1])
    const segs = [...stairIndex(D().rooms.features).values()][0]
    const levels = segs.map((f) => f.properties.level)
    expect(new Set(levels).size).toBe(levels.length)
  })

  // BUG NYATA #4 di src/dataStore.ts:343-357:
  // removeFloor tidak menolak penghapusan bila gedung hanya memiliki 1 lantai (menghasilkan floors: [] yang melanggar server/validate.ts:49).
  // Contoh balasan minimal: gedung dengan floors = [{ level: 0, name: 'L1' }], removeFloor('b1', 0) -> B().floors.length === 0!
  it('REGRESI: removeFloor harus menjaga minimal 1 lantai pada gedung', () => {
    seedFloorOps([{ level: 0, name: 'L1' }])
    S().removeFloor('b1', 0)
    expect(B().floors.length).toBeGreaterThanOrEqual(1)
  })

  // BUG NYATA #5 di src/dataStore.ts:426-448 & 359-371:
  // (a) mergeBuildings(target, others) mempertahankan Floor.outline target tanpa memeriksa/menggabungkan ruangan dari `others` yang berada di luar Floor.outline target.
  // Contoh balasan minimal: b1 punya outline [0..20] dan floors[0].outline [0..10], b2 punya outline [20..30] tanpa Floor.outline + ruangan di [22..26] pada level 0.
  // Setelah mergeBuildings('b1', ['b2']), ruangan dari b2 tetap di level 0 tetapi berada di luar floorShape(b1, 0)!
  it('REGRESI: mergeBuildings menjaga ruangan gedung lain tetap di dalam floorShape lantai hasil', () => {
    ydoc.transact(() => {
      put([
        { id: 'b1', v: { id: 'b1', name: 'G1', center: P(10, 10), outline: rectRing(P(0, 0), P(20, 20)), zoom: 19, floors: [{ level: 0, name: 'L1', outline: rectRing(P(0, 0), P(10, 10)) }] } },
        { id: 'b2', v: { id: 'b2', name: 'G2', center: P(25, 5), outline: rectRing(P(20, 0), P(30, 20)), zoom: 19, floors: [{ level: 0, name: 'L1' }] } },
      ], maps.buildings as never)
      put([
        { id: 'rB', v: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [closeRing(rectRing(P(22, 2), P(26, 6)))] }, properties: { id: 'rB', building: 'b2', level: 0, kind: 'room', name: 'RB' } } },
      ], maps.rooms as never)
      put([], maps.devices as never)
      ;(maps.links as never as Map<string, unknown>).clear()
      ;(maps.doors as never as Map<string, unknown>).clear()
    }, 'seed')

    expect(S().mergeBuildings('b1', ['b2'])).toBe(true)
    const b1 = B()
    const rB = D().rooms.features.find((f) => f.properties.id === 'rB')!
    expect(fitsBuilding(open(rB.geometry.coordinates[0]), floorShape(b1, rB.properties.level))).toBe(true)
  })

  it('ruangan locked tidak termutasi oleh updateRoom, renameMany, atau removeItems; setOutline hormati Floor.outline; importAll normalisasi (commit eaae6b8, 81d712c, 13238b7)', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 15 }), (newName) => {
        seedFloorOps([{ level: 0, name: 'L1', outline: rectRing(P(0, 0), P(15, 15)) }])
        const [rId] = S().addRooms('b1', 0, [{ pts: rectRing(P(2, 2), P(6, 6)), name: 'Asal' }])
        S().updateRoom(rId, { locked: true })

        S().updateRoom(rId, { name: newName })
        S().renameMany([{ id: rId, field: 'name', value: newName }])
        S().removeItems([rId])

        const r = D().rooms.features.find((f) => f.properties.id === rId)
        expect(r).toBeDefined()
        expect(r!.properties.name).toBe('Asal')

        // setOutline mengecil di bawah Floor.outline ditolak
        expect(S().setOutline('b1', rectRing(P(0, 0), P(10, 10)))).toBe(false)
      }),
      { numRuns: 40 },
    )

    // importAll melengkapi outline gedung & memigrasi tangga lama
    seedFloorOps()
    S().importAll({
      buildings: [{ id: 'b-old', name: 'Lama', center: P(5, 5), zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }] } as never],
      rooms: {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [closeRing(rectRing(P(1, 1), P(4, 3)))] },
          properties: { id: 'old-s', building: 'b-old', level: 0, kind: 'stair', name: '', toLevel: 1 } as never,
        }],
      },
      devices: { type: 'FeatureCollection', features: [] },
      links: [],
      doors: { type: 'FeatureCollection', features: [] },
    })
    expect(D().buildings[0].outline.length).toBeGreaterThanOrEqual(4)
    expect(needsStairMigration(D().rooms.features)).toBe(false)
  })

  // Invarian 1 + importAll: server menolak gedung dengan level bukan 0..n-1 (0c9cf14) → berkas impor berlubang/acak harus dirapatkan di klien,
  // dengan isi lantai ikut dipetakan (urutan lantai dipertahankan) agar tidak ada ruangan/perangkat yatim
  it('properti: importAll merapatkan level lantai ke 0..n-1 dan memetakan ruangan & perangkat ke lantai yang sama', () => {
    fc.assert(fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 30 }), { minLength: 1, maxLength: 6 }), (lvls) => {
      seedFloorOps()
      const shuffled = [...lvls].reverse()
      S().importAll({
        buildings: [{ id: 'b-imp', name: 'Impor', center: P(5, 5), zoom: 19, floors: shuffled.map((l) => ({ level: l, name: `F${l}` })) } as never],
        rooms: { type: 'FeatureCollection', features: lvls.map((l) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [closeRing(rectRing(P(1, 1), P(4, 3)))] }, properties: { id: `r${l}`, building: 'b-imp', level: l, kind: 'room', name: `R${l}` } as never })) },
        devices: { type: 'FeatureCollection', features: lvls.map((l) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: P(2, 2) }, properties: { id: `d${l}`, building: 'b-imp', level: l, type: 'ap', name: `A${l}`, ip: '', status: 'up' } as never })) },
        links: [],
        doors: { type: 'FeatureCollection', features: [] },
      })
      const b = D().buildings.find((x) => x.id === 'b-imp')!
      expect(b.floors.map((f) => f.level)).toEqual(lvls.map((_, i) => i))
      const sorted = [...lvls].sort((x, y) => x - y)
      for (const l of lvls) {
        const want = sorted.indexOf(l)
        expect(b.floors[want].name).toBe(`F${l}`)
        expect(D().rooms.features.find((f) => f.properties.id === `r${l}`)?.properties.level).toBe(want)
        expect(D().devices.features.find((f) => f.properties.id === `d${l}`)?.properties.level).toBe(want)
      }
    }), { numRuns: 300 })
  })

  // BUG NYATA #6 di src/dataStore.ts:622:
  // setFloorOutline hanya memeriksa semua titik sudut berada di dalam b.outline (pts.every(p => inRing(p, b.outline))),
  // tidak memeriksa apakah sisi poligon Floor.outline memotong ke luar gedung non-konveks (bentuk L).
  // Contoh balasan minimal: b.outline = L-shape (0..20 x 0..20 tanpa kuadran 10..20 x 10..20),
  // pts = segitiga [P(2,2), P(18,8), P(8,18)] -> semua sudut di dalam L, titik tengah sisi miring P(13,13) di luar gedung!
  it('REGRESI: setFloorOutline pada gedung bentuk-L menerima poligon yang sisinya keluar dari denah gedung', () => {
    const lOutline: Pt[] = [P(0, 0), P(20, 0), P(20, 10), P(10, 10), P(10, 20), P(0, 20)]
    ydoc.transact(() => {
      put([{ id: 'b1', v: { id: 'b1', name: 'L', center: P(10, 10), outline: lOutline, zoom: 19, floors: [{ level: 0, name: 'L1' }] } }], maps.buildings as never)
      put([], maps.rooms as never)
      put([], maps.devices as never)
      ;(maps.links as never as Map<string, unknown>).clear()
      ;(maps.doors as never as Map<string, unknown>).clear()
    }, 'seed')

    const tri: Pt[] = [P(2, 2), P(18, 8), P(8, 18)]
    const accepted = S().setFloorOutline('b1', 0, tri)
    if (accepted) {
      // Titik tengah sisi miring harus berada di dalam denah gedung
      expect(pointInRing(P(13, 13), lOutline)).toBe(true)
    }
  })

  // BUG NYATA #7 di src/dataStore.ts:298-322:
  // addFloor(bid, name, copyLevel, at, shapeFrom) mengizinkan menyalin ruangan dari lantai `copyLevel` (berdenah besar)
  // ke lantai baru yang memakai bentuk `shapeFrom` lebih kecil tanpa mengecek apakah ruangan salinan muat di floorShape baru.
  // Contoh balasan minimal: L0 ikut gedung (0..30) berisi ruangan di (18..24), L1 punya outline (0..10),
  // addFloor('b1', 'L3', 0, undefined, 1) -> ruangan (18..24) disalin ke L3 yang ber-outline (0..10)!
  it('REGRESI: addFloor(copyLevel, shapeFrom) menyalin ruangan keluar dari Floor.outline lantai baru', () => {
    seedFloorOps([
      { level: 0, name: 'L1' },
      { level: 1, name: 'L2', outline: rectRing(P(0, 0), P(10, 10)) },
    ])
    S().addRooms('b1', 0, [{ pts: rectRing(P(18, 18), P(24, 24)) }])
    const lv = S().addFloor('b1', 'L3', 0, undefined, 1)
    checkInvariants()
    expect(lv).toBe(2)
  })
})

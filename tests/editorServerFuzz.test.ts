import { describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { attachValidator } from '../server/validate.ts'
import { rectRing, type Pt } from '../src/geo'

// Invarian editor peta: setiap aksi editor (useDataStore) menghasilkan data yang DITERIMA validator server.
// Kalau validator server menolak, perubahan pengguna dibatalkan diam-diam di semua klien (dan muncul di log "menolak ... perubahan").
// Uji ini menjalankan urutan aksi acak tapi realistis (seed tetap, bisa diulang) terhadap Y.Doc aplikasi yang disinkronkan
// ke Y.Doc "server" dengan validator asli, lalu memeriksa tidak ada satu pun penolakan.
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../src/dataStore')
const { maps, ydoc, provider, undo, redo, undoManager, me } = await import('../src/collab')
provider.synced = true
provider.disconnect()

const LNG = 110.43, LAT = -7.05
const mx = 111320 * Math.cos((LAT * Math.PI) / 180), my = 110574
const at = (x: number, y: number): Pt => [LNG + x / mx, LAT + y / my]
const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => rectRing(at(x0, y0), at(x1, y1))
const S = () => useDataStore.getState()

// server: Y.Doc kedua dengan validator asli; update klien masuk dengan origin 'klien' (editor), balasan server kembali ke klien
const srv = new Y.Doc()
const rejects: string[] = []
// nama sesi = me.name klien, seperti aplikasi asli (me.name diisi dari /api/me), jadi server tidak menulis ulang penulis pin
me.name = 'Penguji'
attachValidator(srv as never, (o) => (o === 'klien' ? { name: me.name, role: 'editor', username: 'uji' } : null), (s) => rejects.push(s))
ydoc.on('update', (u: Uint8Array, origin: unknown) => { if (origin !== 'srv') Y.applyUpdate(srv, u, 'klien') })
srv.on('update', (u: Uint8Array, origin: unknown) => { if (origin !== 'klien') Y.applyUpdate(ydoc, u, 'srv') })
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)) }

function seed() {
  ydoc.transact(() => {
    for (const k of ['buildings', 'rooms', 'devices', 'links', 'doors', 'pins', 'views'] as const) (maps[k] as never as Map<string, unknown>).clear()
    maps.buildings.set('b1', { id: 'b1', name: 'Gedung A', center: at(20, 10), outline: box(0, 0, 40, 20), zoom: 19, floors: [{ level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }, { level: 2, name: 'Lantai 3' }] } as never)
    maps.buildings.set('b2', { id: 'b2', name: 'Gedung B', center: at(80, 10), outline: box(60, 0, 100, 20), zoom: 19, floors: [{ level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }] } as never)
  }, 'seed-uji')
}

// RNG deterministik (mulberry32)
function rng(seedN: number) {
  let a = seedN >>> 0
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  return { f: next, i: (n: number) => Math.floor(next() * n), pick: <T,>(xs: T[]): T | undefined => (xs.length ? xs[Math.floor(next() * xs.length)] : undefined) }
}

type Act = [string, () => unknown]
function actions(r: ReturnType<typeof rng>): Act[] {
  const d = () => S().data!
  const bld = () => r.pick(d().buildings)
  const origin = (bid: string) => (bid === 'b1' ? 0 : 60)
  const lvl = (bid: string) => r.pick(d().buildings.find((b) => b.id === bid)?.floors.map((f) => f.level) ?? []) ?? 0
  const rooms = (kind?: string) => d().rooms.features.filter((f) => !kind || f.properties.kind === kind)
  const devs = () => d().devices.features
  const cell = (bid: string) => { const x = origin(bid) + r.i(8) * 5, y = r.i(4) * 5, w = 5 * (1 + r.i(2)), h = 5 * (1 + r.i(2)); return [x, y, Math.min(x + w, origin(bid) + 40), Math.min(y + h, 20)] as const }
  const inside = (f: { geometry: { coordinates: number[][][] } }): Pt => { const ring = f.geometry.coordinates[0]; const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2 + (r.f() - 0.5) * 1e-6, (Math.min(...ys) + Math.max(...ys)) / 2 + (r.f() - 0.5) * 1e-6] }
  const names = ['Lab', 'Ruang Dosen', '  ', '', 'R'.repeat(220), 'Gudang "A"', 'Ruang <b>', 'Kelas 1']
  return [
    ['addRooms', () => { const b = bld(); if (!b) return; const [x0, y0, x1, y1] = cell(b.id); return S().addRooms(b.id, lvl(b.id), [{ pts: box(x0, y0, x1, y1), name: r.pick(names), kind: r.pick(['room', 'corridor', 'void'] as const) }]) }],
    ['addStair', () => { const b = bld(); if (!b || b.floors.length < 2) return; const [x0, y0] = cell(b.id); const lo = r.i(b.floors.length - 1); return S().addStair(b.id, lo, lo + 1 + r.i(b.floors.length - 1 - lo), { pts: box(x0, y0, x0 + 4, y0 + 4), shape: r.pick(['straight', 'landing', 'u'] as const) }) }],
    ['setStairRange', () => { const s = r.pick(rooms('stair')); if (!s?.properties.stair) return; const b = d().buildings.find((x) => x.id === s.properties.building)!; const lo = r.i(b.floors.length), hi = r.i(b.floors.length); S().setStairRange(s.properties.stair, Math.min(lo, hi), Math.max(lo, hi)) }],
    ['addDevices', () => { const f = r.pick(rooms().filter((x) => x.properties.kind === 'room' || x.properties.kind === 'corridor')); if (!f) return; return S().addDevices(f.properties.building, f.properties.level, [{ type: r.pick(['router', 'switch', 'ap', 'server'] as const)!, pt: inside(f), ip: r.pick(['', '10.0.0.1', '10.0.0.' + r.i(255), 'bukan ip', ' 10.1.1.1 ']), room: f.properties.name }]) }],
    ['addLink', () => { const a = r.pick(devs()), b = r.pick(devs()); if (!a || !b) return; return S().addLink(a.properties.id, b.properties.id, r.pick(['utp', 'fiber', 'wireless'] as const)!) }],
    ['moveDevices', () => { const a = r.pick(devs()), f = r.pick(rooms()); if (!a || !f) return; return S().moveDevices([[a.properties.id, inside(f)]]) }],
    ['updateDevice', () => { const a = r.pick(devs()); if (!a) return; S().updateDevice(a.properties.id, r.pick([{ name: r.pick(names) }, { ip: r.pick(['10.9.9.9', '', 'x'.repeat(150)]) }, { status: 'down' }, { ports: 24 }, { model: 'X' }]) as never) }],
    ['updateRoom', () => { const f = r.pick(rooms()); if (!f) return; S().updateRoom(f.properties.id, r.pick([{ name: r.pick(names) }, { code: r.pick(['A1', 'K'.repeat(60)]) }, { kind: r.pick(['room', 'corridor', 'void'] as const) }, { capacity: r.pick([10, -1, 200_000]) }]) as never) }],
    ['renameMany', () => { const f = r.pick(rooms()), a = r.pick(devs()); S().renameMany([...(f ? [{ id: f.properties.id, field: 'name' as const, value: r.pick(names)! }] : []), ...(a ? [{ id: a.properties.id, field: 'name' as const, value: r.pick(names)! }] : [])]) }],
    ['mergeRooms', () => { const f = r.pick(rooms('room')); if (!f) return; const g = rooms('room').filter((x) => x.properties.building === f.properties.building && x.properties.level === f.properties.level && x !== f); const o = r.pick(g); if (!o) return; return S().mergeRooms([f.properties.id, o.properties.id]) }],
    ['splitRooms', () => { const f = r.pick(rooms('room')); if (!f) return; const ring = f.geometry.coordinates[0]; const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]); const mx0 = (Math.min(...xs) + Math.max(...xs)) / 2; return S().splitRooms([{ id: f.properties.id, a: [mx0, Math.min(...ys) - 1e-5], b: [mx0, Math.max(...ys) + 1e-5] }]) }],
    ['removeItems', () => { const x = r.pick([...rooms(), ...devs()]); if (!x) return; S().removeItems([x.properties.id]) }],
    ['removeLink', () => { const l = r.pick(d().links); if (!l) return; S().removeItems([l.id]) }],
    ['addFloor', () => { const b = bld(); if (!b || b.floors.length >= 5) return; return S().addFloor(b.id, `Lantai ${b.floors.length + 1}`, r.pick([undefined, 0]), r.pick([undefined, 0, 1])) }],
    ['removeFloor', () => { const b = bld(); if (!b || b.floors.length < 2) return; S().removeFloor(b.id, lvl(b.id)) }],
    ['swapFloors', () => { const b = bld(); if (!b || b.floors.length < 2) return; return S().swapFloors(b.id, lvl(b.id), lvl(b.id)) }],
    ['mergeFloors', () => { const b = bld(); if (!b || b.floors.length < 2) return; const l = r.i(b.floors.length - 1); return S().mergeFloors(b.id, [l, l + 1]) }],
    ['renameFloor', () => { const b = bld(); if (!b) return; S().renameFloor(b.id, lvl(b.id), r.pick(names)!) }],
    ['moveToLevel', () => { const x = r.pick([...rooms().filter((f) => f.properties.kind !== 'stair'), ...devs()]); if (!x) return; return S().moveToLevel([{ id: x.properties.id }], lvl(x.properties.building)) }],
    ['addDoor', () => { const f = r.pick(rooms()); if (!f) return; const p = f.geometry.coordinates[0][0]; const q = f.geometry.coordinates[0][1]; return S().addDoor(f.properties.building, f.properties.level, f.properties.id, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], r.pick([0.9, 1.2, 3])!) }],
    ['moveDoor', () => { const x = r.pick(d().doors.features); if (!x) return; const f = rooms().find((y) => y.properties.id === x.properties.room); if (!f) return; const p = f.geometry.coordinates[0][1], q = f.geometry.coordinates[0][2]; S().moveDoor(x.properties.id, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]) }],
    ['setPts', () => { const f = r.pick(rooms().filter((x) => x.properties.kind !== 'stair')); if (!f) return; const [x0, y0, x1, y1] = cell(f.properties.building); S().setPts([[f.properties.id, box(x0, y0, x1, y1)]]) }],
    ['updateBuilding', () => { const b = bld(); if (!b) return; S().updateBuilding(b.id, r.pick([{ name: r.pick(names) }, { color: '#123456' }]) as never) }],
    ['updateFloor', () => { const b = bld(); if (!b) return; S().updateFloor(b.id, lvl(b.id), r.pick([{ height: r.pick([3, 4.5, 0, 150]) }, { name: 'L' }]) as never) }],
    ['addPin', () => { const b = bld(); if (!b) return; return S().addPin({ building: b.id, level: lvl(b.id), pt: at(origin(b.id) + 10, 10), title: r.pick(names)! } as never) }],
    ['routeLinks', () => { const l = r.pick(d().links); if (!l) return; S().routeLinks([l.id], r.pick(['straight', 'orth'] as const)!) }],
    ['autoRouteLinks', () => { const ls = d().links.slice(0, 3).map((l) => l.id); if (!ls.length) return; return S().autoRouteLinks(ls) }],
    ['undo', () => undo()],
    ['undo', () => undo()],
    ['redo', () => redo()],
    ['updateLink', () => { const l = r.pick(d().links); if (!l) return; S().updateLink(l.id, r.pick([{ portA: 'ge-0/0/1' }, { label: 'uplink' }, { kind: 'fiber' }]) as never) }],
  ]
}

describe('editor peta: semua aksi diterima validator server', () => {
  for (const seedN of (process.env.FUZZ_SEEDS ? Array.from({ length: Number(process.env.FUZZ_SEEDS) }, (_, i) => i + 1) : [1, 2, 3, 4, 5])) {
    it(`urutan acak #${seedN}: 150 aksi tanpa satu pun penolakan server`, async () => {
      seed()
      await S().load()
      await settle()
      undoManager.clear()
      rejects.length = 0
      const r = rng(seedN), acts = actions(r), trail: string[] = []
      for (let step = 0; step < (Number(process.env.FUZZ_STEPS) || 150); step++) {
        const [name, run] = acts[r.i(acts.length)]
        trail.push(name)
        run()
        await settle()
        if (rejects.length) break
      }
      expect(rejects, `aksi terakhir: ${trail.slice(-5).join(' → ')}`).toEqual([])
      // klien dan server sama persis (tidak ada yang dikembalikan diam-diam)
      for (const k of ['buildings', 'rooms', 'devices', 'links', 'doors', 'pins', 'views']) expect(JSON.stringify(srv.getMap(k).toJSON())).toBe(JSON.stringify(ydoc.getMap(k).toJSON()))
    }, 120_000)
  }
})

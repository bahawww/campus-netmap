import { describe, expect, it, vi } from 'vitest'
import { computeCoverage, DEFAULT_TX } from '../src/coverage'
import { findIssues } from '../src/checks'
import { close, inBuilding, mPerDeg, open, pointInRing, rectRing, type Pt } from '../src/geo'
import type { Building, Devices, Rooms } from '../src/types'
import { roomAt } from '../src/dataUtil'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati agar store berjalan lokal di Y.Doc
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../src/dataStore')
const { useEditor } = await import('../src/editorStore')
const { useMapStore } = await import('../src/store')
const { maps, provider, undo, undoManager, ydoc } = await import('../src/collab')
const { apPlannerActions, useApPlannerOpen } = await import('../src/apPlannerActions')
const {
  apPlanPreviewGeoJson,
  applyPlannedAps,
  buildApPlanPreview,
  formatApName,
  nextApStart,
  planAps,
} = await import('../src/apPlanner')

const LAT0 = -7.05
const LNG0 = 110.43
const M = mPerDeg(LAT0)
const ptM = (xM: number, yM: number): Pt => [LNG0 + xM / M.x, LAT0 + yM / M.y]
const rectM = (x0: number, y0: number, x1: number, y1: number): Pt[] => rectRing(ptM(x0, y0), ptM(x1, y1))

function makeRoom(id: string, name: string, kind: 'room' | 'corridor' | 'stair' | 'void', x0: number, y0: number, x1: number, y1: number, level = 0): Rooms['features'][number] {
  return {
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [close(rectM(x0, y0, x1, y1))] },
    properties: { id, building: 'b1', level, kind, name },
  }
}

// Denah uji 40×20 m dengan koridor tengah dan 8 ruangan berdinding dalam
function fixture40x20(): { building: Building; rooms: Rooms; devices: Devices } {
  const outline = rectM(0, 0, 40, 20)
  const building: Building = {
    id: 'b1',
    name: 'Gedung Uji',
    center: ptM(20, 10),
    outline,
    zoom: 19,
    floors: [{ level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }],
  }
  const rooms: Rooms = {
    type: 'FeatureCollection',
    features: [
      makeRoom('c1', 'Koridor', 'corridor', 0, 8, 40, 12),
      makeRoom('r1', 'R101', 'room', 0, 0, 10, 8),
      makeRoom('r2', 'R102', 'room', 10, 0, 20, 8),
      makeRoom('r3', 'R103', 'room', 20, 0, 30, 8),
      makeRoom('r4', 'R104', 'room', 30, 0, 40, 8),
      makeRoom('r5', 'R105', 'room', 0, 12, 10, 20),
      makeRoom('r6', 'R106', 'room', 10, 12, 20, 20),
      makeRoom('r7', 'R107', 'room', 20, 12, 30, 20),
      makeRoom('r8', 'R108', 'room', 30, 12, 40, 20),
    ],
  }
  const devices: Devices = { type: 'FeatureCollection', features: [] }
  return { building, rooms, devices }
}

const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => {
  m.clear()
  items.forEach((i) => m.set(i.id, i.v))
}

function seedFixture(fx: { building: Building; rooms: Rooms; devices: Devices }) {
  ydoc.transact(() => {
    put([{ id: fx.building.id, v: fx.building }], maps.buildings as never)
    put(fx.rooms.features.map((v) => ({ id: v.properties.id, v })), maps.rooms as never)
    put(fx.devices.features.map((v) => ({ id: v.properties.id, v })), maps.devices as never)
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
  undoManager.clear()
}

provider.synced = true
provider.disconnect()
seedFixture(fixture40x20())
await useDataStore.getState().load()

describe('planAps', () => {
  it('lantai 40×20 m bertembok tanpa AP: mencapai target <= 5%, cocok dengan computeCoverage (<= 0,5 pp), dan < 1 detik', () => {
    const { building, rooms, devices } = fixture40x20()
    const t0 = performance.now()
    const res = planAps({
      building,
      level: 0,
      rooms,
      devices,
      maxNew: 6,
      targetDeadPct: 5,
      txPower: DEFAULT_TX,
      budgetMs: 800,
    })
    const elapsed = performance.now() - t0

    expect(elapsed).toBeLessThan(1000)
    expect(res.timedOut).toBe(false)
    expect(res.deadBefore).toBe(100)
    expect(res.points.length).toBeGreaterThan(0)
    expect(res.points.length).toBeLessThanOrEqual(6)
    expect(res.deadAfter).toBeLessThanOrEqual(5)
    expect(res.steps.length).toBe(res.points.length)

    // Verifikasi deadAfter cocok dengan computeCoverage pada perangkat hasil
    const afterDevices: Devices = {
      type: 'FeatureCollection',
      features: res.points.map((pt, i) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: pt },
        properties: {
          id: `ap-${i}`,
          building: building.id,
          level: 0,
          type: 'ap',
          name: formatApName(0, i + 1),
          ip: `10.0.1.${10 + i}`,
          status: 'up',
          room: roomAt(rooms.features, building.id, 0, pt),
          txPower: DEFAULT_TX,
        },
      })),
    }
    const cov = computeCoverage(building, 0, rooms, afterDevices)
    expect(cov).not.toBeNull()
    expect(Math.abs(res.deadAfter - cov!.deadPct)).toBeLessThanOrEqual(0.5)
  })

  it('menghormati batas maxNew', () => {
    const { building, rooms, devices } = fixture40x20()
    const res = planAps({ building, level: 0, rooms, devices, maxNew: 1, targetDeadPct: 0, txPower: DEFAULT_TX })
    expect(res.points.length).toBeLessThanOrEqual(1)
    expect(res.steps.length).toBe(res.points.length)
  })

  it('menghormati budgetMs dan melaporkan timedOut', () => {
    const { building, rooms, devices } = fixture40x20()
    const res = planAps({ building, level: 0, rooms, devices, maxNew: 6, targetDeadPct: 0, budgetMs: 0 })
    expect(res.timedOut).toBe(true)
  })

  it('tidak menaruh kandidat di tangga, void, atau lubang gedung', () => {
    const { building, rooms, devices } = fixture40x20()
    const hole = rectM(12, 2, 18, 6)
    building.holes = [hole]
    const stair = makeRoom('st1', 'Tangga', 'stair', 2, 2, 8, 6)
    const voidR = makeRoom('vd1', 'Void', 'void', 22, 2, 28, 6)
    rooms.features.push(stair, voidR)

    const res = planAps({ building, level: 0, rooms, devices, maxNew: 4, targetDeadPct: 5 })
    expect(res.points.length).toBeGreaterThan(0)
    const stairRing = open(stair.geometry.coordinates[0])
    const voidRing = open(voidR.geometry.coordinates[0])
    for (const pt of res.points) {
      expect(inBuilding(pt, building as { outline: Pt[]; holes?: Pt[][] })).toBe(true)
      expect(pointInRing(pt, hole)).toBe(false)
      expect(pointInRing(pt, stairRing)).toBe(false)
      expect(pointInRing(pt, voidRing)).toBe(false)
    }
  })

  it('penamaan melanjutkan nomor AP-<lantai+1>-NN tertinggi di lantai aktif', () => {
    const devices: Devices = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'Point', coordinates: ptM(5, 5) }, properties: { id: 'a1', building: 'b1', level: 0, type: 'ap', name: 'AP-1-02', ip: '10.0.1.10', status: 'up', room: 'R101' } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: ptM(15, 5) }, properties: { id: 'a2', building: 'b1', level: 0, type: 'ap', name: 'AP-1-07', ip: '10.0.1.11', status: 'up', room: 'R102' } },
        // Lantai lain tidak ikut dihitung
        { type: 'Feature', geometry: { type: 'Point', coordinates: ptM(15, 5) }, properties: { id: 'a3', building: 'b1', level: 1, type: 'ap', name: 'AP-2-99', ip: '10.0.2.10', status: 'up', room: 'R201' } },
      ],
    }
    expect(nextApStart(devices, 'b1', 0)).toBe(8)
    expect(formatApName(0, 8)).toBe('AP-1-08')
    expect(nextApStart(devices, 'b1', 1)).toBe(100)
    expect(formatApName(1, 100)).toBe('AP-2-100')
  })

  it('pratinjau GeoJSON menghasilkan cincin putus-putus dan titik bernomor', () => {
    const fc = apPlanPreviewGeoJson([
      { pt: ptM(10, 10), name: 'AP-1-01', room: 'Koridor', deadPct: 20 },
      { pt: ptM(30, 10), name: 'AP-1-02', room: 'Koridor', deadPct: 3 },
    ])
    expect(fc.features.filter((f) => f.properties?.k === 'ring')).toHaveLength(2)
    expect(fc.features.filter((f) => f.properties?.k === 'pt')).toHaveLength(2)
    expect(fc.features.find((f) => f.properties?.k === 'pt' && f.properties?.n === 2)?.properties?.name).toBe('AP-1-02')
  })

  it('aksi ap-plan aktif saat lantai gedung terbuka dan memicu buka panel', () => {
    const fx = fixture40x20()
    seedFixture(fx)
    const act = apPlannerActions.find((a) => a.id === 'ap-plan')!
    expect(act).toBeDefined()

    useMapStore.setState({ buildingId: '', level: 0 })
    expect(act.enabled()).toBe(false)

    useMapStore.setState({ buildingId: 'b1', level: 0 })
    expect(act.enabled()).toBe(true)

    useApPlannerOpen.setState({ want: false })
    useEditor.setState({ editing: false })
    act.run()
    expect(useEditor.getState().editing).toBe(true)
    expect(useApPlannerOpen.getState().want).toBe(true)
  })

  it('applyPlannedAps menambah semua AP dalam satu edit dan satu undo() menghapus semuanya', () => {
    const fx = fixture40x20()
    seedFixture(fx)
    const beforeCount = useDataStore.getState().data!.devices.features.length
    expect(beforeCount).toBe(0)

    const preview = buildApPlanPreview({
      building: fx.building,
      level: 0,
      rooms: fx.rooms,
      devices: fx.devices,
      maxNew: 4,
      targetDeadPct: 5,
      txPower: 18,
    })
    expect(preview.items.length).toBeGreaterThan(0)

    undoManager.stopCapturing()
    const ids = applyPlannedAps(preview)
    undoManager.stopCapturing()

    const after = useDataStore.getState().data!
    expect(ids.length).toBe(preview.items.length)
    expect(after.devices.features.length).toBe(beforeCount + preview.items.length)
    for (let i = 0; i < preview.items.length; i++) {
      const f = after.devices.features.find((d) => d.properties.id === ids[i])!
      expect(f.properties.type).toBe('ap')
      expect(f.properties.name).toBe(formatApName(0, i + 1))
      expect(f.properties.txPower).toBe(18)
      expect(f.properties.room).toBeTruthy()
      expect(f.properties.ip).toMatch(/^10\.0\.1\.\d+$/)
    }

    // Periksa denah: tidak menimbulkan peringatan IP kosong/ganda/tidak valid
    const ipIssues = findIssues(after).filter((iss) => iss.key.startsWith('noip-') || iss.key.startsWith('badip-') || iss.key.startsWith('dup-'))
    expect(ipIssues).toEqual([])

    // Satu kali undo() harus menghapus seluruh AP baru sekaligus
    undo()
    expect(useDataStore.getState().data!.devices.features.length).toBe(beforeCount)
  })
})

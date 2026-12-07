import { beforeEach, describe, expect, it } from 'vitest'
import { buildGraph } from '../src/analysis'
import { cablePath3d, CABLE_CEIL_Z } from '../src/components/cables3d'
import { BOOKMARK_MAX, addBookmark, buildIncidentStops, clampExplode, floorTier, loadBookmarks, nextExplodePreset, saveBookmarks, traceCable, tracePath, type CamBookmark } from '../src/components/twin3d'
import { EXPLODE_DEFAULT, EXPLODE_MAX, FLOOR_H, Z_EXAG, explodeFactor, renderElevation, setFloorHeights } from '../src/links'
import type { Building, Devices, Link } from '../src/types'

const dev = (id: string, type: string, building = 'A', level = 0, x = 110.43) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x, -7.05] }, properties: { id, type, building, level, name: id, ip: '', status: 'up', room: '' } })
const devices = { type: 'FeatureCollection', features: [dev('R', 'router'), dev('S1', 'switch', 'A', 1, 110.431), dev('S2', 'switch', 'A', 1, 110.432), dev('AP', 'ap', 'A', 1, 110.433), dev('X', 'ap', 'A', 0, 110.434)] } as unknown as Devices
const mk = (id: string, a: string, b: string): Link => ({ id, a, b, kind: 'utp' } as Link)
const links = [mk('l1', 'R', 'S1'), mk('l2', 'S1', 'S2'), mk('l3', 'S2', 'AP'), mk('l4', 'R', 'S2')]

describe('terurai: matematika tinggi render', () => {
  beforeEach(() => setFloorHeights([{ id: 'A', floors: [{ level: 0, height: 4 }, { level: 1, height: 4 }, { level: 2, height: 4 }] }]))
  it('k = 0 tumpuk asli, k = 1 = Z_EXAG, k = 3 = 4x', () => {
    expect(renderElevation('A', 2, 0)).toBe(8)
    expect(renderElevation('A', 2, 1)).toBe(8 * Z_EXAG)
    expect(renderElevation('A', 2, EXPLODE_MAX)).toBe(8 * explodeFactor(EXPLODE_MAX))
    expect(renderElevation('A', 0, 3)).toBe(0)
  })
  it('kabel antar lantai tetap menempel ke lantai di setiap k', () => {
    const a = dev('a', 'switch', 'A', 0), b = dev('b', 'switch', 'A', 2)
    for (const k of [0, 0.5, 1, 3]) {
      const p = cablePath3d({}, a as never, b as never, k)!
      expect(p[0][2]).toBeCloseTo(renderElevation('A', 0, k) + CABLE_CEIL_Z)
      expect(p[p.length - 1][2]).toBeCloseTo(renderElevation('A', 2, k) + CABLE_CEIL_Z)
    }
  })
  it('preset E berputar 0 → 1 → 2 → maks → 0; clamp', () => {
    expect(nextExplodePreset(0)).toBe(1)
    expect(nextExplodePreset(1)).toBe(2)
    expect(nextExplodePreset(2)).toBe(EXPLODE_MAX)
    expect(nextExplodePreset(EXPLODE_MAX)).toBe(0)
    expect(nextExplodePreset(1.4)).toBe(2)
    expect(clampExplode(9)).toBe(EXPLODE_MAX)
    expect(clampExplode(-1)).toBe(0)
    expect(clampExplode(NaN)).toBe(EXPLODE_DEFAULT)
    expect(FLOOR_H).toBeGreaterThan(0)
  })
})

describe('mode tampilan lantai', () => {
  it('terurai: lantai atas samar, bawah biasa; tembus: semua samar; potong: atas hilang', () => {
    expect([0, 1, 2].map((l) => floorTier('terurai', true, l, 1))).toEqual([0, 1, 2])
    expect([0, 1, 2].map((l) => floorTier('tembus', true, l, 1))).toEqual([2, 1, 2])
    expect([0, 1, 2].map((l) => floorTier('potong', true, l, 1))).toEqual([0, 1, 3])
    expect(floorTier('potong', false, 2, 1)).toBe(0) // gedung lain tidak terpengaruh
  })
})

describe('jejak jalur ke inti', () => {
  const g = buildGraph(devices, links)
  it('perangkat → jalur terpendek ke router, arah dari ujung hilir ke inti', () => {
    const t = tracePath(g, devices, 'AP')!
    expect(t.devices).toEqual(['AP', 'S2', 'R'])
    expect(t.links).toEqual(['l3', 'l4'])
    expect(t.steps.map((s) => [s.from, s.to])).toEqual([['AP', 'S2'], ['S2', 'R']])
  })
  it('router = jejak kosong; terisolasi = hanya dirinya; tak dikenal = null', () => {
    expect(tracePath(g, devices, 'R')).toEqual({ devices: ['R'], links: [], steps: [] })
    expect(tracePath(g, devices, 'X')).toEqual({ devices: ['X'], links: [], steps: [] })
    expect(tracePath(g, devices, 'nope')).toBeNull()
  })
  it('kabel → jalur dari ujung hilir yang melewati kabel itu', () => {
    const t = traceCable(g, devices, 'l3')!
    expect(t.links).toContain('l3')
    expect(t.devices).toContain('R')
    expect(traceCable(g, devices, 'nope')).toBeNull()
  })
})

describe('bookmark kamera', () => {
  const bm = (i: number): CamBookmark => ({ id: String(i), name: `b${i}`, center: [110, -7], zoom: 18, pitch: 60, bearing: 0 })
  it('maks 6, terbaru di depan, dibuang yang terlama', () => {
    let l: CamBookmark[] = []
    for (let i = 0; i < 8; i++) l = addBookmark(l, bm(i))
    expect(l).toHaveLength(BOOKMARK_MAX)
    expect(l[0].id).toBe('7')
    expect(l.at(-1)!.id).toBe('2')
  })
  it('localStorage rusak/tak tersedia tidak melempar', () => {
    expect(loadBookmarks()).toEqual([]) // lingkungan node: localStorage tidak ada
    expect(() => saveBookmarks([bm(1)])).not.toThrow()
  })
})

describe('buildIncidentStops tur insiden NOC', () => {
  it('hanya menyertakan down/warn di atas tanah dan mengurutkan down sebelum warn secara deterministik', () => {
    const blds = [
      { id: 'b2', name: 'Gedung B', floors: [{ level: -1, name: 'Basemen' }, { level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }] },
      { id: 'b1', name: 'Gedung A', floors: [{ level: 0, name: 'Dasar' }] },
    ] as unknown as Building[]
    const devs = {
      type: 'FeatureCollection',
      features: [
        dev('d-up', 'ap', 'b1', 0),
        dev('d-base', 'ap', 'b2', -1),
        dev('d-warn', 'switch', 'b1', 0),
        dev('d-down-b2', 'ap', 'b2', 1),
        dev('d-down-b1', 'router', 'b1', 0),
      ],
    } as unknown as Devices
    const st = new Map([
      ['d-up', 'up'],
      ['d-base', 'down'],
      ['d-warn', 'warn'],
      ['d-down-b2', 'down'],
      ['d-down-b1', 'down'],
    ] as const)
    const stops = buildIncidentStops(devs, blds, (p) => st.get(p.id as never) ?? 'up')
    expect(stops.map((s) => s.id)).toEqual(['d-down-b1', 'd-down-b2', 'd-warn'])
    expect(stops[0]).toMatchObject({ buildingName: 'Gedung A', floorName: 'Dasar', status: 'down' })
  })
})

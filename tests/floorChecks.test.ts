import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { findIssues } from '../src/checks'
import { floorOutlineError } from '../src/dataFloor'
import { open, rectRing, type Pt } from '../src/geo'
import type { Data } from '../src/dataStore'

// Tab Periksa: bentuk lantai di luar denah gedung, ruangan/perangkat di luar bentuk lantai, tangga melompati lantai
const j = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'))
const seed = (): Data => ({ buildings: j('building.json'), rooms: j('rooms.geojson'), devices: j('devices.geojson'), links: j('links.json'), doors: j('doors.geojson') })
const NEW = /^(fo|rf|df|sk)-/

describe('cek bentuk lantai', () => {
  it('data nyata (public/data): tidak ada temuan baru (tanpa alarm palsu)', () => {
    expect(findIssues(seed()).filter((i) => NEW.test(i.key))).toEqual([])
  })

  const mk = (outline: Pt[]): Data => {
    const d = seed()
    const b = d.buildings[0]
    d.buildings = [{ ...b, floors: b.floors.map((f, i) => (i === 0 ? { ...f, outline } : f)) }, ...d.buildings.slice(1)]
    return d
  }
  it('bentuk lantai keluar denah gedung → galat; satu predikat dengan floorOutlineError', () => {
    const d = seed(), b = d.buildings[0]
    const [x, y] = b.center as Pt
    const out = rectRing([x - 5, y - 5], [x + 5, y + 5]) // jauh di luar denah
    const bad = mk(out)
    expect(findIssues(bad).some((i) => i.key === `fo-${b.id}-${b.floors[0].level}`)).toBe(true)
    expect(floorOutlineError(d, b.id, b.floors[0].level, out)).toMatch(/di dalam denah gedung/)
  })
  it('bentuk lantai di dalam denah tapi tidak memuat ruangan/perangkat → galat per objek', () => {
    const d = seed(), b = d.buildings[0], lv = b.floors[0].level
    const room = d.rooms.features.find((r) => r.properties.building === b.id && r.properties.level === lv && r.properties.kind === 'room')!
    const dev = d.devices.features.find((r) => r.properties.building === b.id && r.properties.level === lv)
    const [a] = open(room.geometry.coordinates[0]) // sudut ruangan itu
    const away = (b.outline as Pt[]).filter((p) => Math.hypot(p[0] - a[0], p[1] - a[1]) > 1e-4)[0]
    const sliver = rectRing([away[0], away[1]], [away[0] + 1e-7, away[1] + 1e-7]) // sempit di sudut gedung yang jauh dari ruangan
    const keys = new Set(findIssues(mk(sliver)).map((i) => i.key))
    expect(keys.has(`rf-${room.properties.id}`)).toBe(true)
    if (dev) expect(keys.has(`df-${dev.properties.id}`)).toBe(true)
  })
  it('tangga tanpa salinan di lantai antara → peringatan melompati lantai', () => {
    const d = seed(), b = d.buildings[0]
    const floors = [0, 1, 2].map((level) => ({ level, name: `L${level + 1}` }))
    const st = (id: string, level: number) => ({ type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: [[...rectRing([0, 0], [0.00001, 0.00001]), [0, 0]]] }, properties: { id, building: b.id, level, kind: 'stair' as const, stair: 's9', name: 'Tangga' } })
    const out = findIssues({ ...d, buildings: [{ ...b, floors }, ...d.buildings.slice(1)], rooms: { ...d.rooms, features: [...d.rooms.features.filter((r) => r.properties.building !== b.id), st('t0', 0), st('t2', 2)] } })
    expect(out.some((i) => i.key === 'sk-t0')).toBe(true)
  })
})

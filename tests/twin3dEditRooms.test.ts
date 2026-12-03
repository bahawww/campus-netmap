import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { mapTwin3dClick } from '../src/components/twin3dEdit'
import { slabLevelOnRay, writeLine, type PickPoly } from '../src/components/twin3dGeom'
import { rectRing, type Pt } from '../src/geo'

// F21: Select di 3D memilih ruangan di bawah kursor (pelat), pindah lantai bila perlu; garis tepi ruangan terpilih
const ring = (a: Pt, b: Pt) => { const r = rectRing(a, b); return [...r, r[0]] }
const room = (id: string, level: number, a: Pt, b: Pt, building = 'b1') =>
  ({ type: 'Feature' as const, properties: { id, building, level, kind: 'room' as const }, geometry: { type: 'Polygon' as const, coordinates: [ring(a, b)] } })
const ROOMS = [room('r0', 0, [0, 0], [10, 10]), room('r1', 1, [0, 0], [10, 10]), room('rx', 0, [20, 0], [30, 10], 'b2')]
const id = (p: Pt) => p // bingkai lokal = lng/lat di uji ini
const click = (hit: Parameters<typeof mapTwin3dClick>[0]['hit'], shiftKey = false, cableId: string | null = null) =>
  mapTwin3dClick({ tool: 'select', hit, cableId, buildingId: 'b1', shiftKey, toLngLat: id, rooms: ROOMS })

describe('mapTwin3dClick: pilih ruangan di 3D', () => {
  it('klik pelat di dalam ruangan = pilih ruangan itu beserta lantainya', () => {
    expect(click({ kind: 'slab', level: 0, at: [5, 5] })).toEqual({ type: 'selectRoom', id: 'r0', level: 0, toggle: false })
  })
  it('Shift = toggle', () => {
    expect(click({ kind: 'slab', level: 0, at: [5, 5] }, true)).toEqual({ type: 'selectRoom', id: 'r0', level: 0, toggle: true })
  })
  it('pelat hantu lantai lain = ruangan lantai itu (pemanggil pindah lantai dulu)', () => {
    expect(click({ kind: 'ghost', level: 1, at: [5, 5] })).toEqual({ type: 'selectRoom', id: 'r1', level: 1, toggle: false })
  })
  it('di luar ruangan = kosongkan; ruangan gedung lain diabaikan', () => {
    expect(click({ kind: 'slab', level: 0, at: [15, 5] })).toEqual({ type: 'clear' })
    expect(click({ kind: 'slab', level: 0, at: [25, 5] })).toEqual({ type: 'clear' })
  })
  it('kabel dan perangkat tetap didahulukan', () => {
    expect(click({ kind: 'slab', level: 0, at: [5, 5] }, false, 'l1')).toEqual({ type: 'select', ids: ['l1'], toggle: false })
    expect(click({ kind: 'device', id: 'd1', level: 0 })).toEqual({ type: 'select', ids: ['d1'], toggle: false })
  })
  it('tanpa daftar ruangan: perilaku lama (kosongkan)', () => {
    expect(mapTwin3dClick({ tool: 'select', hit: { kind: 'slab', level: 0, at: [5, 5] }, buildingId: 'b1', shiftKey: false, toLngLat: id })).toEqual({ type: 'clear' })
  })
  it('alat lain tidak memilih ruangan', () => {
    expect(mapTwin3dClick({ tool: 'link', hit: { kind: 'slab', level: 0, at: [5, 5] }, buildingId: 'b1', shiftKey: false, toLngLat: id, rooms: ROOMS })).toEqual({ type: 'none' })
  })
})

describe('writeLine: ruas garis tepi ke buffer prealokasi', () => {
  const to = (p: Pt, out: Pt) => { out[0] = p[0] * 2; out[1] = p[1] * 2; return out }
  it('cincin tertutup n titik = n−1 ruas di ketinggian z', () => {
    const buf = new Float32Array(8 * 6)
    const n = writeLine(ring([0, 0], [1, 1]), to, 3, buf, 0, 8)
    expect(n).toBe(4)
    expect(Array.from(buf.slice(0, 6))).toEqual([0, 0, 3, 2, 0, 3])
    expect(Array.from(buf.slice(18, 24))).toEqual([0, 2, 3, 0, 0, 3])
  })
  it('lanjut dari indeks awal dan berhenti di batas', () => {
    const buf = new Float32Array(5 * 6)
    expect(writeLine(ring([0, 0], [1, 1]), to, 0, buf, 3, 5)).toBe(5)
    expect(writeLine([[0, 0]], to, 0, buf, 2, 5)).toBe(2)
  })
})

describe('slabLevelOnRay: lantai tujuan seret 3D', () => {
  const slab = (level: number, rings: Pt[][]): PickPoly => ({ kind: 'slab', level, rings, p: { z0: level * 3.5, off: 0, offTop: 0.2, fh: 0 } as PickPoly['p'] })
  const sq = (a: Pt, b: Pt) => rectRing(a, b)
  const down = (x: number, y: number) => new THREE.Ray(new THREE.Vector3(x, y, 100), new THREE.Vector3(0, 0, -1))
  const two = [slab(0, [sq([0, 0], [10, 10])]), slab(1, [sq([0, 0], [10, 10])])]
  const tiers = (t: Record<number, number>) => (lv: number) => t[lv] ?? 0
  it('lantai asal menang selama sinar masih mengenai pelatnya', () => {
    expect(slabLevelOnRay(down(5, 5), two, tiers({ 0: 1, 1: 0 }), 1, [], 0)).toBe(0)
  })
  it('pelat biasa terdekat menang; pelat hantu kalah dari pelat biasa', () => {
    expect(slabLevelOnRay(down(5, 5), two, tiers({ 0: 1, 1: 0 }), 1, [], 9)).toBe(1)
    expect(slabLevelOnRay(down(5, 5), two, tiers({ 0: 1, 1: 2 }), 1, [], 9)).toBe(0)
  })
  it('pelat hantu dipakai bila hanya itu yang kena', () => {
    const polys = [slab(0, [sq([0, 0], [10, 10])]), slab(1, [sq([20, 0], [30, 10])])]
    expect(slabLevelOnRay(down(25, 5), polys, tiers({ 0: 1, 1: 2 }), 1, [], 0)).toBe(1)
  })
  it('lantai tersembunyi (tier 3), lubang, dan sinar datar dilewati', () => {
    expect(slabLevelOnRay(down(5, 5), two, tiers({ 0: 1, 1: 3 }), 1, [], 9)).toBe(0)
    const holed = [slab(0, [sq([0, 0], [10, 10]), sq([4, 4], [6, 6])])]
    expect(slabLevelOnRay(down(5, 5), holed, tiers({}), 1, [], 9)).toBeNull()
    expect(slabLevelOnRay(new THREE.Ray(new THREE.Vector3(5, 5, 1), new THREE.Vector3(1, 0, 0)), two, tiers({}), 1, [], 0)).toBeNull()
  })
})

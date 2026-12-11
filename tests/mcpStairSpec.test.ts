import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { plan, stairWarning, validateMap, type Change } from '../server/mcpMap.ts'
import { stairNote } from '../server/stairCalc.ts'
import { stairSpec } from '../src/stairs'
import { setFloorHeights } from '../src/links'
import type { Building } from '../src/types'

// Tangga pintar lewat MCP harus sama dengan editor (src/stairs.ts stairSpec → server/stairCalc.ts):
// catatan ukuran hanya muncul bila jejak benar-benar terlalu kecil (fit 'tight'), sama persis di kedua sisi.
type Pt = [number, number]
const LNG = 107.6, LAT = -6.9
const mx = 111320 * Math.cos((LAT * Math.PI) / 180), my = 110574
const at = (x: number, y: number): Pt => [LNG + x / mx, LAT + y / my]
const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)]
type Room = { properties: Record<string, unknown> & { id: string; level: number; building: string }; geometry: { coordinates: Pt[][] } }

function docWith(heights: (number | undefined)[], first = 0) {
  const doc = new Y.Doc()
  doc.getMap('buildings').set('B1', { id: 'B1', name: 'Gedung T', center: at(20, 10), outline: box(0, 0, 40, 20), zoom: 19, floors: heights.map((h, i) => ({ level: first + i, name: `Lantai ${i + 1}`, ...(h ? { height: h } : {}) })) })
  return doc
}
const commit = (doc: Y.Doc, changes: Change[]) => doc.transact(() => { for (const c of changes) { const m = doc.getMap(c.kind); if (c.after === undefined) m.delete(c.key); else m.set(c.key, c.after) } })
const stairs = (doc: Y.Doc) => ([...doc.getMap('rooms').values()] as Room[]).filter((r) => r.properties.kind === 'stair').sort((a, z) => a.properties.level - z.properties.level)
const sizeOf = (ring: Pt[]) => { const xs = ring.map((p) => (p[0] - LNG) * mx), ys = ring.map((p) => (p[1] - LAT) * my); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), x0: Math.min(...xs), y0: Math.min(...ys) } }

describe('MCP: tangga pintar sama dengan editor', () => {
  it('stairWarning = stairNote(stairSpec(...).layout) untuk berbagai bentuk, ukuran, dan tinggi lantai', () => {
    let cases = 0, tight = 0
    for (const heights of [[undefined, undefined], [4, 4], [4.5, 4], [3, 3], [6, 6]]) {
      const b = (docWith(heights).getMap('buildings').get('B1')) as Building
      setFloorHeights([b])
      for (const shape of ['auto', 'straight', 'landing', 'u'] as const) for (const ramp of [false, true]) for (const axis of [false, true]) for (const [w, d] of [[4, 4], [8, 4], [3, 7], [12, 3], [2.5, 2.5], [20, 4]]) {
        const ring = box(1, 1, 1 + w, 1 + d)
        const p = { shape: shape === 'auto' ? undefined : shape, ramp: ramp || undefined, axis: axis || undefined, level: 0, building: 'B1' }
        const spec = stairSpec(p, [...ring, ring[0]], { segs: [], levels: [0, 1], above: 1 })!
        const want = stairNote(spec.layout)
        if (want) tight++
        expect(stairWarning(b, ring, p, 0, 1), `${shape} ramp=${ramp} axis=${axis} ${w}x${d} h=${heights}`).toBe(want)
        cases++
      }
    }
    expect(cases).toBe(5 * 4 * 2 * 2 * 6)
    expect(tight).toBeGreaterThan(0) // ada jejak yang memang terlalu kecil
  })

  it('basement: tinggi lantai bertanda seperti levelZ editor', () => {
    const b = (docWith([3, 5, 4], -1).getMap('buildings').get('B1')) as Building // level -1 (3 m), 0 (5 m), 1 (4 m)
    setFloorHeights([b])
    for (const [w, d] of [[2.5, 2.5], [4, 2], [6, 2.6], [3, 1.2]]) {
      const ring = box(1, 1, 1 + w, 1 + d)
      const p = { level: -1, building: 'B1' }
      const spec = stairSpec(p, [...ring, ring[0]], { segs: [], levels: [-1, 0], above: 0 })!
      expect(spec.rise).toBeCloseTo(3)
      expect(stairWarning(b, ring, p, -1, 0)).toBe(stairNote(spec.layout))
    }
  })

  it('add_stair dengan jejak kecil diperbesar sendiri (ujung bawah tetap) dan tanpa peringatan', () => {
    const doc = docWith([4, 4])
    const r = plan(doc, [{ op: 'add_stair', building: 'Gedung T', fromLevel: 0, toLevel: 1, name: 'Tangga Kecil', polygonM: [[2, 2], [4, 2], [4, 4], [2, 4]] }])
    expect(r.errors).toEqual([])
    expect(r.warnings).toEqual([])
    commit(doc, r.changes)
    const s = stairs(doc)
    expect(s.map((x) => x.properties.shape)).toEqual([undefined, undefined]) // Otomatis tidak disimpan
    const sz = sizeOf(s[0].geometry.coordinates[0].slice(0, -1))
    expect(sz.w * sz.h).toBeGreaterThan(4 * 2)
    expect(validateMap(doc).warnings).toEqual([])
  })

  it('add_stair yang tidak bisa diperbesar: jejak dipakai apa adanya, satu peringatan, validate_map sekali per pasangan lantai', () => {
    const doc = docWith([4, 4, 4])
    // gedung selebar 0,6 m: lajur tidak bisa dilebarkan ke mana pun
    doc.getMap('buildings').set('B1', { ...(doc.getMap('buildings').get('B1') as object), outline: box(0, 0, 40, 0.6) })
    const r = plan(doc, [{ op: 'add_stair', building: 'Gedung T', fromLevel: 0, toLevel: 2, name: 'Tangga Sempit', shape: 'straight', polygonM: [[0, 0], [20, 0], [20, 0.6], [0, 0.6]] }])
    expect(r.errors).toEqual([])
    expect(r.warnings).toHaveLength(1)
    expect(r.warnings[0]).toMatch(/Tangga Sempit: jejak .* terlalu kecil/)
    commit(doc, r.changes)
    const s = stairs(doc)
    expect(s.map((x) => x.properties.shape)).toEqual(['straight', 'straight', 'straight']) // bentuk eksplisit disimpan, termasuk straight
    const v = validateMap(doc).warnings.filter((x) => x.type === 'stair_size')
    expect(v.map((x) => x.id)).toEqual([s[0].properties.id, s[1].properties.id]) // salinan teratas tidak dihitung dua kali
  })

  it('add_stair dengan atM: jejak ukuran ideal, arah naik sesuai dir, muat di denah', () => {
    const doc = docWith([4, 4])
    const r = plan(doc, [{ op: 'add_stair', building: 'Gedung T', fromLevel: 0, toLevel: 1, atM: [10, 1], dir: 'n' }])
    expect(r.errors).toEqual([])
    expect(r.warnings).toEqual([])
    commit(doc, r.changes)
    const [s] = stairs(doc), ring = s.geometry.coordinates[0].slice(0, -1)
    const sz = sizeOf(ring)
    expect(sz.y0).toBeCloseTo(1, 1) // ujung bawah di atM
    const b = doc.getMap('buildings').get('B1') as Building
    setFloorHeights([b])
    const spec = stairSpec(s.properties, s.geometry.coordinates[0], { segs: [], levels: [0, 1], above: 1 })!
    expect(spec.layout.fit).toBe('ok')
    expect(spec.layout.shape).toBe('u')
    // ujung bawah di sisi selatan (naik ke utara)
    const mid0 = [(ring[0][1] + ring[3][1]) / 2, (ring[1][1] + ring[2][1]) / 2].map((y) => (y - LAT) * my)
    expect(mid0[0]).toBeLessThan(mid0[1])
    expect(validateMap(doc).warnings).toEqual([])
  })

  it('add_stair dengan atM tanpa dir memilih arah yang muat; titik di tepi tanpa ruang ditolak dengan pesan jelas', () => {
    const doc = docWith([4, 4])
    const r = plan(doc, [{ op: 'add_stair', building: 'Gedung T', fromLevel: 0, toLevel: 1, atM: [20, 19.5] }])
    expect(r.errors).toEqual([])
    commit(doc, r.changes)
    expect(validateMap(doc).warnings).toEqual([])
    const tiny = docWith([4, 4])
    tiny.getMap('buildings').set('B1', { ...(tiny.getMap('buildings').get('B1') as object), outline: box(0, 0, 3, 3) })
    const bad = plan(tiny, [{ op: 'add_stair', building: 'Gedung T', fromLevel: 0, toLevel: 1, atM: [1.5, 0.5] }])
    expect(JSON.stringify(bad.errors)).toMatch(/tidak muat/)
  })

  it('add_stair ke basement: tinggi dihitung dari levelZ bertanda', () => {
    const doc = docWith([3, 4], -1)
    const r = plan(doc, [{ op: 'add_stair', building: 'Gedung T', fromLevel: -1, toLevel: 0, atM: [5, 1], dir: 'e', shape: 'straight' }])
    expect(r.errors).toEqual([])
    commit(doc, r.changes)
    const s = stairs(doc)
    const b = doc.getMap('buildings').get('B1') as Building
    setFloorHeights([b])
    const spec = stairSpec(s[0].properties, s[0].geometry.coordinates[0], { segs: [], levels: [-1, 0], above: 0 })!
    expect(spec.rise).toBeCloseTo(3)
    expect(spec.layout.shape).toBe('straight')
    expect(spec.layout.fit).not.toBe('tight') // lurus 18 tanjakan tanpa bordes = compact, tetap layak
    expect(validateMap(doc).warnings).toEqual([])
  })
})

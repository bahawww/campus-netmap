import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { plan, stairWarning, validateMap, type Change } from '../server/mcpMap.ts'
import { stairSpec } from '../src/stairs'
import { setFloorHeights } from '../src/links'
import type { Building } from '../src/types'

// Ukuran anak tangga lewat MCP harus sama dengan tab Cek di editor (src/stairs.ts stairSpec):
// agen yang membuat tangga terlalu curam lewat MCP harus melihat peringatan yang sama dengan pengguna editor.
type Pt = [number, number]
const LNG = 107.6, LAT = -6.9
const mx = 111320 * Math.cos((LAT * Math.PI) / 180), my = 110574
const at = (x: number, y: number): Pt => [LNG + x / mx, LAT + y / my]
const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)]

function docWith(heights: (number | undefined)[]) {
  const doc = new Y.Doc()
  doc.getMap('buildings').set('B1', { id: 'B1', name: 'Gedung T', center: at(20, 10), outline: box(0, 0, 40, 20), zoom: 19, floors: heights.map((h, level) => ({ level, name: `Lantai ${level + 1}`, ...(h ? { height: h } : {}) })) })
  return doc
}
const commit = (doc: Y.Doc, changes: Change[]) => doc.transact(() => { for (const c of changes) { const m = doc.getMap(c.kind); if (c.after === undefined) m.delete(c.key); else m.set(c.key, c.after) } })

describe('MCP: ukuran anak tangga sama dengan editor', () => {
  it('stairWarning sama persis dengan stairSpec editor untuk berbagai bentuk, ukuran, dan tinggi lantai', () => {
    let cases = 0
    for (const heights of [[undefined, undefined], [4, 4], [4.5, 4], [3, 3], [6, 6]]) {
      const b = (docWith(heights).getMap('buildings').get('B1')) as Building
      setFloorHeights([b])
      for (const shape of ['straight', 'landing', 'u'] as const) for (const ramp of [false, true]) for (const axis of [false, true]) for (const [w, d] of [[4, 4], [8, 4], [3, 7], [12, 3], [2.5, 2.5], [20, 4]]) {
        const ring = box(1, 1, 1 + w, 1 + d)
        const p = { shape: shape === 'straight' ? undefined : shape, ramp: ramp || undefined, axis: axis || undefined, level: 0, building: 'B1' }
        const want = stairSpec(p, [...ring, ring[0]], { above: 1 })?.warn ?? ''
        expect(stairWarning(b, ring, p, 0, 1), `${shape} ramp=${ramp} axis=${axis} ${w}x${d} h=${heights}`).toBe(want)
        cases++
      }
    }
    expect(cases).toBe(5 * 3 * 2 * 2 * 6)
  })

  it('add_stair yang terlalu curam memberi peringatan di plan_changes dan validate_map; bentuk u dengan jejak sama lolos', () => {
    const doc = docWith([4, 4])
    const steep = plan(doc, [{ op: 'add_stair', building: 'Gedung T', fromLevel: 0, toLevel: 1, name: 'Tangga Curam', shape: 'landing', polygonM: [[0, 12], [4, 12], [4, 16], [0, 16]] }])
    expect(steep.errors).toEqual([])
    expect(steep.warnings.join('\n')).toMatch(/Tangga Curam: Terlalu curam: antrede 15 cm \(butuh lajur ≥ 2,8 m\)/)
    commit(doc, steep.changes)
    const v = validateMap(doc)
    expect(v.warnings.filter((x) => String(x.warning).startsWith('tangga:')).map((x) => x.name)).toEqual(['Tangga Curam', 'Tangga Curam'])

    const doc2 = docWith([4, 4])
    const good = plan(doc2, [{ op: 'add_stair', building: 'Gedung T', fromLevel: 0, toLevel: 1, name: 'Tangga U', shape: 'u', polygonM: [[0, 12], [4, 12], [4, 16], [0, 16]] }])
    expect(good.errors).toEqual([])
    expect(good.warnings).toEqual([])
    commit(doc2, good.changes)
    expect(validateMap(doc2).warnings).toEqual([])
  })

  it('tangga tiga lantai dengan tinggi lantai berbeda: tiap salinan dihitung ke lantai sebelahnya', () => {
    const doc = docWith([6, 3, 3])
    const r = plan(doc, [{ op: 'add_stair', building: 'Gedung T', fromLevel: 0, toLevel: 2, name: 'Tangga Campur', shape: 'u', polygonM: [[0, 12], [4, 12], [4, 16], [0, 16]] }])
    expect(r.errors).toEqual([])
    commit(doc, r.changes)
    const b = doc.getMap('buildings').get('B1') as Building
    setFloorHeights([b])
    const rooms = [...doc.getMap('rooms').values()] as { properties: { id: string; level: number; shape?: 'u'; building: string }; geometry: { coordinates: number[][][] } }[]
    const editor = rooms.sort((a, z) => a.properties.level - z.properties.level).map((x, i, all) => stairSpec(x.properties, x.geometry.coordinates[0], i < all.length - 1 ? { above: all[i + 1].properties.level } : { below: all[i - 1].properties.level })?.warn).filter(Boolean)
    const mcp = validateMap(doc).warnings.map((x) => String(x.warning).replace(/^tangga: /, ''))
    expect(editor.length).toBeGreaterThan(0)
    expect(mcp).toEqual(editor)
    expect(new Set(r.warnings.map((w) => w.replace(/^op 0: Tangga Tangga Campur: /, '').replace(/\. Perpanjang.*$/, '')))).toEqual(new Set(editor))
  })
})

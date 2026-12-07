import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { FADE_Z, NEIGHBOR_ALPHA, NEIGHBOR_SHADOW_SCALE, massEdges, selAlpha, shadeMass } from '../src/components/massing3d'
import type { StoreyFeature } from '../src/components/storeys3d'
import { localFrame, prismGeometry } from '../src/components/twin3dGeom'
import type { Pt } from '../src/geo'

const sq: Pt[] = [[110.4, -7.05], [110.4001, -7.05], [110.4001, -7.0501], [110.4, -7.0501], [110.4, -7.05]]
const mass: StoreyFeature = { type: 'Feature', properties: { id: 'b1', level: 0, kind: 'mass', z0: 0, off: 0, offTop: 0, fh: 12 }, geometry: { type: 'Polygon', coordinates: [sq] } }
const tl = localFrame(sq[0])

describe('massing3d', () => {
  it('selAlpha: pekat di bawah LOD, nol sesudah LOD + FADE_Z, monoton', () => {
    expect(selAlpha(17, 17.5)).toBe(1)
    expect(selAlpha(17.5 + FADE_Z, 17.5)).toBe(0)
    const mid = selAlpha(17.5 + FADE_Z / 2, 17.5)
    expect(mid).toBeGreaterThan(0.4); expect(mid).toBeLessThan(0.6)
  })
  it('NEIGHBOR_ALPHA & NEIGHBOR_SHADOW_SCALE: tetangga cukup samar saat gedung terpilih', () => {
    expect(NEIGHBOR_ALPHA).toBeGreaterThan(0)
    expect(NEIGHBOR_ALPHA).toBeLessThanOrEqual(0.12)
    expect(NEIGHBOR_SHADOW_SCALE).toBeGreaterThan(0)
    expect(NEIGHBOR_SHADOW_SCALE).toBeLessThan(0.5)
  })
  it('massEdges: atap + alas + rusuk + cincin tiap lantai', () => {
    const g = massEdges([{ id: 'b1', mass, floorZ0: [4, 8] }], tl)!
    // 4 sisi × (atap 2 + alas 2 + rusuk 2 + 2 lantai × 2) titik
    expect(g.getAttribute('position').count).toBe(4 * (6 + 4))
  })
  it('shadeMass: atap pakai warna status, dinding lebih gelap di alas daripada di puncak', () => {
    const g = prismGeometry([mass], tl)!
    const roof = new THREE.Color('#ff0000'), body = new THREE.Color('#808080')
    shadeMass(g, [{ start: 0, count: g.getAttribute('position').count, body, roof }])
    const nrm = g.getAttribute('normal'), meta = g.getAttribute('aMeta'), col = g.getAttribute('color')
    let roofOk = false, lo = Infinity, hi = -Infinity
    for (let i = 0; i < nrm.count; i++) {
      if (nrm.getZ(i) > 0.9) roofOk ||= col.getX(i) === 1 && col.getY(i) === 0
      else if (Math.abs(nrm.getZ(i)) < 0.1) { if (meta.getY(i) > 0.5) hi = Math.max(hi, col.getX(i)); else lo = Math.min(lo, col.getX(i)) }
    }
    expect(roofOk).toBe(true)
    expect(lo).toBeLessThan(hi)
  })
})

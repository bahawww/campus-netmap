import * as THREE from 'three'
import { FADE_Z, NEIGHBOR_ALPHA, NEIGHBOR_SHADOW_SCALE, applyMassAlpha, massEdges, neighborAlpha, selAlpha, shadeMass } from '../src/components/massing3d'
import { CAMERA_GLIDE_MS, NEIGHBOR_FADE } from '../src/twinLevel'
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
  it('neighborAlpha: 1 saat mulai, NEIGHBOR_FADE sesudah CAMERA_GLIDE_MS, NEIGHBOR_ALPHA di zoom gedung', () => {
    const lod = 17.5
    expect(neighborAlpha(0, lod - 1, lod)).toBe(1)
    expect(neighborAlpha(CAMERA_GLIDE_MS, lod - 1, lod)).toBeCloseTo(NEIGHBOR_FADE, 6)
    expect(neighborAlpha(Infinity, lod - 1, lod)).toBeCloseTo(NEIGHBOR_FADE, 6)
    expect(neighborAlpha(Infinity, lod + FADE_Z, lod)).toBeCloseTo(NEIGHBOR_ALPHA, 6)
    const mid = neighborAlpha(CAMERA_GLIDE_MS / 2, lod - 1, lod)
    expect(mid).toBeLessThan(1); expect(mid).toBeGreaterThan(NEIGHBOR_FADE)
    let prev = 2
    for (let z = lod; z <= lod + FADE_Z; z += 0.1) { const a = neighborAlpha(Infinity, z, lod); expect(a).toBeLessThanOrEqual(prev + 1e-9); prev = a }
  })
  it('applyMassAlpha: transparent berganti memicu kompilasi ulang (define OPAQUE memaksa alpha 1), bila tidak tetangga tak pernah memudar', () => {
    const m = new THREE.MeshBasicMaterial({ vertexColors: true })
    applyMassAlpha(m, 1)
    expect(m.transparent).toBe(false); expect(m.depthWrite).toBe(true)
    const v0 = m.version
    applyMassAlpha(m, 0.3)
    expect(m.transparent).toBe(true); expect(m.depthWrite).toBe(false); expect(m.opacity).toBe(0.3)
    expect(m.version, 'pekat -> samar harus needsUpdate').toBeGreaterThan(v0)
    const v1 = m.version
    applyMassAlpha(m, 0.08)
    expect(m.version, 'samar -> samar tidak perlu kompilasi ulang').toBe(v1)
    applyMassAlpha(m, 1)
    expect(m.transparent).toBe(false); expect(m.opacity).toBe(1)
    expect(m.version, 'samar -> pekat harus needsUpdate').toBeGreaterThan(v1)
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

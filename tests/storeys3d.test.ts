import { describe, expect, it } from 'vitest'
import { CAP_H, SLAB_H, WALL_FRAC, WALL_GAP, buildStoreys3d, wallQuad } from '../src/components/storeys3d'
import { Z_EXAG, setFloorHeights } from '../src/links'
import type { Building, Rooms } from '../src/types'

const outline = [[110.4, -7.05], [110.4004, -7.05], [110.4004, -7.0504], [110.4, -7.0504]]
const b = { id: 'A', outline, floors: [{ level: 0, height: 4 }, { level: 1, height: 4 }] } as unknown as Building
const room = { type: 'Feature', properties: { id: 'r', building: 'A', level: 1, kind: 'room' }, geometry: { type: 'Polygon', coordinates: [[[110.4001, -7.0501], [110.4002, -7.0501], [110.4002, -7.0502], [110.4001, -7.0502], [110.4001, -7.0501]]] } }
const rooms = { type: 'FeatureCollection', features: [room] } as unknown as Rooms

describe('storeys 3D', () => {
  it('massing: satu balok per gedung sampai atap + tutup status; tinggi mengikuti terurai', () => {
    setFloorHeights([b])
    const f = buildStoreys3d([b], rooms)
    const mass = f.filter((x) => x.properties.kind === 'mass'), cap = f.filter((x) => x.properties.kind === 'cap')
    expect(mass).toHaveLength(1)
    expect(cap).toHaveLength(4) // bingkai atap: 1 segmen per sisi
    const m = mass[0].properties, c = cap[0].properties
    // top = z0·f + offTop + fh·f; k=0 → f=1: 2 lantai × 4 m
    expect(m.z0 + m.offTop + m.fh).toBe(8)
    expect(m.fh * Z_EXAG).toBe(8 * Z_EXAG) // terurai penuh: ikut faktor f
    expect(c.z0 + c.off).toBe(8 - CAP_H)
    expect(c.z0 + c.offTop).toBeGreaterThan(8)
  })
  it('gedung tanpa lantai di atas tanah tidak punya massing', () => {
    const base = { ...b, floors: [{ level: -1, height: 3 }] } as unknown as Building
    setFloorHeights([base])
    expect(buildStoreys3d([base], rooms).filter((x) => x.properties.kind === 'mass')).toHaveLength(0)
  })
  it('pelat tipis per lantai + dinding dengan celah ke lantai di atasnya', () => {
    setFloorHeights([b])
    const f = buildStoreys3d([b], rooms)
    const slabs = f.filter((x) => x.properties.kind === 'slab')
    // style memakai base = z0·f + off, top = z0·f + offTop + fh·f dengan f = Z_EXAG di terurai penuh
    const base = (p: { z0: number; off: number }) => p.z0 * Z_EXAG + p.off
    const topOf = (p: { z0: number; offTop: number; fh: number }) => p.z0 * Z_EXAG + p.offTop + p.fh * Z_EXAG
    expect(slabs.map((s) => [s.properties.level, base(s.properties), topOf(s.properties)])).toEqual([[0, 0, SLAB_H], [1, 4 * Z_EXAG, 4 * Z_EXAG + SLAB_H]])
    const walls1 = f.filter((x) => x.properties.kind === 'wall' && x.properties.level === 1)
    expect(walls1).toHaveLength(4 + 4) // 4 dinding luar + 4 dinding ruangan
    const top = topOf(walls1[0].properties)
    expect(top).toBeCloseTo(4 * Z_EXAG + 4 * Z_EXAG * WALL_FRAC - WALL_GAP, 5) // alas lantai 1 + sebagian tinggi lantai 1, dikurangi celah
    expect(top).toBeLessThan(base(slabs[1].properties) + 4 * Z_EXAG)
  })
  it('lantai pendek: tinggi dinding tidak negatif (minimal 0,5 m tanpa terurai)', () => {
    const low = { ...b, floors: [{ level: 0, height: 1.2 }, { level: 1, height: 1.2 }] } as unknown as Building
    setFloorHeights([low])
    for (const w of buildStoreys3d([low], rooms).filter((x) => x.properties.kind === 'wall')) {
      const p = w.properties
      expect(p.offTop + p.fh - p.off).toBeGreaterThanOrEqual(0.5 - 1e-9) // f = 1 (tanpa terurai); f lebih besar hanya menambah
    }
  })
  it('ruangan hanya digambar di lantainya sendiri; segmen terlalu pendek dibuang', () => {
    setFloorHeights([b])
    expect(buildStoreys3d([b], rooms).filter((x) => x.properties.level === 0 && x.properties.kind === 'wall')).toHaveLength(4)
    expect(wallQuad([0, 0], [0, 0], 0.2)).toBeNull()
  })
})

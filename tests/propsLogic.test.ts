import { describe, expect, it } from 'vitest'
import { mPerDeg, rectRing, type Pt } from '../src/geo'
import { FLOOR_SWATCHES, joinMeta, kbdOf, moveToM, narrowChips, posM, swatchValue } from '../src/components/editor/props/logic'

const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]

describe('logika Properti', () => {
  it('posisi ruangan dalam meter dari pojok barat-daya denah, dan geser per sumbu', () => {
    const outline = rectRing(P(0, 0), P(30, 20)), room = rectRing(P(4, 6), P(10, 9))
    const p = posM(room, outline)
    expect(p.x).toBeCloseTo(4, 2)
    expect(p.y).toBeCloseTo(6, 2)
    const moved = moveToM(room, outline, 'x', 12.5)
    expect(posM(moved, outline).x).toBeCloseTo(12.5, 2)
    expect(posM(moved, outline).y).toBeCloseTo(6, 2)
    expect(posM(moveToM(room, outline, 'y', 1), outline).y).toBeCloseTo(1, 2)
  })
  it('chip penyempit hanya jenis yang ada; jenis yang sudah = seluruh pilihan ditandai', () => {
    const c = narrowChips([['ruangan', ['r1', 'r2']], ['perangkat', []], ['kabel', ['l1']]], 3)
    expect(c.map((x) => x.name)).toEqual(['ruangan', 'kabel'])
    expect(narrowChips([['ruangan', ['r1']]], 1)[0].current).toBe(true)
  })
  it('swatch bawaan disimpan sebagai tanpa warna; ringkasan & kbd', () => {
    const def = '#FFFFFF'
    expect(FLOOR_SWATCHES(def)[0]).toBe(def)
    expect(swatchValue('#ffffff', def)).toBeUndefined()
    expect(swatchValue('#123456', def)).toBe('#123456')
    expect(joinMeta('Ruang', false, '', 'L1')).toBe('Ruang · L1')
    expect(kbdOf('Ctrl+Shift+V')).toBe('ctrl+shift+v')
  })
})

import { describe, expect, it } from 'vitest'
import { dragCorner, planCorners, shiftPlan, unpin } from '../src/plan'
import type { FloorPlan } from '../src/types'

const base: FloorPlan = { file: 'a.png', center: [110, -7], width: 40, ratio: 0.5, rot: 0, opacity: 0.6 }

describe('denah latar: pin sudut', () => {
  it('data lama tanpa corners: sudut diturunkan dari center/width/rot (deterministik)', () => {
    const a = planCorners(base), b = planCorners({ ...base })
    expect(a).toEqual(b)
    expect(a[0][0]).toBeLessThan(a[1][0])
    expect(a[0][1]).toBeGreaterThan(a[3][1])
  })
  it('seret sudut: corners ada, sudut lain tetap, center/width disegarkan', () => {
    const c0 = planCorners(base)
    const p = dragCorner(base, 2, [c0[2][0] + 0.0001, c0[2][1] - 0.0001])
    expect(p.corners).toBeDefined()
    expect(p.corners![0]).toEqual(c0[0])
    expect(p.corners![2]).not.toEqual(c0[2])
    expect(planCorners(p)).toBe(p.corners)
  })
  it('persisten lewat JSON (Yjs menyimpan JSON) dan tetap sama', () => {
    const p = dragCorner(base, 1, [110.0003, -6.9998])
    expect(planCorners(JSON.parse(JSON.stringify(p)))).toEqual(p.corners)
  })
  it('geser seluruh gambar menggeser sudut pin; unpin melepasnya', () => {
    const p = dragCorner(base, 1, [110.0003, -6.9998])
    const s = shiftPlan(p, 0.001, 0.002)
    expect(s.corners![0][0]).toBeCloseTo(p.corners![0][0] + 0.001)
    expect(s.center[1]).toBeCloseTo(p.center[1] + 0.002)
    const u = unpin(s, { width: 10 })
    expect('corners' in u).toBe(false)
    expect(u.width).toBe(10)
  })
})

describe('validasi server: pin sudut', () => {
  it('menerima corners valid dan menolak yang salah', async () => {
    const { checkEntity } = await import('../server/validate.ts')
    const { Doc } = await import('yjs')
    const mk = (plan: unknown) => ({ id: 'b1', name: 'G', center: [110, -7], zoom: 19, outline: [[0, 0], [1, 0], [1, 1]], floors: [{ level: 0, name: 'L1', plan }] })
    const doc = new Doc()
    const good = { ...base, corners: planCorners(base), locked: true }
    expect(checkEntity(doc, 'buildings', 'b1', mk(good))).toBeNull()
    expect(checkEntity(doc, 'buildings', 'b1', mk({ ...good, corners: [[0, 0]] }))).not.toBeNull()
    expect(checkEntity(doc, 'buildings', 'b1', mk({ ...good, locked: 'ya' }))).not.toBeNull()
  })
})

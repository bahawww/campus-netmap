import { describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import { areaM2, bbox, center, distToRing, mPerDeg, open, pointInRing, polysOverlap, rectRing, type Pt } from '../../src/geo'
import { canCut, cutTargets, splitPolygon, splitPreview } from '../../src/split'
import { arbAxisRect, arbLShape, arbOrigin, arbRotatedRect, closeRing } from './_arb'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../../src/dataStore')
const { maps, ydoc, provider, undo } = await import('../../src/collab')

const RUNS = 100

describe('properti splitPolygon & splitRooms (src/split.ts, src/dataSplit.ts)', () => {
  it('splitPolygon: >=2 bagian, >=3 sudut, luas >=0.25 m², tidak saling menimpa, dan konservasi luas (commit c0a3c53)', () => {
    const arbPoly = fc.oneof(arbAxisRect(4, 25), arbRotatedRect(4, 25), arbLShape())
    fc.assert(
      fc.property(
        arbPoly,
        fc.double({ min: 0, max: Math.PI, noNaN: true }),
        fc.double({ min: -0.25, max: 0.25, noNaN: true }),
        (poly, angle, offsetFrac) => {
          const b = bbox(poly)
          const c = center(poly)
          const m = mPerDeg(c[1])
          const diagM = Math.hypot((b.maxX - b.minX) * m.x, (b.maxY - b.minY) * m.y) + 4
          const nx = -Math.sin(angle), ny = Math.cos(angle)
          const off = offsetFrac * Math.min((b.maxX - b.minX) * m.x, (b.maxY - b.minY) * m.y)
          const mx = c[0] + (nx * off) / m.x, my = c[1] + (ny * off) / m.y
          const dx = (Math.cos(angle) * diagM) / m.x, dy = (Math.sin(angle) * diagM) / m.y
          const aPt: Pt = [mx - dx, my - dy]
          const bPt: Pt = [mx + dx, my + dy]

          const pieces = splitPolygon(poly, aPt, bPt)
          if (!pieces) return

          expect(pieces.length).toBeGreaterThanOrEqual(2)
          for (const q of pieces) {
            expect(q.length).toBeGreaterThanOrEqual(3)
            expect(areaM2(q)).toBeGreaterThanOrEqual(0.25 - 1e-6)
          }
          for (let i = 0; i < pieces.length; i++) {
            for (let j = i + 1; j < pieces.length; j++) {
              expect(polysOverlap(pieces[i], pieces[j])).toBe(false)
            }
          }
          const sum = pieces.reduce((s, q) => s + areaM2(q), 0)
          expect(sum).toBeLessThanOrEqual(areaM2(poly) + 1e-2)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('canCut & splitPreview menolak locked, stair, dan void (commit 344727d, c0a3c53)', () => {
    fc.assert(
      fc.property(
        arbOrigin,
        fc.constantFrom<'room' | 'corridor' | 'stair' | 'void'>('room', 'corridor', 'stair', 'void'),
        fc.boolean(),
        (o, kind, locked) => {
          const m = mPerDeg(o[1])
          const r = rectRing(o, [o[0] + 6 / m.x, o[1] + 4 / m.y])
          const allowed = !locked && (kind === 'room' || kind === 'corridor')
          expect(canCut({ id: 'x', kind, locked })).toBe(allowed)
          const rm = { geometry: { coordinates: [closeRing(r)] }, properties: { id: 'x', kind, locked } }
          const a: Pt = [o[0] + 3 / m.x, o[1] - 1 / m.y]
          const b: Pt = [o[0] + 3 / m.x, o[1] + 5 / m.y]
          expect(splitPreview([rm], a, b, ['x'])).toHaveLength(allowed ? 2 : 0)
          expect(cutTargets([rm], a, b, [])).toEqual(allowed ? ['x'] : [])
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('splitRooms memindahkan pintu & memperbarui nama ruangan perangkat secara utuh serta bisa di-undo (commit 13238b7)', async () => {
    const m = mPerDeg(0)
    const P = (x: number, y: number): Pt => [x / m.x, y / m.y]
    const out = rectRing(P(-10, -10), P(30, 30))
    const rPts = rectRing(P(0, 0), P(8, 4))
    provider.synced = true
    provider.disconnect()
    const seedSplit = () => {
      ydoc.transact(() => {
        ;(maps.buildings as never as Map<string, unknown>).clear()
        ;(maps.buildings as never as Map<string, unknown>).set('b1', {
          id: 'b1', name: 'G', center: P(10, 10), outline: out, zoom: 19, floors: [{ level: 0, name: 'L1' }],
        })
        ;(maps.rooms as never as Map<string, unknown>).clear()
        ;(maps.rooms as never as Map<string, unknown>).set('r1', {
          type: 'Feature', geometry: { type: 'Polygon', coordinates: [closeRing(rPts)] },
          properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'Lab' },
        })
        ;(maps.doors as never as Map<string, unknown>).clear()
        ;(maps.doors as never as Map<string, unknown>).set('dr1', {
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: [P(0.4, 0), P(1.2, 0)] },
          properties: { id: 'dr1', building: 'b1', level: 0, room: 'r1', width: 0.8 },
        })
        ;(maps.devices as never as Map<string, unknown>).clear()
        ;(maps.devices as never as Map<string, unknown>).set('dv1', {
          type: 'Feature', geometry: { type: 'Point', coordinates: P(7.5, 2) },
          properties: { id: 'dv1', building: 'b1', level: 0, type: 'switch', name: 'SW1', ip: '10.0.1.10', status: 'up', room: 'Lab' },
        })
        ;(maps.links as never as Map<string, unknown>).clear()
      }, 'seed')
    }
    seedSplit()
    await useDataStore.getState().load()

    fc.assert(
      fc.property(
        fc.double({ min: 1.5, max: 6.5, noNaN: true }),
        (cutX) => {
          seedSplit()

          const S = () => useDataStore.getState()
          const before = JSON.stringify(S().data!.rooms)
          const res = S().splitRooms([{ id: 'r1', a: P(cutX, -1), b: P(cutX, 5) }])
          expect(res[0].ok).toBe(true)
          const dr = S().data!.doors.features.find((d) => d.properties.id === 'dr1')!
          const ownerRoom = S().data!.rooms.features.find((r) => r.properties.id === dr.properties.room)!
          const mid: Pt = [(dr.geometry.coordinates[0][0] + dr.geometry.coordinates[1][0]) / 2, (dr.geometry.coordinates[0][1] + dr.geometry.coordinates[1][1]) / 2]
          expect(distToRing(mid, open(ownerRoom.geometry.coordinates[0]))).toBeLessThan(1e-7)

          const dv = S().data!.devices.features.find((d) => d.properties.id === 'dv1')!
          const devRoom = S().data!.rooms.features.find((r) => pointInRing(dv.geometry.coordinates as Pt, open(r.geometry.coordinates[0])))!
          expect(dv.properties.room).toBe(devRoom.properties.name)

          undo()
          expect(JSON.stringify(S().data!.rooms)).toBe(before)
        },
      ),
      { numRuns: 30 },
    )
  })

  // BUG NYATA di src/dataSplit.ts:38:
  // `const names = new Set(d0.rooms.features.map((x) => x.properties.name))` direset di setiap iterasi `for (const c of cuts)`.
  // Contoh balasan minimal: dua ruangan berbeda dengan nama sama ('Lab') dipotong bersamaan dalam satu splitRooms([cut1, cut2]).
  // Keduanya menghasilkan bagian baru bernama 'Lab (2)' (nama ganda).
  it.fails('BUG: memotong dua ruangan bernama sama dalam satu batch harus menghasilkan nama unik', () => {
    const m = mPerDeg(0)
    const P = (x: number, y: number): Pt => [x / m.x, y / m.y]
    const out = rectRing(P(-10, -10), P(30, 30))
    provider.synced = true
    provider.disconnect()
    ydoc.transact(() => {
      ;(maps.buildings as never as Map<string, unknown>).clear()
      ;(maps.buildings as never as Map<string, unknown>).set('b1', {
        id: 'b1', name: 'G', center: P(10, 10), outline: out, zoom: 19, floors: [{ level: 0, name: 'L1' }],
      })
      ;(maps.rooms as never as Map<string, unknown>).clear()
      ;(maps.rooms as never as Map<string, unknown>).set('r1', {
        type: 'Feature', geometry: { type: 'Polygon', coordinates: [closeRing(rectRing(P(0, 0), P(4, 2)))] },
        properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'Lab' },
      })
      ;(maps.rooms as never as Map<string, unknown>).set('r2', {
        type: 'Feature', geometry: { type: 'Polygon', coordinates: [closeRing(rectRing(P(6, 0), P(10, 2)))] },
        properties: { id: 'r2', building: 'b1', level: 0, kind: 'room', name: 'Lab' },
      })
      ;(maps.doors as never as Map<string, unknown>).clear()
      ;(maps.devices as never as Map<string, unknown>).clear()
      ;(maps.links as never as Map<string, unknown>).clear()
    }, 'seed')
    void useDataStore.getState().load()

    useDataStore.getState().splitRooms([
      { id: 'r1', a: P(2, -1), b: P(2, 3) },
      { id: 'r2', a: P(8, -1), b: P(8, 3) },
    ])
    const newPieces = useDataStore.getState().data!.rooms.features.filter((r) => r.properties.name !== 'Lab')
    const names = newPieces.map((r) => r.properties.name)
    expect(new Set(names).size).toBe(names.length)
  })
})

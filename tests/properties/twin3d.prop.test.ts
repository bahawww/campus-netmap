import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  BOOKMARK_MAX, addBookmark, clampExplode, floorTier, nextExplodePreset, type CamBookmark, type ViewMode,
} from '../../src/components/twin3d'
import { EXPLODE_DEFAULT, EXPLODE_MAX } from '../../src/links'
import { buildingHealth, countStatus, effStatus, type LiveState } from '../../src/live'
import { classifyTopology, patternHealth } from '../../src/topology/classify'
import { type TEdge, type TNode } from '../../src/topology/layout'
import { buildGraph, impactOf } from '../../server/graph'
import { findSpof } from '../../src/analysis'
import type { Devices, Link } from '../../src/types'

const RUNS = 120

describe('properti twin3d, status live & graf topologi (src/components/twin3d.ts, src/live.ts, src/topology/*, src/analysis.ts)', () => {
  it('pemeriksaan exhaustif floorTier pada semua kombinasi (mode × activeBuilding × level × curLevel)', () => {
    // Domain diskret kecil: 3 × 2 × 6 × 6 = 216 kasus lengkap
    const modes: ViewMode[] = ['terurai', 'tembus', 'potong']
    for (const mode of modes) {
      for (const active of [false, true]) {
        for (let lv = -1; lv <= 4; lv++) {
          for (let cur = -1; cur <= 4; cur++) {
            const tier = floorTier(mode, active, lv, cur)
            if (!active) expect(tier).toBe(0)
            else if (lv === cur) expect(tier).toBe(1)
            else if (mode === 'tembus') expect(tier).toBe(2)
            else if (lv > cur) expect(tier).toBe(mode === 'potong' ? 3 : 2)
            else expect(tier).toBe(0)
          }
        }
      }
    }
  })

  it('clampExplode, nextExplodePreset, dan addBookmark memenuhi batas domain', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.double({ min: -50, max: 50 }), fc.constant(NaN), fc.constant(Infinity)),
        (k) => {
          const c = clampExplode(k)
          expect(c).toBeGreaterThanOrEqual(0)
          expect(c).toBeLessThanOrEqual(EXPLODE_MAX)
          if (!Number.isFinite(k)) expect(c).toBe(EXPLODE_DEFAULT)
        },
      ),
      { numRuns: RUNS },
    )

    // Siklus lengkap preset: 0 -> 1 -> 2 -> 3 -> 0
    expect(nextExplodePreset(0)).toBe(1)
    expect(nextExplodePreset(1)).toBe(2)
    expect(nextExplodePreset(2)).toBe(EXPLODE_MAX)
    expect(nextExplodePreset(EXPLODE_MAX)).toBe(0)

    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), (n) => {
        let list: CamBookmark[] = []
        for (let i = 0; i < n; i++) {
          list = addBookmark(list, { id: `bm-${i}`, name: `B${i}`, center: [110, -7], zoom: 18, pitch: 50, bearing: 0 })
        }
        expect(list.length).toBe(Math.min(n, BOOKMARK_MAX))
        expect(list[0].id).toBe(`bm-${n - 1}`)
      }),
      { numRuns: 30 },
    )
  })

  it('model status tunggal up|down|none: countStatus partisi total, sim mengalahkan live, unknown saat tanpa pemantauan (commit c66cc5d, a2cede9)', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.string({ minLength: 1, maxLength: 5 }),
            status: fc.constantFrom<'up' | 'down'>('up', 'down'),
            sim: fc.boolean(),
            live: fc.constantFrom<'up' | 'down' | undefined>('up', 'down', undefined),
          }),
          { maxLength: 20 },
        ),
        (raw) => {
          const devs = raw.map((r, i) => ({ id: `d-${i}`, status: r.status, sim: r.sim }))
          const live: Record<string, LiveState> = {}
          raw.forEach((r, i) => {
            if (r.live) live[`d-${i}`] = { status: r.live, since: 1, last: 1 }
          })
          for (const d of devs) {
            const eff = effStatus(d, live)
            expect(['up', 'down', 'none']).toContain(eff)
            if (d.sim) expect(eff).toBe(d.status)
          }
          const c = countStatus(devs, live)
          expect(c.up + c.down + c.none).toBe(c.total)
          expect(c.monitored).toBe(c.up + c.down)
          const h = buildingHealth(c)
          if (c.monitored === 0) expect(h).toBe('unknown')
          else if (c.down === 0) expect(h).toBe('online')
          else if (c.up === 0) expect(h).toBe('down')
          else expect(h).toBe('warning')
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('classifyTopology deterministik terhadap permutasi input dan patternHealth konsisten (commit 4ccf172, 3fc25c5, c66cc5d)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 12 }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 11 }), fc.integer({ min: 0, max: 11 })), { maxLength: 20 }),
        fc.infiniteStream(fc.integer({ min: 0, max: 1000 })),
        (n, rawPairs, rng) => {
          const nodes: TNode[] = Array.from({ length: n }, (_, i) => ({
            id: `n${i}`, name: `N${i}`, tier: i === 0 ? 0 : i % 3 === 1 ? 1 : 2,
          }))
          const edges: TEdge[] = rawPairs.map(([a, b], i) => ({
            id: `e${i}`, a: `n${a % n}`, b: `n${b % n}`,
          }))

          const c1 = classifyTopology(nodes, edges)
          const sNodes = [...nodes], sEdges = [...edges]
          for (let i = sNodes.length - 1; i > 0; i--) {
            const j = rng.next().value % (i + 1)
            ;[sNodes[i], sNodes[j]] = [sNodes[j], sNodes[i]]
          }
          for (let i = sEdges.length - 1; i > 0; i--) {
            const j = rng.next().value % (i + 1)
            ;[sEdges[i], sEdges[j]] = [sEdges[j], sEdges[i]]
          }
          expect(JSON.stringify(classifyTopology(sNodes, sEdges))).toBe(JSON.stringify(c1))

          for (const p of c1.patterns) {
            expect(patternHealth(p, edges, () => 'none').health).toBe('unknown')
            expect(patternHealth(p, edges, () => 'up').health).toBe('ok')
            expect(patternHealth(p, edges, () => 'down').health).toBe('down')
          }
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('findSpof: setiap bridge tidak punya kabel paralel dan memutusnya menambah komponen; impactOf tepat', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 12 }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 11 }), fc.integer({ min: 0, max: 11 })), { minLength: 1, maxLength: 18 }),
        (n, rawPairs) => {
          const devices: Devices = {
            type: 'FeatureCollection',
            features: Array.from({ length: n }, (_, i) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [110.43 + i * 1e-4, -7.05] },
              properties: { id: `n${i}`, building: 'b1', level: 0, type: i === 0 ? 'router' : 'switch', name: `N${i}`, ip: '', status: 'up', room: '' },
            })),
          }
          const links: Link[] = rawPairs
            .filter(([a, b]) => a % n !== b % n)
            .map(([a, b], i) => ({ id: `e${i}`, a: `n${a % n}`, b: `n${b % n}`, kind: 'utp' }))

          const g = buildGraph(devices, links)
          const spof = findSpof(g)

          const compCount = (skipEdge?: string) => {
            const seen = new Set<string>()
            let cnt = 0
            for (const id of g.nodes()) {
              if (seen.has(id)) continue
              cnt++
              const st = [id]
              seen.add(id)
              while (st.length) {
                const u = st.pop()!
                g.forEachEdge(u, (k, _a, s, t) => {
                  if (k === skipEdge) return
                  const v = s === u ? t : s
                  if (!seen.has(v)) { seen.add(v); st.push(v) }
                })
              }
            }
            return cnt
          }

          const baseComps = compCount()
          for (const eId of spof.links) {
            const u = g.source(eId), v = g.target(eId)
            expect(g.edges(u, v)).toHaveLength(1)
            expect(compCount(eId)).toBe(baseComps + 1)
          }

          // Uji impactOf bila node non-root dihapus
          if (n >= 2) {
            const imp = impactOf(g, devices, ['n1'])
            for (const aff of imp.affected) {
              expect(aff).not.toBe('n0')
              expect(aff).not.toBe('n1')
            }
          }
        },
      ),
      { numRuns: RUNS },
    )
  })
})

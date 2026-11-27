import { describe, expect, it } from 'vitest'
import { classifyTopology, patternHealth, type PatternKind } from '../src/topology/classify'
import type { TEdge, TNode } from '../src/topology/layout'

// r = router (tier 0), s = switch (1), a = AP (2)
const N = (...ids: string[]): TNode[] => ids.map((id) => ({ id, name: id, tier: id[0] === 'r' ? 0 : id[0] === 's' ? 1 : 2 }))
const E = (...pairs: string[]): TEdge[] => pairs.map((p, i) => { const [a, b] = p.split('-'); return { id: `e${i}`, a, b } })
const kinds = (n: TNode[], e: TEdge[]) => classifyTopology(n, e).patterns.map((p) => p.kind).sort() as PatternKind[]

describe('deteksi pola topologi', () => {
  it('star: satu switch dengan 4 AP', () => {
    const c = classifyTopology(N('s1', 'a1', 'a2', 'a3', 'a4'), E('s1-a1', 's1-a2', 's1-a3', 's1-a4'))
    expect(c.patterns).toMatchObject([{ kind: 'star', hub: 's1', members: ['s1', 'a1', 'a2', 'a3', 'a4'] }])
    expect(c.overall).toBe('Star')
  })

  it('ring: 4 switch melingkar, uplink router tidak menggagalkan', () => {
    const c = classifyTopology(N('r1', 's1', 's2', 's3', 's4'), E('s1-s2', 's2-s3', 's3-s4', 's4-s1', 'r1-s1', 'r1-s3'))
    expect(c.kinds).toEqual(['ring'])
    expect(c.patterns[0].members).toHaveLength(4)
  })

  it('ring: siklus yang memuat router tetap dilaporkan ring', () => {
    expect(kinds(N('r1', 's1', 's2'), E('r1-s1', 's1-s2', 's2-r1'))).toEqual(['ring'])
    const c = classifyTopology(N('r1', 's1', 's2', 's3'), E('r1-s1', 's1-s2', 's2-s3', 's3-r1'))
    expect(c.patterns).toMatchObject([{ kind: 'ring', members: ['r1', 's1', 's2', 's3'] }])
    expect(c.patterns[0].edges).toHaveLength(4)
  })

  it('bus: daisy chain switch dengan AP menggantung tetap satu rantai', () => {
    const c = classifyTopology(N('r1', 's1', 's2', 's3', 'a1', 'a2'), E('r1-s1', 's1-s2', 's2-s3', 's1-a1', 's2-a2'))
    const bus = c.patterns.find((p) => p.kind === 'bus')!
    expect(bus.members).toEqual(['r1', 's1', 's2', 's3'])
    expect(bus.edges).toEqual(['e0', 'e1', 'e2'])
  })

  it('rantai pendek (3 perangkat) bukan bus', () => {
    expect(kinds(N('r1', 's1', 's2'), E('r1-s1', 's1-s2'))).toEqual([])
  })

  it('mesh: full mesh 4 switch', () => {
    const c = classifyTopology(N('s1', 's2', 's3', 's4'), E('s1-s2', 's1-s3', 's1-s4', 's2-s3', 's2-s4', 's3-s4'))
    expect(c.patterns).toMatchObject([{ kind: 'mesh', full: true }])
    expect(c.overall).toBe('Mesh')
  })

  it('tree: core switch → 2 switch akses masing-masing dengan 3 AP', () => {
    const c = classifyTopology(N('s0', 's1', 's2', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6'), E('s0-s1', 's0-s2', 's1-a1', 's1-a2', 's1-a3', 's2-a4', 's2-a5', 's2-a6'))
    expect(c.kinds).toEqual(['star', 'tree'])
    expect(c.overall).toBe('Tree') // star di dalam tree = star bertingkat
  })

  it('hybrid: ring dengan star di salah satu anggota', () => {
    const c = classifyTopology(N('s1', 's2', 's3', 'a1', 'a2', 'a3'), E('s1-s2', 's2-s3', 's3-s1', 's1-a1', 's1-a2', 's1-a3'))
    expect(c.overall).toBe('Hybrid (Ring + Star)')
  })

  it('p2p, terisolasi, kabel ganda, dan deterministik', () => {
    const n = N('s1', 's2', 's9'), e = E('s1-s2', 's2-s1')
    const c = classifyTopology(n, e)
    expect(c.patterns).toMatchObject([{ kind: 'p2p', edges: ['e0', 'e1'] }])
    expect(c.isolated).toEqual(['s9'])
    expect(classifyTopology([...n].reverse(), [...e].reverse())).toEqual(c)
  })

  it('kesehatan: hub star mati = terpisah, satu AP mati = berkurang', () => {
    const e = E('s1-a1', 's1-a2', 's1-a3')
    const p = classifyTopology(N('s1', 'a1', 'a2', 'a3'), e).patterns[0]
    expect(patternHealth(p, e, (id) => (id !== 's1' ? 'up' : 'down')).health).toBe('split')
    expect(patternHealth(p, e, (id) => (id !== 'a1' ? 'up' : 'down'))).toEqual({ health: 'degraded', detail: '1 DOWN' })
    expect(patternHealth(p, e, () => 'down').health).toBe('down')
    expect(patternHealth(p, e, () => 'up').health).toBe('ok')
    // tidak dipantau = tidak diketahui: bukan ok, bukan down
    expect(patternHealth(p, e, () => 'none')).toEqual({ health: 'unknown', detail: '' })
    expect(patternHealth(p, e, (id) => (id === 'a1' ? 'none' : 'up'))).toEqual({ health: 'ok', detail: '1 tidak dipantau' })
    expect(patternHealth(p, e, (id) => (id === 'a1' ? 'down' : 'none')).health).toBe('degraded')
  })

  it('kesehatan ring: dua anggota tak bersebelahan mati = terpisah', () => {
    const e = E('s1-s2', 's2-s3', 's3-s4', 's4-s1')
    const p = classifyTopology(N('s1', 's2', 's3', 's4'), e).patterns[0]
    expect(patternHealth(p, e, (id) => (id !== 's1' && id !== 's3' ? 'up' : 'down')).health).toBe('split')
    expect(patternHealth(p, e, (id) => (id !== 's1' && id !== 's2' ? 'up' : 'down')).health).toBe('degraded')
  })
})

describe('acak', () => {
  it('500 graf acak: tidak crash, deterministik, anggota & kabel pola valid', () => {
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let t = 0; t < 500; t++) {
      const n = 2 + Math.floor(rnd() * 25)
      const nodes = N(...Array.from({ length: n }, (_, i) => `${'rsa'[Math.floor(rnd() * 3)]}${i}`))
      const edges: TEdge[] = Array.from({ length: Math.floor(rnd() * n * 1.6) }, (_, i) => ({ id: `e${i}`, a: nodes[Math.floor(rnd() * n)].id, b: nodes[Math.floor(rnd() * n)].id }))
      const c = classifyTopology(nodes, edges)
      expect(classifyTopology([...nodes].reverse(), [...edges].reverse())).toEqual(c)
      const ids = new Set(nodes.map((x) => x.id)), eids = new Set(edges.map((e) => e.id))
      for (const p of c.patterns) { expect(p.members.every((m) => ids.has(m))).toBe(true); expect(p.edges.every((e) => eids.has(e))).toBe(true) }
    }
  })
})

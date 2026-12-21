import { biconnected, findRings, type TEdge, type TNode } from '../../src/topology/rings'
import { classifyTopology } from '../../src/topology/classify'
import { tidy, type LNode } from '../../src/topology/tidy'

describe('rings, classify & tidy invariants', () => {
  it('biconnected handles a 20,000-node chain iteratively without stack overflow', () => {
    const n = 20_000
    const ids = Array.from({ length: n }, (_, i) => `n${String(i).padStart(5, '0')}`)
    const edges: TEdge[] = Array.from({ length: n - 1 }, (_, i) => ({
      id: `e${i}`,
      a: ids[i],
      b: ids[i + 1],
    }))
    const { blocks } = biconnected(ids, edges)
    expect(blocks.length).toBe(n - 1)
    for (const blk of blocks) expect(blk.length).toBe(1)
  })

  it('findRings finds cycles accurately with parallel edges and router uplinks', () => {
    const nodes: TNode[] = [
      { id: 'r1', name: 'R1', tier: 0 },
      { id: 's1', name: 'S1', tier: 1 },
      { id: 's2', name: 'S2', tier: 1 },
      { id: 's3', name: 'S3', tier: 1 },
    ]
    const edges: TEdge[] = [
      { id: 'e1', a: 's1', b: 's2' },
      { id: 'e2', a: 's2', b: 's3' },
      { id: 'e3', a: 's3', b: 's1' },
      { id: 'e4', a: 's1', b: 's2' },
      { id: 'e5', a: 'r1', b: 's1' },
    ]
    const rings = findRings(nodes, edges)
    expect(rings).toHaveLength(1)
    expect([...rings[0].members].sort()).toEqual(['s1', 's2', 's3'])
  })

  it('classifyTopology produces collision-free kind:sortedIds pattern IDs', () => {
    const nodes: TNode[] = [
      { id: 'r1', name: 'R1', tier: 0 },
      { id: 's1', name: 'S1', tier: 1 },
      { id: 's2', name: 'S2', tier: 1 },
      { id: 's3', name: 'S3', tier: 1 },
      { id: 'a1', name: 'A1', tier: 2 },
      { id: 'a2', name: 'A2', tier: 2 },
      { id: 'a3', name: 'A3', tier: 2 },
      { id: 's4', name: 'S4', tier: 1 },
      { id: 's5', name: 'S5', tier: 1 },
      { id: 's6', name: 'S6', tier: 1 },
    ]
    const edges: TEdge[] = [
      { id: 'e1', a: 's1', b: 's2' },
      { id: 'e2', a: 's2', b: 's3' },
      { id: 'e3', a: 's3', b: 's1' },
      { id: 'e4', a: 's1', b: 'a1' },
      { id: 'e5', a: 's1', b: 'a2' },
      { id: 'e6', a: 's1', b: 'a3' },
      { id: 'e7', a: 'r1', b: 's4' },
      { id: 'e8', a: 's4', b: 's5' },
      { id: 'e9', a: 's5', b: 's6' },
      { id: 'e10', a: 's6', b: 'r1' },
    ]
    const c = classifyTopology(nodes, edges)
    const ids = c.patterns.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const p of c.patterns) {
      expect(p.id).toBe(`${p.kind}:${[...p.members].sort().join(',')}`)
    }
  })

  it('classifyTopology does not skip a full mesh when a switch ring attaches to a router', () => {
    const nodes: TNode[] = [
      { id: 'r1', name: 'R1', tier: 0 },
      { id: 's1', name: 'S1', tier: 1 },
      { id: 's2', name: 'S2', tier: 1 },
      { id: 's3', name: 'S3', tier: 1 },
    ]
    const edges: TEdge[] = [
      { id: 'e1', a: 's1', b: 's2' },
      { id: 'e2', a: 's2', b: 's3' },
      { id: 'e3', a: 's3', b: 's1' },
      { id: 'e4', a: 'r1', b: 's1' },
      { id: 'e5', a: 'r1', b: 's2' },
      { id: 'e6', a: 'r1', b: 's3' },
    ]
    const c = classifyTopology(nodes, edges)
    const mesh = c.patterns.find((p) => p.kind === 'mesh')
    expect(mesh).toBeDefined()
    expect(mesh!.full).toBe(true)
    expect(mesh!.id).toBe('mesh:r1,s1,s2,s3')
  })

  it('classifyTopology does not skip a non-full switch mesh when attached to a router ring', () => {
    const nodes: TNode[] = [
      { id: 'r1', name: 'R1', tier: 0 },
      { id: 'r2', name: 'R2', tier: 0 },
      { id: 'r3', name: 'R3', tier: 0 },
      { id: 's1', name: 'S1', tier: 1 },
      { id: 's2', name: 'S2', tier: 1 },
      { id: 's3', name: 'S3', tier: 1 },
      { id: 's4', name: 'S4', tier: 1 },
    ]
    const edges: TEdge[] = [
      { id: 'r12', a: 'r1', b: 'r2' },
      { id: 'r23', a: 'r2', b: 'r3' },
      { id: 'r31', a: 'r3', b: 'r1' },
      { id: 's12', a: 's1', b: 's2' },
      { id: 's23', a: 's2', b: 's3' },
      { id: 's34', a: 's3', b: 's4' },
      { id: 's41', a: 's4', b: 's1' },
      { id: 's13', a: 's1', b: 's3' },
      { id: 'rs1', a: 'r1', b: 's1' },
      { id: 'rs2', a: 'r2', b: 's2' },
    ]
    const c = classifyTopology(nodes, edges)
    expect(c.patterns.some((p) => p.kind === 'ring' && p.members.includes('r1'))).toBe(true)
    expect(c.patterns.some((p) => p.kind === 'mesh')).toBe(true)
  })

  it('tidy runs in O(n) on a deep chain of 2,000 nodes', () => {
    let cur: LNode = { id: 'n1999', kids: [] }
    for (let i = 1998; i >= 0; i--) cur = { id: `n${i}`, kids: [cur] }
    const start = Date.now()
    const placed = tidy([cur])
    const elapsedMs = Date.now() - start
    expect(placed.size).toBe(2000)
    expect(elapsedMs).toBeLessThan(1000)
  })
})

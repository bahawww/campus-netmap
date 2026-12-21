import { MultiUndirectedGraph as Graph } from 'graphology' // impor bernama: default import di tsconfig.node (nodenext) bertipe namespace

// Graf topologi bersama server dan klien (src/analysis.ts meng-import dari sini): simpul = perangkat, sisi = kabel. Memakai graphology.
// Tanpa import dari src/: image produksi tidak menyalin src/. Tipe struktural, jadi FeatureCollection klien dan readTopo() server sama-sama cocok.
type GDev = { properties: { id: string; type?: string; poweredBy?: string } }
type GLink = { id: string; a: string; b: string; kind?: string }
export interface GDevices<D extends GDev = GDev> { features: D[] }

// Peringkat perangkat untuk memilih akar lokal pada komponen tanpa router.
// Patch panel bersifat pasif sehingga tidak pernah menjadi akar atau hasil ping/affected.
const ROOT_TIER: Record<string, number> = { router: 5, switch: 4, server: 3, ap: 2, ups: 1 }

/** weight: bobot kabel (klien: panjang jalur dalam meter, lihat src/analysis.ts). Bawaan 1: cukup untuk keterjangkauan. */
export function buildGraph<D extends GDev, L extends GLink>(devices: GDevices<D>, links: L[], weight: (l: L, a: D, b: D) => number = () => 1) {
  const g = new Graph()
  const pos = new Map(devices.features.map((f) => [f.properties.id, f]))
  devices.features.forEach((f) => g.addNode(f.properties.id))
  for (const l of links) {
    const a = pos.get(l.a), b = pos.get(l.b)
    if (!a || !b || l.a === l.b) continue
    g.addEdgeWithKey(l.id, l.a, l.b, { weight: weight(l, a, b), kind: l.kind })
  }
  return g
}

export interface Impact { affected: string[]; lostLinks: string[]; roots: number }

function componentRoots(g: Graph, type: Map<string, string | undefined>): string[] {
  const seen = new Set<string>()
  const roots: string[] = []
  for (const start of g.nodes()) {
    if (seen.has(start)) continue
    const comp: string[] = []
    const stack = [start]
    seen.add(start)
    while (stack.length) {
      const u = stack.pop()!
      comp.push(u)
      g.forEachNeighbor(u, (v) => {
        if (!seen.has(v)) { seen.add(v); stack.push(v) }
      })
    }
    const routers = comp.filter((id) => type.get(id) === 'router')
    if (routers.length) {
      roots.push(...routers)
      continue
    }
    // Komponen tanpa router: pilih perangkat aktif berperingkat tertinggi (switch > server > ap > ups), lalu derajat tertinggi, lalu id
    const candidates = comp.filter((id) => {
      const t = type.get(id)
      return t !== 'patch' && (t === undefined || t in ROOT_TIER)
    })
    candidates.sort((x, y) => {
      const tx = ROOT_TIER[type.get(x) ?? ''] ?? 0
      const ty = ROOT_TIER[type.get(y) ?? ''] ?? 0
      return ty - tx || g.degree(y) - g.degree(x) || x.localeCompare(y)
    })
    if (candidates[0]) roots.push(candidates[0])
  }
  return roots
}

function powerCascade(devices: GDevices, skip: Set<string>): Set<string> {
  const kids = new Map<string, string[]>()
  for (const f of devices.features) {
    const src = f.properties.poweredBy
    if (!src || src === f.properties.id) continue
    const list = kids.get(src)
    if (list) list.push(f.properties.id)
    else kids.set(src, [f.properties.id])
  }
  const down = new Set<string>()
  const stack = [...skip]
  while (stack.length) {
    const u = stack.pop()!
    for (const child of kids.get(u) ?? []) {
      if (skip.has(child) || down.has(child)) continue
      down.add(child)
      stack.push(child)
    }
  }
  return down
}

// Dampak jika perangkat mati (dead) dan/atau kabel putus (deadLinks): perangkat aktif yang kehilangan daya (poweredBy) atau keterjangkauan ke akar komponen
export function impactOf(g: Graph, devices: GDevices, dead: string[], deadLinks: string[] = []): Impact {
  const type = new Map(devices.features.map((f) => [f.properties.id, f.properties.type]))
  const roots = componentRoots(g, type)
  const cut = new Set(deadLinks)
  const skip = new Set(dead)
  const poweredDown = powerCascade(devices, skip)
  const blocked = new Set([...skip, ...poweredDown])
  // per kabel (bukan per tetangga): putus satu dari dua kabel paralel tidak memutus jalur. Node pasif (patch) tetap dilewati traversal fisik.
  const reach = (stop: Set<string>, cutLinks: Set<string>) => {
    const seen = new Set<string>()
    const stack = roots.filter((r) => !stop.has(r) && g.hasNode(r))
    stack.forEach((r) => seen.add(r))
    while (stack.length) g.forEachEdge(stack.pop()!, (k, _a, s, t) => {
      if (cutLinks.has(k)) return
      for (const n of [s, t]) if (!stop.has(n) && !seen.has(n)) { seen.add(n); stack.push(n) }
    })
    return seen
  }
  const before = reach(new Set(), new Set())
  const after = reach(blocked, cut)
  const affectedSet = new Set<string>()
  for (const id of before) {
    if (!after.has(id) && !skip.has(id) && type.has(id) && type.get(id) !== 'patch') affectedSet.add(id)
  }
  for (const id of poweredDown) {
    if (type.has(id) && type.get(id) !== 'patch') affectedSet.add(id)
  }
  const lostLinks: string[] = []
  g.forEachEdge((k, _a, s, t) => { if (cut.has(k) || skip.has(s) || skip.has(t)) lostLinks.push(k) })
  return { affected: [...affectedSet], lostLinks, roots: roots.length }
}

/** Korelasi root cause dari set perangkat DOWN. Akar: X down dan tidak terdampak oleh perangkat down lain.
 *  parent: perangkat down → akar yang (sendirian) memutusnya. */
export function rootCause(g: Graph, devices: GDevices, down: string[]) {
  const roots = down.filter((x) => !impactOf(g, devices, down.filter((y) => y !== x)).affected.includes(x))
  const isDown = new Set(down), parent = new Map<string, string>()
  for (const r of roots) for (const id of impactOf(g, devices, [r]).affected) if (isDown.has(id) && !parent.has(id)) parent.set(id, r)
  // shortcut: perangkat yang hanya putus oleh gabungan dua akar (dual-homed) bukan akar dan bukan anak; tampil sebagai alarm sendiri.
  return { roots, parent }
}

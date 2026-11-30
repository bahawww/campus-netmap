import { MultiUndirectedGraph as Graph } from 'graphology' // impor bernama: default import di tsconfig.node (nodenext) bertipe namespace

// Graf topologi bersama server dan klien (src/analysis.ts meng-import dari sini): simpul = perangkat, sisi = kabel. Memakai graphology.
// Tanpa import dari src/: image produksi tidak menyalin src/. Tipe struktural, jadi FeatureCollection klien dan readTopo() server sama-sama cocok.
type GDev = { properties: { id: string; type?: string } }
type GLink = { id: string; a: string; b: string; kind?: string }
export interface GDevices<D extends GDev = GDev> { features: D[] }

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
// Dampak jika perangkat mati (dead) dan/atau kabel putus (deadLinks): perangkat yang tadinya terhubung ke router dan sekarang tidak lagi
export function impactOf(g: Graph, devices: GDevices, dead: string[], deadLinks: string[] = []): Impact {
  const type = new Map(devices.features.map((f) => [f.properties.id, f.properties.type]))
  let roots = devices.features.filter((f) => f.properties.type === 'router').map((f) => f.properties.id)
  if (!roots.length) { // tanpa router di data: simpul dengan kabel terbanyak dianggap pusat
    const top = [...g.nodes()].sort((x, y) => g.degree(y) - g.degree(x))[0]
    roots = top ? [top] : []
  }
  const cut = new Set(deadLinks)
  // per kabel (bukan per tetangga): putus satu dari dua kabel paralel tidak memutus jalur
  const reach = (skip: Set<string>, cutLinks: Set<string>) => {
    const seen = new Set<string>()
    const stack = roots.filter((r) => !skip.has(r) && g.hasNode(r))
    stack.forEach((r) => seen.add(r))
    while (stack.length) g.forEachEdge(stack.pop()!, (k, _a, s, t) => {
      if (cutLinks.has(k)) return
      for (const n of [s, t]) if (!skip.has(n) && !seen.has(n)) { seen.add(n); stack.push(n) }
    })
    return seen
  }
  const before = reach(new Set(), new Set()), skip = new Set(dead), after = reach(skip, cut)
  const affected = [...before].filter((id) => !after.has(id) && !skip.has(id) && type.has(id))
  const lostLinks: string[] = []
  g.forEachEdge((k, _a, s, t) => { if (cut.has(k) || skip.has(s) || skip.has(t)) lostLinks.push(k) })
  return { affected, lostLinks, roots: roots.length }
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

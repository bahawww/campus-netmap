import type { Doc } from 'yjs'
import { db } from './db.ts'
import { listAlarms, type Alarm } from './alarms.ts'
import { buildGraph, impactOf, rootCause } from './graph.ts'
import {
  bname, cableM, clean, floorName, frameOf, freeIp, linkInfo, ll, pointOf, portUse, props, r2,
  RefError, resolveBuilding, resolveDevice, roomsAt, S, validateMap, Work, type Building, type Obj,
} from './mcpMap.ts'

// Logika Digital Twin, Topologi, Status Live, Analisis Dampak, Jalur Terpendek, dan Saran Perbaikan untuk MCP.
// Semua fungsi baca bersifat read-only, ringkas, dan dirancang agar model AI ringan pun mudah memahami hasil tanpa parsing berat.

interface LiveEntry { status: 'up' | 'down'; rtt?: number; since?: number; last?: number }

function readLiveMap(): Map<string, LiveEntry> {
  const out = new Map<string, LiveEntry>()
  try {
    const rows = db.prepare('SELECT id, data FROM device_status').all() as { id: string; data: string }[]
    for (const r of rows) {
      try {
        const d = JSON.parse(r.data) as LiveEntry
        if (d.status === 'up' || d.status === 'down') out.set(r.id, d)
      } catch { /* abaikan baris rusak */ }
    }
  } catch { /* pengujian tanpa DB siap */ }
  return out
}

function readActiveAlarms(): Alarm[] {
  try { return listAlarms(['open', 'ack'], 200) } catch { return [] }
}

function liveStatusOf(d: unknown, live: Map<string, LiveEntry>): { status: 'up' | 'down' | 'unknown'; rttMs?: number; since?: number; simulated?: boolean } {
  const p = props(d), id = S(p.id)
  if (p.sim) return { status: p.status === 'down' ? 'down' : 'up', simulated: true }
  const e = live.get(id)
  if (e) return clean({ status: e.status, rttMs: e.rtt !== undefined ? r2(e.rtt) : undefined, since: e.since }) as { status: 'up' | 'down'; rttMs?: number; since?: number }
  return { status: 'unknown' }
}

function buildTopoGraph(w: Work) {
  const features = w.values('devices').map((d) => {
    const p = props(d)
    return { properties: { id: S(p.id), type: S(p.type), ...(p.poweredBy ? { poweredBy: S(p.poweredBy) } : {}) } }
  })
  const links = (w.values('links') as Obj[]).map((l) => ({ id: S(l.id), a: S(l.a), b: S(l.b), kind: S(l.kind) }))
  const g = buildGraph({ features }, links, (l) => {
    const raw = w.get('links', l.id) as Obj | undefined
    return raw ? Math.max(0.1, cableM(w, raw)?.total ?? 1) : 1
  })
  return { g, features, links }
}

// Dijkstra terboboti jarak kabel (cableM) di graf tak berarah multigraf
function shortestPath(w: Work, fromId: string, toId: string): { nodes: string[]; links: string[]; totalCableM: number; totalFlatM: number } | null {
  if (fromId === toId) return { nodes: [fromId], links: [], totalCableM: 0, totalFlatM: 0 }
  const adj = new Map<string, { to: string; linkId: string; weight: number; flat: number }[]>()
  for (const l of w.values('links') as Obj[]) {
    const a = S(l.a), b = S(l.b), id = S(l.id)
    if (!a || !b || a === b) continue
    const m = cableM(w, l), weight = Math.max(0.1, m?.total ?? 1), flat = m?.flat ?? 0
    adj.set(a, [...(adj.get(a) ?? []), { to: b, linkId: id, weight, flat }])
    adj.set(b, [...(adj.get(b) ?? []), { to: a, linkId: id, weight, flat }])
  }
  const dist = new Map<string, number>([[fromId, 0]])
  const prev = new Map<string, { node: string; linkId: string; weight: number; flat: number }>()
  const unvisited = new Set<string>(w.maps.devices.keys())
  while (unvisited.size) {
    let u = '', best = Infinity
    for (const id of unvisited) { const d = dist.get(id) ?? Infinity; if (d < best) { best = d; u = id } }
    if (!u || best === Infinity || u === toId) break
    unvisited.delete(u)
    for (const e of adj.get(u) ?? []) {
      if (!unvisited.has(e.to)) continue
      const alt = best + e.weight
      if (alt < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, alt); prev.set(e.to, { node: u, linkId: e.linkId, weight: e.weight, flat: e.flat }) }
    }
  }
  if (!prev.has(toId)) return null
  const nodes: string[] = [toId], links: string[] = []
  let cur = toId, totalCableM = 0, totalFlatM = 0
  while (cur !== fromId) {
    const step = prev.get(cur)!
    links.push(step.linkId)
    nodes.push(step.node)
    totalCableM += step.weight
    totalFlatM += step.flat
    cur = step.node
  }
  nodes.reverse(); links.reverse()
  return { nodes, links, totalCableM: r2(totalCableM), totalFlatM: r2(totalFlatM) }
}

const deviceSummary = (w: Work, d: unknown, live: Map<string, LiveEntry>) => {
  const p = props(d), b = w.get('buildings', S(p.building)) as Building | undefined
  const st = liveStatusOf(d, live)
  return clean({
    id: S(p.id), name: S(p.name), type: S(p.type), ip: S(p.ip) || undefined,
    building: b ? S(b.name).trim() : S(p.building), buildingId: S(p.building),
    level: Number(p.level), floorName: b ? floorName(b, Number(p.level)) : undefined,
    room: S(p.room) || undefined, status: st.status, rttMs: st.rttMs,
  })
}

/** Ringkasan menyeluruh kampus dalam satu panggilan: struktur gedung, perangkat, kabel, status live, alarm akar, dan kesehatan peta. */
export function getCampusOverview(doc: Doc, opts: { role?: string; canWrite?: boolean } = {}) {
  const w = new Work(doc), live = readLiveMap(), alarms = readActiveAlarms()
  const buildings = w.values('buildings') as Building[]
  const devices = w.values('devices')
  const links = w.values('links') as Obj[]
  const devByType: Record<string, number> = { router: 0, switch: 0, ap: 0, server: 0, ups: 0, patch: 0 }
  let online = 0, down = 0, unknown = 0
  for (const d of devices) {
    const t = S(props(d).type)
    if (t in devByType) devByType[t]++
    const st = liveStatusOf(d, live).status
    if (st === 'up') online++; else if (st === 'down') down++; else unknown++
  }
  const linkByKind: Record<string, number> = { utp: 0, fiber: 0, wireless: 0 }
  for (const l of links) { const k = S(l.kind); if (k in linkByKind) linkByKind[k]++ }
  const val = validateMap(doc)
  const rootAlarms = alarms.filter((a) => a.parent === null).slice(0, 10).map((a) => ({
    id: a.id, deviceId: a.device, name: a.name, state: a.state, downMinutes: Math.max(1, Math.round((Date.now() - a.opened) / 60_000)),
  }))
  return {
    counts: {
      buildings: buildings.length,
      floors: buildings.reduce((s, b) => s + b.floors.length, 0),
      rooms: w.maps.rooms.size,
      devices: devices.length,
      links: links.length,
      doors: w.maps.doors.size,
      devicesByType: devByType,
      linksByKind: linkByKind,
    },
    live: { online, down, unknown, activeAlarms: alarms.length, rootCauseAlarms: rootAlarms },
    mapHealth: { ok: val.ok, errorCount: val.errors.length, warningCount: val.warningCount, warningSummary: val.summary },
    buildings: buildings.map((b) => {
      const fr = frameOf(b), devs = devices.filter((d) => props(d).building === b.id)
      const downN = devs.filter((d) => liveStatusOf(d, live).status === 'down').length
      const ob = b.outline.reduce((a, p) => ({ minX: Math.min(a.minX, p[0]), minY: Math.min(a.minY, p[1]), maxX: Math.max(a.maxX, p[0]), maxY: Math.max(a.maxY, p[1]) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity })
      return {
        id: b.id, name: S(b.name).trim(), floors: b.floors.length,
        rooms: w.values('rooms').filter((r) => props(r).building === b.id).length,
        devices: devs.length, downDevices: downN, sizeM: fr.toM([ob.maxX, ob.maxY]),
      }
    }),
    capabilities: {
      role: opts.role ?? 'viewer',
      canWrite: !!opts.canWrite,
      recommendedWorkflows: [
        'Digital Twin: get_floor(buildingId, level, asciiMap: true) untuk melihat denah & area kosong dalam meter lokal (localM)',
        'Topologi: get_topology -> trace_path(from, to) / analyze_impact(devices)',
        'Status & gangguan: get_live_status -> get_device_details(device)',
        'Edit peta aman: plan_changes(ops) (pakai rectM untuk ruangan, at.room untuk perangkat) -> apply_changes(planToken)',
      ],
    },
  }
}

/** Ringkasan dan graf topologi jaringan kampus atau satu gedung: router inti, backbone, perangkat terisolasi, utilitas port, dan sisi kabel. */
export function getTopology(doc: Doc, opts: { building?: string; includeEdges?: boolean } = {}) {
  const w = new Work(doc), live = readLiveMap()
  const scopeB = opts.building ? resolveBuilding(w, opts.building) : null
  const { g } = buildTopoGraph(w)
  const allDevs = w.values('devices')
  const scopedDevs = scopeB ? allDevs.filter((d) => props(d).building === scopeB.id) : allDevs
  const scopedIds = new Set(scopedDevs.map((d) => S(props(d).id)))
  const allLinks = w.values('links') as Obj[]
  const scopedLinks = scopeB ? allLinks.filter((l) => scopedIds.has(S(l.a)) || scopedIds.has(S(l.b))) : allLinks

  // Hitung komponen terhubung pada seluruh graf
  const visited = new Set<string>()
  let components = 0
  for (const id of g.nodes()) {
    if (visited.has(id)) continue
    components++
    const stack = [id]
    visited.add(id)
    while (stack.length) g.forEachNeighbor(stack.pop()!, (nb) => { if (!visited.has(nb)) { visited.add(nb); stack.push(nb) } })
  }

  const kinds: Record<string, number> = { utp: 0, fiber: 0, wireless: 0 }
  let crossFloor = 0, interBuilding = 0
  const backbones: Obj[] = []
  for (const l of scopedLinks) {
    const k = S(l.kind); if (k in kinds) kinds[k]++
    const a = w.get('devices', S(l.a)), b = w.get('devices', S(l.b))
    if (!a || !b) continue
    const pa = props(a), pb = props(b)
    const diffB = pa.building !== pb.building, diffF = diffB || pa.level !== pb.level
    if (diffF) crossFloor++
    if (diffB) interBuilding++
    if (diffB || k === 'fiber' || (pa.type === 'router' || pb.type === 'router')) {
      const m = cableM(w, l)
      backbones.push(clean({
        id: S(l.id), kind: k, cableM: m ? r2(m.total) : null, interBuilding: diffB, crossFloor: diffF,
        a: { id: S(pa.id), name: S(pa.name), type: S(pa.type), building: bname(w, pa.building), port: S(l.portA) || undefined },
        b: { id: S(pb.id), name: S(pb.name), type: S(pb.type), building: bname(w, pb.building), port: S(l.portB) || undefined },
      }))
    }
  }

  const nodes = scopedDevs.map((d) => {
    const p = props(d), id = S(p.id), u = portUse(w, d)
    const neighbors = g.hasNode(id) ? g.neighbors(id).map((nid) => S(props(w.get('devices', nid)).name) || nid) : []
    return clean({
      ...deviceSummary(w, d, live),
      degree: neighbors.length,
      portsUsed: u.used,
      portsTotal: u.total ?? undefined,
      portsOver: u.over || undefined,
      neighbors,
    })
  })
  const roots = nodes.filter((n) => n.type === 'router')
  const isolated = nodes.filter((n) => Number(n.degree) === 0).map((n) => ({ id: n.id, name: n.name, type: n.type, building: n.building, level: n.level, room: n.room }))

  return clean({
    scope: scopeB ? { id: scopeB.id, name: S(scopeB.name).trim() } : 'campus',
    appUrl: '/digital-twin?view=topologi',
    summary: {
      devices: scopedDevs.length,
      links: scopedLinks.length,
      routers: roots.length,
      isolatedDevices: isolated.length,
      connectedComponents: scopeB ? undefined : components,
      crossFloorLinks: crossFloor,
      interBuildingLinks: interBuilding,
      linksByKind: kinds,
    },
    roots,
    backbones: backbones.slice(0, 60),
    isolated: isolated.slice(0, 50),
    nodes: nodes.slice(0, 150),
    nodesTruncated: nodes.length > 150 || undefined,
    ...(opts.includeEdges ? {
      links: scopedLinks.slice(0, 200).map((l) => linkInfo(w, l)),
      linksTruncated: scopedLinks.length > 200 || undefined,
    } : {}),
  })
}

/** Lacak jalur kabel terpendek antara dua perangkat (terboboti panjang kabel fisik), termasuk status live tiap hop. */
export function tracePath(doc: Doc, fromRef: string, toRef: string) {
  const w = new Work(doc), live = readLiveMap()
  const a = resolveDevice(w, fromRef), b = resolveDevice(w, toRef)
  const aId = S(props(a).id), bId = S(props(b).id)
  const res = shortestPath(w, aId, bId)
  if (!res) {
    const nearSwitch = (d: unknown) => {
      const bid = S(props(d).building)
      return w.values('devices').filter((x) => props(x).building === bid && (props(x).type === 'switch' || props(x).type === 'router') && props(x).id !== props(d).id)
        .slice(0, 3).map((x) => ({ id: S(props(x).id), name: S(props(x).name), type: S(props(x).type), level: Number(props(x).level) }))
    }
    return {
      reachable: false,
      from: deviceSummary(w, a, live),
      to: deviceSummary(w, b, live),
      reason: 'Tidak ada jalur kabel yang menghubungkan kedua perangkat ini di topologi.',
      hint: 'Gunakan plan_changes dengan op add_link untuk menyambungkan perangkat ke switch/router terdekat.',
      nearbySwitchesFrom: nearSwitch(a),
      nearbySwitchesTo: nearSwitch(b),
    }
  }
  const hops = res.nodes.map((id, i) => {
    const dev = w.get('devices', id)!
    const linkId = i > 0 ? res.links[i - 1] : null
    const l = linkId ? (w.get('links', linkId) as Obj | undefined) : undefined
    const m = l ? cableM(w, l) : null
    const prevId = i > 0 ? res.nodes[i - 1] : null
    const fromPort = l ? (l.a === prevId ? S(l.portA) : S(l.portB)) : ''
    const toPort = l ? (l.a === prevId ? S(l.portB) : S(l.portA)) : ''
    return clean({
      step: i,
      device: deviceSummary(w, dev, live),
      viaLink: l ? clean({ id: S(l.id), kind: S(l.kind), portFrom: fromPort || undefined, portTo: toPort || undefined, cableM: m ? r2(m.total) : null }) : undefined,
    })
  })
  const downOnPath = hops.filter((h) => (h.device as Obj).status === 'down').map((h) => (h.device as Obj).name)
  return {
    reachable: true,
    hops: res.links.length,
    totalCableM: res.totalCableM,
    totalFlatM: res.totalFlatM,
    hasDownNode: downOnPath.length > 0,
    downOnPath,
    path: hops,
    appUrls: {
      fromDigitalTwin: `/digital-twin?node=${encodeURIComponent(aId)}`,
      toDigitalTwin: `/digital-twin?node=${encodeURIComponent(bId)}`,
      topology: `/digital-twin?view=topologi&node=${encodeURIComponent(aId)}`,
    },
  }
}

/** Simulasi dampak bila satu atau beberapa perangkat/kabel mati (blast radius terhadap konektivitas ke router inti). */
export function analyzeImpact(doc: Doc, opts: { devices?: string[]; links?: string[] }) {
  const w = new Work(doc), live = readLiveMap()
  const devRefs = opts.devices ?? [], linkRefs = opts.links ?? []
  if (!devRefs.length && !linkRefs.length) throw new RefError('Isi minimal satu perangkat di devices[] atau kabel di links[]', [], 'Contoh: { devices: ["SW-1"] }.')
  const resolvedDevs = devRefs.map((r) => resolveDevice(w, r))
  const deadIds = resolvedDevs.map((d) => S(props(d).id))
  for (const lid of linkRefs) if (!w.get('links', lid)) throw new RefError(`Kabel "${lid}" tidak ditemukan`, [], 'Panggil get_links atau get_topology untuk melihat ID kabel.')
  const { g, features } = buildTopoGraph(w)
  const imp = impactOf(g, { features }, deadIds, linkRefs)
  const affectedByType: Record<string, number> = { router: 0, switch: 0, ap: 0, server: 0, ups: 0, patch: 0 }
  const byBld = new Map<string, Obj[]>()
  const affectedList = imp.affected.map((id) => {
    const d = w.get('devices', id)!
    const s = deviceSummary(w, d, live)
    const t = S(s.type); if (t in affectedByType) affectedByType[t]++
    const bn = S(s.building)
    byBld.set(bn, [...(byBld.get(bn) ?? []), s])
    return s
  })
  return {
    simulatedFailures: {
      devices: resolvedDevs.map((d) => deviceSummary(w, d, live)),
      links: linkRefs,
    },
    coreRouterCount: imp.roots,
    singlePointOfFailure: imp.affected.length > 0,
    affectedCount: imp.affected.length,
    lostLinkCount: imp.lostLinks.length,
    affectedByType,
    affectedByBuilding: [...byBld].map(([building, list]) => ({ building, count: list.length, devices: list.slice(0, 30) })),
    affected: affectedList.slice(0, 100),
    truncated: affectedList.length > 100 || undefined,
    lostLinks: imp.lostLinks.slice(0, 100),
  }
}

/** Status live perangkat, alarm aktif, dan korelasi akar masalah (root cause vs perangkat terdampak). */
export function getLiveStatus(doc: Doc, opts: { building?: string; status?: 'all' | 'down' | 'up'; includeAlarms?: boolean } = {}) {
  const w = new Work(doc), live = readLiveMap(), alarms = readActiveAlarms()
  const scopeB = opts.building ? resolveBuilding(w, opts.building) : null
  const allDevs = w.values('devices')
  const devs = scopeB ? allDevs.filter((d) => props(d).building === scopeB.id) : allDevs
  const scopedIds = new Set(devs.map((d) => S(props(d).id)))
  const filter = opts.status ?? 'all'
  let up = 0, down = 0, unknown = 0
  const campusDownIds: string[] = []
  const items: Obj[] = []
  for (const d of allDevs) {
    const id = S(props(d).id)
    const st = liveStatusOf(d, live)
    if (st.status === 'down') campusDownIds.push(id)
    if (!scopedIds.has(id)) continue
    if (st.status === 'up') up++; else if (st.status === 'down') down++; else unknown++
    if (filter === 'all' || st.status === filter) {
      items.push(clean({
        ...deviceSummary(w, d, live),
        downMinutes: st.status === 'down' && st.since ? Math.max(1, Math.round((Date.now() - st.since) / 60_000)) : undefined,
        simulated: st.simulated || undefined,
      }))
    }
  }
  // Korelasi root cause selalu dihitung pada seluruh perangkat DOWN kampus sebelum disaring per gedung
  const { g, features } = buildTopoGraph(w)
  const rc = campusDownIds.length ? rootCause(g, { features }, campusDownIds) : { roots: [], parent: new Map<string, string>() }
  const childrenByRoot = new Map<string, Obj[]>()
  let cascadedDown = 0
  for (const [childId, rootId] of rc.parent) {
    if (!scopedIds.has(childId)) continue
    cascadedDown++
    const cd = w.get('devices', childId)
    if (cd) childrenByRoot.set(rootId, [...(childrenByRoot.get(rootId) ?? []), deviceSummary(w, cd, live)])
  }
  const relevantRoots = rc.roots.filter((rid) => scopedIds.has(rid) || childrenByRoot.has(rid))
  const localRootCount = rc.roots.filter((rid) => scopedIds.has(rid)).length
  const rootCauseGroups = relevantRoots.map((rid) => {
    const rd = w.get('devices', rid)
    const kids = childrenByRoot.get(rid) ?? []
    return clean({
      root: rd ? deviceSummary(w, rd, live) : { id: rid },
      externalRoot: scopeB && !scopedIds.has(rid) ? true : undefined,
      cascadedCount: kids.length,
      cascadedDevices: kids.slice(0, 30),
    })
  })
  const scopedAlarms = alarms.filter((a) => !scopeB || scopedIds.has(a.device))
  return clean({
    scope: scopeB ? { id: scopeB.id, name: S(scopeB.name).trim() } : 'campus',
    summary: { total: devs.length, up, down, unknown, activeAlarms: scopedAlarms.length, rootCauses: localRootCount, cascadedDown },
    rootCauseGroups,
    ...(opts.includeAlarms !== false ? {
      alarms: scopedAlarms.slice(0, 50).map((a) => clean({
        id: a.id, deviceId: a.device, name: a.name, state: a.state,
        downMinutes: Math.max(1, Math.round((Date.now() - a.opened) / 60_000)),
        ackBy: a.ack_by || undefined, parentAlarmId: a.parent ?? undefined,
      })),
    } : {}),
    devices: items.slice(0, 100),
    devicesTruncated: items.length > 100 || undefined,
  })
}

/** Inspeksi lengkap satu perangkat dalam satu panggilan: lokasi, status live, port, PoE, RF, kabel, uplink ke router inti, dan blast radius. */
export function getDeviceDetails(doc: Doc, deviceRef: string) {
  const w = new Work(doc), live = readLiveMap(), alarms = readActiveAlarms()
  const d = resolveDevice(w, deviceRef), p = props(d), id = S(p.id)
  const b = w.get('buildings', S(p.building)) as Building | undefined
  const pt = pointOf(d)
  const inside = roomsAt(w, S(p.building), Number(p.level), pt)[0]
  const u = portUse(w, d)
  const st = liveStatusOf(d, live)
  const activeAlarm = alarms.find((a) => a.device === id)
  const links = (w.values('links') as Obj[]).filter((l) => l.a === id || l.b === id).map((l) => linkInfo(w, l, id))
  const { g, features } = buildTopoGraph(w)
  const imp = impactOf(g, { features }, [id])
  // Jalur uplink terdekat ke router inti
  const routers = w.values('devices').filter((x) => props(x).type === 'router' && props(x).id !== id)
  let bestUplink: { router: string; routerId: string; hops: number; cableM: number; nextHop?: string } | null = null
  for (const r of routers) {
    const rid = S(props(r).id), sp = shortestPath(w, id, rid)
    if (!sp) continue
    if (!bestUplink || sp.links.length < bestUplink.hops || (sp.links.length === bestUplink.hops && sp.totalCableM < bestUplink.cableM)) {
      const next = sp.nodes[1] ? S(props(w.get('devices', sp.nodes[1])).name) : undefined
      bestUplink = { router: S(props(r).name), routerId: rid, hops: sp.links.length, cableM: sp.totalCableM, nextHop: next }
    }
  }
  return clean({
    id, name: S(p.name), type: S(p.type), ip: S(p.ip) || undefined, mac: S(p.mac) || undefined,
    model: S(p.model) || undefined, notes: S(p.notes) || undefined,
    location: clean({
      buildingId: S(p.building), buildingName: b ? S(b.name).trim() : S(p.building),
      level: Number(p.level), floorName: b ? floorName(b, Number(p.level)) : undefined,
      room: S(p.room) || undefined, roomId: inside ? S(props(inside).id) : null,
      lngLat: ll(pt), localM: b ? frameOf(b).toM(pt) : undefined,
    }),
    live: clean({
      status: st.status, rttMs: st.rttMs, simulated: st.simulated,
      downMinutes: st.status === 'down' && st.since ? Math.max(1, Math.round((Date.now() - st.since) / 60_000)) : undefined,
      activeAlarm: activeAlarm ? { id: activeAlarm.id, state: activeAlarm.state, ackBy: activeAlarm.ack_by } : undefined,
    }),
    hardware: clean({
      portsUsed: u.used, portsTotal: u.total ?? undefined, portsOver: u.over || undefined,
      poeBudgetW: p.poeBudgetW, poeDrawW: p.poeDrawW,
      txPower: p.txPower, band: p.band, channel: p.channel,
      rack: p.rack, uPos: p.uPos, uHeight: p.uHeight, mount: p.mount,
    }),
    links,
    uplinkToCore: p.type === 'router' ? 'perangkat ini adalah router inti' : bestUplink ?? 'tidak terhubung ke router inti mana pun',
    failureImpact: { affectedCount: imp.affected.length, singlePointOfFailure: imp.affected.length > 0 },
    appUrls: {
      digitalTwin: `/digital-twin?node=${encodeURIComponent(id)}`,
      topology: `/digital-twin?view=topologi&node=${encodeURIComponent(id)}`,
      detail: `/perangkat/${encodeURIComponent(id)}`,
    },
  })
}

/** Ubah peringatan validate_map menjadi saran op plan_changes yang siap pakai + panduan perbaikan untuk model ringan. */
export function suggestFixes(doc: Doc, opts: { building?: string } = {}) {
  const w = new Work(doc)
  const val = validateMap(doc, opts)
  const suggestedOps: Obj[] = []
  const manualItems: Obj[] = []
  const allocWork = new Work(doc) // untuk alokasi IP bebas bertahap agar tidak tabrakan
  for (const item of val.warnings as { kind: string; id: string; name: string; warning: string; type: string }[]) {
    if (item.type === 'room_mismatch') {
      const d = w.get('devices', item.id)
      if (!d) continue
      const p = props(d), hit = roomsAt(w, S(p.building), Number(p.level), pointOf(d))[0]
      if (hit) {
        suggestedOps.push({
          reason: `${item.name}: perbaiki nama ruangan agar cocok dengan poligon (${S(props(hit).name).trim()})`,
          op: { op: 'move_device', device: item.id, at: { room: S(props(hit).id), lngLat: ll(pointOf(d)) } },
        })
      }
    } else if (item.type === 'duplicate_ip' || item.type === 'invalid_ip') {
      const d = w.get('devices', item.id)
      if (!d) continue
      try {
        const nextIp = freeIp(allocWork, Number(props(d).level))
        allocWork.set('devices', item.id, { ...(d as Obj), properties: { ...props(d), ip: nextIp } })
        suggestedOps.push({
          reason: `${item.name}: ganti IP bermasalah ke IP bebas ${nextIp}`,
          op: { op: 'update_device', device: item.id, set: { ip: nextIp } },
        })
      } catch {
        manualItems.push({ ...item, advice: 'Isi IPv4 unik secara manual lewat op update_device.' })
      }
    } else if (item.type === 'utp_length') {
      if (item.warning.includes('lewat batas UTP 100 m')) {
        suggestedOps.push({
          reason: `${item.name}: ubah kabel UTP > 100 m menjadi fiber`,
          op: { op: 'update_link', link: item.id, set: { kind: 'fiber' } },
        })
      } else {
        manualItems.push({ ...item, advice: 'Kabel UTP 90–100 m mendekati batas; pertimbangkan ganti ke fiber via update_link.' })
      }
    } else if (item.type === 'outside_room') {
      manualItems.push({ ...item, advice: 'Panggil get_floor lalu pindahkan perangkat ke dalam ruangan dengan op move_device(at: { room: "<ID>" }).' })
    } else if (item.type === 'ports_over') {
      manualItems.push({ ...item, advice: 'Tambah kapasitas ports di update_device, atau pindahkan sebagian kabel ke switch lain.' })
    } else if (item.type === 'duplicate_name') {
      manualItems.push({ ...item, advice: 'Ganti nama perangkat agar unik dengan op rename(kind: "device", ref: "<ID>", name: "...").' })
    } else {
      manualItems.push({ ...item, advice: 'Periksa di get_floor dan perbaiki dengan op plan_changes yang sesuai.' })
    }
  }
  return {
    ok: val.ok,
    warningCount: val.warningCount,
    warningSummary: val.summary,
    autoFixableCount: suggestedOps.length,
    manualCount: manualItems.length,
    hint: suggestedOps.length
      ? 'Kirim daftar op dari suggestedOps[].op ke plan_changes untuk dry run, periksa diff bersama pengguna, lalu apply_changes(planToken).'
      : 'Tidak ada perbaikan otomatis yang diperlukan.',
    suggestedOps: suggestedOps.slice(0, 50),
    manualItems: manualItems.slice(0, 50),
  }
}

/** Daftar versi snapshot peta tersimpan (termasuk backup otomatis "Sebelum edit AI: …"). */
export function listVersions(limit = 20) {
  const n = Math.min(Math.max(limit, 1), 100)
  try {
    const rows = db.prepare('SELECT id, t, label, auto, counts FROM versions ORDER BY t DESC LIMIT ?').all(n) as { id: string; t: number; label: string; auto: number; counts: string }[]
    return {
      totalReturned: rows.length,
      versions: rows.map((r) => ({
        id: r.id,
        timestamp: new Date(r.t).toISOString(),
        label: r.label,
        auto: !!r.auto,
        counts: (() => { try { return JSON.parse(r.counts) } catch { return {} } })(),
      })),
    }
  } catch {
    return { totalReturned: 0, versions: [] }
  }
}

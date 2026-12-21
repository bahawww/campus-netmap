import type { ServerResponse } from 'node:http'
import type { ServerPlugin } from '../host.ts'
import { doc } from '../doc.ts'
import { VendorHub, compareTopology, type HubSource } from './hub.ts'
import type { DeviceSnapshot, Target } from './types.ts'

// Plugin lapisan vendor + satu VendorHub per proses (dipakai bersama oleh plugin ini dan server/monitor.ts).
// Endpoint (gerbang login server/auth.ts melindungi semua /api):
//   GET /api/vendors           ringkasan per perangkat: vendor, mode, identitas, traffic, CPU/memori, jumlah port/neighbor
//   GET /api/vendors/topology  kabel peta vs neighbor LLDP/CDP/MNDP: cocok, tidak terlihat, belum ada di peta
//   GET /api/vendors/<id>      snapshot lengkap satu perangkat (daftar interface dan neighbor)
// NETMAP_VENDOR_MODE kosong/off: endpoint menjawab { enabled: false } dan tidak ada polling.
export type { DeviceSnapshot, InterfaceStatus, Neighbor, PollResult, Target, VendorAdapter, VendorId } from './types.ts'

type Props = { id?: string; name?: string; ip?: string; type?: string; model?: string; vendor?: string; librenms?: string }
export const docSource: HubSource = {
  targets: () => [...doc.getMap('devices').values()]
    .map((v) => (v as { properties?: Props }).properties)
    .filter((p): p is Props & { id: string } => !!p?.id)
    .map((p): Target => ({ id: p.id, name: p.name ?? p.id, ip: (p.ip ?? '').trim(), type: p.type, model: p.model, vendor: p.vendor, librenms: p.librenms })),
  links: () => [...doc.getMap('links').values()].map((l) => l as { a: string; b: string }).filter((l) => l?.a && l?.b),
}

let hub: VendorHub | null = null
let probeIngestedAt = 0
let probeIngestedBy = ''

export function getVendorHub(log?: (s: string) => void): VendorHub {
  hub ??= new VendorHub(process.env, docSource, log ?? ((s) => console.warn(s)))
  return hub
}

/** Masukkan snapshot ternormalisasi dari probe ke VendorHub agar /api/vendors dan vendorMetricsProvider memakainya langsung. */
export function ingestProbeSnapshots(snapshots: DeviceSnapshot[], probeId = 'probe', now = Date.now()): number {
  const h = getVendorHub()
  const known = new Map(docSource.targets().map((t) => [t.id, t.name]))
  const entries = new Map(h.last?.entries ?? [])
  let accepted = 0
  for (const s of snapshots) {
    if (!s || typeof s.targetId !== 'string' || !s.targetId) continue
    entries.set(s.targetId, {
      id: s.targetId,
      name: known.get(s.targetId) ?? s.targetId,
      vendor: s.vendor,
      mode: s.mode,
      at: typeof s.at === 'number' && Number.isFinite(s.at) ? s.at : now,
      result: { kind: 'ok', snapshot: s },
    })
    accepted++
  }
  if (accepted > 0) {
    h.last = { at: now, ms: h.last?.ms ?? 0, entries }
    probeIngestedAt = now
    probeIngestedBy = probeId
  }
  return accepted
}

export const getProbeIngestMeta = () => ({ at: probeIngestedAt, probeId: probeIngestedBy })

const json = (res: ServerResponse, code: number, body: unknown) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

export function vendors(): ServerPlugin {
  return {
    name: 'netmap-vendors',
    install(host) {
      const h = getVendorHub((s) => host.config.logger.warn(s))
      h.start()
      host.httpServer?.on('close', () => h.stop())
      host.middlewares.use('/api/vendors', (req, res, next) => {
        if (req.method !== 'GET') return next()
        const path = new URL(req.url ?? '/', 'http://x').pathname.replace(/\/$/, '')
        if (!h.enabled && !h.last) return json(res, 200, { enabled: false })
        if (path === '') return json(res, 200, h.enabled ? h.summary() : { ...h.summary(), source: 'probe' })
        if (path === '/topology') return json(res, 200, h.last ? { at: h.last.at, ...compareTopology(h.last.entries, docSource.targets(), docSource.links()) } : { at: null, confirmed: [], missingInNetwork: [], notOnMap: [] })
        let id = ''
        try { id = decodeURIComponent(path.slice(1)) } catch { return json(res, 400, { error: 'URL tidak valid' }) }
        const e = h.snapshot(id)
        return e ? json(res, 200, e) : json(res, 404, { error: 'Perangkat belum dipoll atau tidak ada' })
      })
    },
  }
}

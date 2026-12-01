import type { ServerResponse } from 'node:http'
import type { Handler, ServerPlugin } from '../host.ts'
import { db } from '../db.ts'
import { capture } from '../doc.ts'
import type { Range } from '../../src/metrics/types.ts'
import { dummyProvider } from './dummy.ts'
import { snmpProvider } from './snmp.ts'
import type { LiveStatus, MetricsInput, MetricsProvider, Topo } from './provider.ts'

// /api/metrics/*: metrik dashboard dari satu MetricsProvider. Sumber dipilih lewat env METRICS_SOURCE (bawaan: dummy).
// Gerbang login (server/auth.ts) sudah melindungi semua /api sebelum plugin ini.
// Hanya import type dari src/: image produksi tidak menyalin src/ (Node membuang import type saat jalan)
const RANGES: readonly Range[] = ['1h', '24h', '7d']
export const PROVIDERS: Record<string, MetricsProvider | null> = { dummy: dummyProvider, snmp: snmpProvider }

type Feature = { properties: { id: string; name?: string; type?: string; ip?: string; building?: string; level?: number; room?: string; sim?: boolean; status?: 'up' | 'down' } }
type Bld = { id: string; name?: string; floors?: { level: number; name: string }[] }
type Lnk = { id: string; a: string; b: string; kind?: string; portA?: string; portB?: string }

export function readTopo(): Topo {
  const d = capture()
  return {
    buildings: (d.buildings as Bld[]).map((b) => ({ id: b.id, name: b.name ?? b.id, floors: b.floors ?? [] })),
    devices: (d.devices as Feature[]).map(({ properties: p }) => ({ id: p.id, name: p.name ?? p.id, type: p.type ?? 'switch', ip: p.ip ?? '', building: p.building ?? '', level: p.level ?? 0, room: p.room ?? '', sim: p.sim, status: p.status })),
    links: (d.links as Lnk[]).map((l) => ({ id: l.id, a: l.a, b: l.b, kind: l.kind, portA: l.portA, portB: l.portB })),
  }
}

function readLive(): LiveStatus {
  try {
    const out: LiveStatus = {}
    for (const r of db.prepare('SELECT id, data FROM device_status').all() as { id: string; data: string }[]) {
      const v = JSON.parse(r.data) as { status?: string; rtt?: number }
      if (v.status === 'up' || v.status === 'down') out[r.id] = { status: v.status, rtt: v.rtt }
    }
    return out
  } catch { return {} } // tabel belum ada (pemantau belum jalan): anggap tanpa status live
}

const json = (res: ServerResponse, code: number, body: unknown) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

export function metrics(source = process.env.METRICS_SOURCE || 'dummy'): ServerPlugin {
  return {
    name: 'netmap-metrics',
    install(host) {
      const provider = PROVIDERS[source]
      if (!provider) host.config.logger.warn(`netmap: METRICS_SOURCE=${source} belum tersedia, /api/metrics membalas 503`)
      const stop = provider?.start?.({ getTopo: readTopo, logger: host.config.logger })
      if (stop) host.httpServer?.on('close', stop)
      // Jalur utama /api/twin: ad-blocker (EasyPrivacy) memblokir URL berisi /metrics sebagai pelacak, fetch gagal di browser.
      // /api/metrics tetap dilayani sebagai alias.
      const handler: Handler = (req, res, next) => {
        if (req.method !== 'GET') return next()
        if (!provider) return json(res, 503, { error: `Sumber metrik "${source}" belum tersedia` })
        const url = new URL(req.url ?? '/', 'http://x')
        // Status live server hanya dipakai bila METRICS_USE_LIVE=1; bawaan: status ikut sumber metrik (dummy untuk showcase)
        const input: MetricsInput = { topo: readTopo(), live: process.env.METRICS_USE_LIVE === '1' ? readLive() : {}, now: Date.now() }
        const path = url.pathname.replace(/\/$/, '')
        if (path === '/summary') return json(res, 200, provider.summary(input))
        if (path === '/devices') return json(res, 200, provider.devices(input))
        if (path === '/links') return json(res, 200, provider.links(input))
        if (path === '/events') return json(res, 200, provider.events(input))
        if (path === '/anomalies') return json(res, 200, provider.anomalies(input))
        if (path === '/anomalies/history') return json(res, 200, provider.anomalyHistory(input))
        if (path === '/access') return json(res, 200, provider.access(input))
        if (path === '/throughput') {
          const range = url.searchParams.get('range') ?? '24h'
          if (!RANGES.includes(range as Range)) return json(res, 400, { error: 'range harus 1h, 24h, atau 7d' })
          return json(res, 200, provider.throughput(input, range as Range))
        }
        const m = /^\/devices\/([^/]+)$/.exec(path)
        if (m) {
          const d = provider.device(input, decodeURIComponent(m[1]))
          return d ? json(res, 200, d) : json(res, 404, { error: 'Perangkat tidak ditemukan' })
        }
        next()
      }
      host.middlewares.use('/api/twin', handler)
      host.middlewares.use('/api/metrics', handler)
    },
  }
}

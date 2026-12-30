import { Worker, isMainThread } from 'node:worker_threads'
import type { ServerPlugin } from './host.ts'
import { json } from './http.ts'
import { readTopo } from './metrics/index.ts'
import { getSnapshotVersion } from './doc.ts'
import { invalidateSlaCache, onSlaCacheInvalidate, slaCacheGeneration, slaCacheGet, slaCacheGetStale, slaCacheSet } from './slaCache.ts'
import {
  DAYS,
  dayGrid,
  maintenanceDaysByBuilding,
  parseSlaQuery,
  slaPayload,
  slaReport,
  slaTarget,
  type SlaTopo,
} from './slaCompute.ts'

export { invalidateSlaCache }
export {
  DAYS,
  dayGrid,
  maintenanceDaysByBuilding,
  parseSlaQuery,
  slaPayload,
  slaReport,
  slaTarget,
}
export type { SlaReport, SlaRow, SlaTopo } from './slaCompute.ts'

const H = 3_600_000
type Topo = SlaTopo

const slaCacheKey = (
  days: 7 | 30,
  by: 'device' | 'building',
  now: number,
  target: number,
  timeZone: string,
) => `${days}\0${by}\0${target}\0${timeZone}\0${Math.floor(now / H)}\0${getSnapshotVersion()}\0${slaCacheGeneration()}`

/** JSON laporan SLA; kunci = days, by, target, tz, jam berjalan, versi peta, generasi cache. */
export function cachedSlaJson(
  topo: Topo,
  days: 7 | 30,
  by: 'device' | 'building',
  now = Date.now(),
  target = slaTarget(),
  timeZone = process.env.NETMAP_TZ || 'Asia/Jakarta',
) {
  const key = slaCacheKey(days, by, now, target, timeZone)
  const hit = slaCacheGet(key)
  if (hit) return hit
  const body = JSON.stringify(slaPayload(topo, days, by, now, target, timeZone))
  slaCacheSet(key, body)
  return body
}

const workerEnabled = () => isMainThread && !process.env.JEST_WORKER_ID && process.env.NETMAP_SLA_WORKER !== '0'
let slaWorker: Worker | null = null
let slaJobSeq = 0
let slaWorkerBusy = false
const slaJobs = new Map<number, { resolve: (body: string) => void; reject: (err: Error) => void }>()
const slaQueue: { id: number; payload: unknown; priority: boolean }[] = []
const slaInflight = new Map<string, Promise<string>>()

function failSlaJobs(err: Error) {
  for (const job of slaJobs.values()) job.reject(err)
  slaJobs.clear()
  slaQueue.length = 0
  slaWorkerBusy = false
}

function pumpSlaWorker() {
  if (slaWorkerBusy || !slaQueue.length) return
  const next = slaQueue.shift()!
  slaWorkerBusy = true
  try {
    getSlaWorker().postMessage(next.payload)
  } catch (err) {
    slaWorkerBusy = false
    const job = slaJobs.get(next.id)
    slaJobs.delete(next.id)
    job?.reject(err instanceof Error ? err : new Error(String(err)))
    pumpSlaWorker()
  }
}

function getSlaWorker() {
  if (slaWorker) return slaWorker
  const worker = new Worker(new URL('./slaWorker.ts', import.meta.url))
  worker.on('message', (msg: { id: number; ok?: boolean; body?: string; error?: string }) => {
    const job = slaJobs.get(msg.id)
    slaJobs.delete(msg.id)
    slaWorkerBusy = false
    if (job) {
      if (msg.ok && typeof msg.body === 'string') job.resolve(msg.body)
      else job.reject(new Error(msg.error || 'sla worker gagal'))
    }
    pumpSlaWorker()
  })
  worker.on('error', (err) => {
    slaWorker = null
    failSlaJobs(err instanceof Error ? err : new Error(String(err)))
  })
  worker.on('exit', (code) => {
    slaWorker = null
    if (slaJobs.size || slaQueue.length) failSlaJobs(new Error(`sla worker berhenti dengan kode ${code}`))
    else slaWorkerBusy = false
  })
  slaWorker = worker
  return worker
}

function computeSlaJsonInWorker(
  topo: Topo,
  days: 7 | 30,
  by: 'device' | 'building',
  now: number,
  target: number,
  timeZone: string,
  priority = true,
) {
  const id = ++slaJobSeq
  return new Promise<string>((resolve, reject) => {
    slaJobs.set(id, { resolve, reject })
    const item = { id, payload: { id, topo, days, by, now, target, timeZone }, priority }
    if (priority) {
      const i = slaQueue.findIndex((q) => !q.priority)
      if (i === -1) slaQueue.push(item)
      else slaQueue.splice(i, 0, item)
    } else slaQueue.push(item)
    pumpSlaWorker()
  })
}

/** Sama dengan cachedSlaJson, tetapi miss dihitung di worker agar event loop tetap melayani /api/status. */
export async function cachedSlaJsonAsync(
  topo: Topo,
  days: 7 | 30,
  by: 'device' | 'building',
  now = Date.now(),
  target = slaTarget(),
  timeZone = process.env.NETMAP_TZ || 'Asia/Jakarta',
  priority = true,
) {
  const key = slaCacheKey(days, by, now, target, timeZone)
  const hit = slaCacheGet(key)
  if (hit) return hit
  const flight = `${days}\0${by}\0${target}\0${timeZone}\0${Math.floor(now / H)}`
  const pending = slaInflight.get(flight)
  const stale = slaCacheGetStale(key)
  if (stale) {
    if (!pending) void refreshSlaCache(topo, days, by, now, target, timeZone, flight, priority)
    return stale
  }
  if (pending) return pending
  return refreshSlaCache(topo, days, by, now, target, timeZone, flight, priority)
}

function refreshSlaCache(
  topo: Topo,
  days: 7 | 30,
  by: 'device' | 'building',
  now: number,
  target: number,
  timeZone: string,
  flight: string,
  priority: boolean,
) {
  const pending = slaInflight.get(flight)
  if (pending) return pending
  const work = (async () => {
    let body: string
    if (workerEnabled()) {
      try { body = await computeSlaJsonInWorker(topo, days, by, now, target, timeZone, priority) }
      catch { body = JSON.stringify(slaPayload(topo, days, by, now, target, timeZone)) }
    } else {
      body = JSON.stringify(slaPayload(topo, days, by, now, target, timeZone))
    }
    // Monitor bisa membatalkan cache selagi worker masih menghitung. Simpan hasil pada generasi sekarang
    // supaya GET berikutnya tidak miss terus di skala 10x (satu siklus hitung > interval monitor).
    slaCacheSet(slaCacheKey(days, by, now, target, timeZone), body)
    return body
  })().finally(() => { slaInflight.delete(flight) })
  slaInflight.set(flight, work)
  return work
}

async function ensureSlaFresh(
  topo: Topo,
  days: 7 | 30,
  by: 'device' | 'building',
  now: number,
  target: number,
  timeZone: string,
) {
  const key = slaCacheKey(days, by, now, target, timeZone)
  const hit = slaCacheGet(key)
  if (hit) return hit
  return refreshSlaCache(topo, days, by, now, target, timeZone, key, false)
}

let warmTimer: ReturnType<typeof setTimeout> | undefined
let warming = false
let warmAgain = false
/** Setelah invalidasi monitor/pemeliharaan: isi ulang payload umum di latar, supaya GET berikutnya kena cache. */
export function scheduleSlaWarm() {
  if (!isMainThread) return
  if (warming) { warmAgain = true; return }
  if (warmTimer) clearTimeout(warmTimer)
  warmTimer = setTimeout(() => {
    warmTimer = undefined
    warming = true
    const topo = readTopo()
    const now = Date.now()
    const target = slaTarget()
    const timeZone = process.env.NETMAP_TZ || 'Asia/Jakarta'
    void Promise.all(DAYS.map((days) => ensureSlaFresh(topo, days, 'building', now, target, timeZone).catch(() => undefined)))
      .finally(() => {
        warming = false
        if (warmAgain) { warmAgain = false; scheduleSlaWarm() }
      })
  }, 0)
  warmTimer.unref()
}

// GET /api/sla?days=7|30&by=device|building (viewer: gerbang login sudah di depan semua /api)
// GET /api/sla/target -> { slaTarget } untuk dashboard, tanpa menghitung laporan.
export function sla(): ServerPlugin {
  return {
    name: 'netmap-sla',
    install(server) {
      onSlaCacheInvalidate(scheduleSlaWarm)
      server.middlewares.use('/api/sla', (req, res) => {
        const [path, qs = ''] = (req.url ?? '/').split('?')
        if (req.method !== 'GET') return json(res, 404, { error: 'url' })
        if (path === '/target') return json(res, 200, { slaTarget: slaTarget() })
        if (path !== '/') return json(res, 404, { error: 'url' })
        const p = parseSlaQuery(qs)
        if (!p) return json(res, 400, { error: 'days 7|30, by device|building' })
        const now = Date.now(), target = slaTarget(), timeZone = process.env.NETMAP_TZ || 'Asia/Jakarta'
        const key = slaCacheKey(p.days, p.by, now, target, timeZone)
        const send = (body: string) => {
          res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
          res.end(body)
        }
        const hit = slaCacheGet(key)
        if (hit) return send(hit)
        const stale = slaCacheGetStale(key)
        if (stale) {
          void cachedSlaJsonAsync(readTopo(), p.days, p.by, now, target, timeZone).catch(() => undefined)
          return send(stale)
        }
        return cachedSlaJsonAsync(readTopo(), p.days, p.by, now, target, timeZone).then(send)
      })
    },
  }
}

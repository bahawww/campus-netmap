import { parentPort } from 'node:worker_threads'
import { slaPayload, type SlaTopo } from './slaCompute.ts'

// Hitung laporan SLA di thread terpisah supaya miss cache tidak menahan /api/status di event loop utama.
// Impor slaCompute, bukan sla.ts: worker tidak boleh memuat dokumen Yjs atau plugin HTTP.
type Job = {
  id: number
  topo: SlaTopo
  days: 7 | 30
  by: 'device' | 'building'
  now: number
  target: number
  timeZone: string
}

parentPort!.on('message', (job: Job) => {
  try {
    const body = JSON.stringify(slaPayload(job.topo, job.days, job.by, job.now, job.target, job.timeZone))
    parentPort!.postMessage({ id: job.id, ok: true, body })
  } catch (err) {
    parentPort!.postMessage({ id: job.id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
})

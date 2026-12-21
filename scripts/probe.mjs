#!/usr/bin/env node
// Probe campus-netmap: jalankan di mesin DALAM LAN kampus (Node 18+, tanpa dependency).
// Mengambil daftar IP perangkat dari server, ping masing-masing, lalu mengirim hasilnya.
// Opsi multi-segmen dan konsol diagnosis baca saja:
//   NETMAP_URL=https://map.example.ac.id NETMAP_PROBE_TOKEN=... node scripts/probe.mjs
//   NETMAP_PROBE_ID=gedung-a NETMAP_PROBE_BUILDINGS=g1,g2 NETMAP_PROBE_CONSOLE=1
import { execFile } from 'node:child_process'
import { connect, isIP } from 'node:net'

const URL_ = (process.env.NETMAP_URL ?? '').replace(/\/$/, '')
const TOKEN = process.env.NETMAP_PROBE_TOKEN ?? ''
const PARALLEL = Number(process.env.NETMAP_PROBE_PARALLEL) || 16
const PROBE_ID = (process.env.NETMAP_PROBE_ID ?? '').trim()
const BUILDINGS = (process.env.NETMAP_PROBE_BUILDINGS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const CONSOLE_ENABLED = process.env.NETMAP_PROBE_CONSOLE === '1'
const CONSOLE_POLL_MS = Math.max(1000, Number(process.env.NETMAP_PROBE_CONSOLE_MS) || 2000)
const ALLOWED_PORTS = [22, 23, 80, 443]
const MAX_OUT = 8000
const JOB_TIMEOUT = 25_000

if (!URL_ || !TOKEN) { console.error('Isi NETMAP_URL dan NETMAP_PROBE_TOKEN'); process.exit(1) }
const IP_OK = /^[0-9A-Za-z][0-9A-Za-z.:-]{0,100}$/
const headers = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }

const ping = (ip) => new Promise((done) => {
  execFile('ping', ['-c', '1', '-W', '2', ip], { timeout: 5000 }, (err, out) => {
    const m = /time[=<]([\d.]+)/.exec(String(out))
    done({ ok: !err, rtt: m ? Number(m[1]) : undefined })
  })
})

const execDiag = (file, args) => new Promise((done) => {
  execFile(file, args, { timeout: JOB_TIMEOUT, maxBuffer: 64 * 1024 }, (err, out, errOut) => {
    const missing = err?.code === 'ENOENT'
    done({ ok: !err, output: missing ? `${file} tidak tersedia di probe ini` : `${out}${errOut}`.slice(0, MAX_OUT) || String(err?.message ?? '') })
  })
})

const checkPort = (ip, p) => new Promise((done) => {
  const s = connect({ host: ip, port: p, timeout: 2000 })
  const end = (state) => { s.destroy(); done(`${p}/tcp  ${state}`) }
  s.once('connect', () => end('terbuka'))
  s.once('timeout', () => end('tidak menjawab'))
  s.once('error', (e) => end(e?.code === 'ECONNREFUSED' ? 'tertutup' : 'tidak terjangkau'))
})

async function runJob(job) {
  const start = Date.now()
  const target = typeof job?.target === 'string' ? job.target.trim() : ''
  if (!isIP(target)) return { id: job.id, ok: false, output: 'target bukan alamat IP sah', ms: Date.now() - start }
  if (job.kind === 'ping') {
    const r = await execDiag('ping', ['-c', '4', '-W', '2', target])
    return { id: job.id, ...r, ms: Date.now() - start }
  }
  if (job.kind === 'tracepath') {
    const r = await execDiag('tracepath', ['-n', '-m', '12', target])
    return { id: job.id, ...r, ms: Date.now() - start }
  }
  if (job.kind === 'tcp') {
    const requested = Array.isArray(job.ports) ? job.ports : ALLOWED_PORTS
    const ports = requested.filter((p) => Number.isInteger(p) && ALLOWED_PORTS.includes(p))
    const list = ports.length ? ports : ALLOWED_PORTS
    const lines = await Promise.all(list.map((p) => checkPort(target, p)))
    return { id: job.id, ok: true, output: lines.join('\n').slice(0, MAX_OUT), ms: Date.now() - start }
  }
  return { id: job.id, ok: false, output: 'jenis job tidak dikenal', ms: Date.now() - start }
}

async function round() {
  const qs = BUILDINGS.length ? `?buildings=${encodeURIComponent(BUILDINGS.join(','))}` : ''
  const r = await fetch(`${URL_}/api/probe/targets${qs}`, { headers })
  if (!r.ok) throw new Error(`targets ${r.status}`)
  const { interval, targets } = await r.json()
  const queue = targets.filter((t) => IP_OK.test(t.ip)), results = []
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) results.push({ id: t.id, ...(await ping(t.ip)) })
  }))
  const payload = {
    results,
    ...(PROBE_ID ? { probeId: PROBE_ID } : {}),
    ...(BUILDINGS.length ? { buildings: BUILDINGS } : {}),
  }
  const p = await fetch(`${URL_}/api/probe/report`, { method: 'POST', headers, body: JSON.stringify(payload) })
  if (!p.ok) throw new Error(`report ${p.status}`)
  const up = results.filter((x) => x.ok).length
  console.log(`${new Date().toISOString()} ${PROBE_ID || 'default'} ${up}/${results.length} up`)
  return interval ?? 15000
}

async function consoleLoop() {
  const qs = PROBE_ID ? `?probeId=${encodeURIComponent(PROBE_ID)}` : ''
  for (;;) {
    try {
      const r = await fetch(`${URL_}/api/probe/jobs${qs}`, { headers })
      if (!r.ok) throw new Error(`jobs ${r.status}`)
      const { jobs } = await r.json()
      if (Array.isArray(jobs) && jobs.length) {
        for (const job of jobs) {
          const result = await runJob(job)
          const post = await fetch(`${URL_}/api/probe/jobs`, { method: 'POST', headers, body: JSON.stringify(result) })
          if (!post.ok) console.error(`${new Date().toISOString()} job ${job.id} gagal kirim: ${post.status}`)
        }
      }
    } catch (e) {
      console.error(`${new Date().toISOString()} console gagal: ${e.message}`)
    }
    await new Promise((r) => setTimeout(r, CONSOLE_POLL_MS))
  }
}

if (CONSOLE_ENABLED) void consoleLoop()

for (;;) {
  const t0 = Date.now()
  let wait = 15000
  try { wait = await round() } catch (e) { console.error(`${new Date().toISOString()} gagal: ${e.message}`) }
  await new Promise((r) => setTimeout(r, Math.max(1000, wait - (Date.now() - t0))))
}

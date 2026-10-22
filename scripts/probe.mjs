#!/usr/bin/env node
// Probe campus-netmap: jalankan di mesin DALAM LAN kampus (Node 18+, tanpa dependency).
// Mengambil daftar IP perangkat dari server, ping masing-masing, lalu mengirim hasilnya.
//   NETMAP_URL=https://map.example.ac.id NETMAP_PROBE_TOKEN=... node scripts/probe.mjs
// Docker: docker run -d --restart unless-stopped -e NETMAP_URL=... -e NETMAP_PROBE_TOKEN=... campus-netmap node scripts/probe.mjs
import { execFile } from 'node:child_process'

const URL_ = (process.env.NETMAP_URL ?? '').replace(/\/$/, '')
const TOKEN = process.env.NETMAP_PROBE_TOKEN ?? ''
const PARALLEL = Number(process.env.NETMAP_PROBE_PARALLEL) || 16
if (!URL_ || !TOKEN) { console.error('Isi NETMAP_URL dan NETMAP_PROBE_TOKEN'); process.exit(1) }
const IP_OK = /^[0-9A-Za-z][0-9A-Za-z.:-]{0,100}$/
const headers = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }

const ping = (ip) => new Promise((done) => {
  execFile('ping', ['-c', '1', '-W', '2', ip], { timeout: 5000 }, (err, out) => {
    const m = /time[=<]([\d.]+)/.exec(String(out))
    done({ ok: !err, rtt: m ? Number(m[1]) : undefined })
  })
})

async function round() {
  const r = await fetch(`${URL_}/api/probe/targets`, { headers })
  if (!r.ok) throw new Error(`targets ${r.status}`)
  const { interval, targets } = await r.json()
  const queue = targets.filter((t) => IP_OK.test(t.ip)), results = []
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) results.push({ id: t.id, ...(await ping(t.ip)) })
  }))
  const p = await fetch(`${URL_}/api/probe/report`, { method: 'POST', headers, body: JSON.stringify({ results }) })
  if (!p.ok) throw new Error(`report ${p.status}`)
  const up = results.filter((x) => x.ok).length
  console.log(`${new Date().toISOString()} ${up}/${results.length} up`)
  return interval ?? 15000
}

for (;;) {
  const t0 = Date.now()
  let wait = 15000
  try { wait = await round() } catch (e) { console.error(`${new Date().toISOString()} gagal: ${e.message}`) }
  await new Promise((r) => setTimeout(r, Math.max(1000, wait - (Date.now() - t0))))
}

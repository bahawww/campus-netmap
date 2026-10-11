import { execFile } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getYDoc } from 'y-websocket/bin/utils'
import type { Plugin } from 'vite'

// Pemantau status perangkat: ping tiap INTERVAL ke IP semua perangkat di dokumen bersama.
// Status baru dianggap DOWN setelah 2 kali gagal berturut-turut (hindari kedip). Riwayat naik/turun disimpan di .netmap-data/status.json.
const INTERVAL = 15_000
const MAX_EVENTS = 1000
const IP_OK = /^[0-9A-Za-z][0-9A-Za-z.:-]{0,100}$/ // bukan opsi (tidak diawali "-"), tanpa spasi/shell; execFile tanpa shell

export interface LiveState { status: 'up' | 'down'; rtt?: number; since: number; last: number; fails: number }
export interface StatusEvent { t: number; id: string; name: string; status: 'up' | 'down' }

const ping = (ip: string) => new Promise<{ ok: boolean; rtt?: number }>((done) => {
  execFile('ping', ['-c', '1', '-W', '2', ip], { timeout: 5000 }, (err, out) => {
    const m = /time[=<]([\d.]+)/.exec(String(out))
    done({ ok: !err, rtt: m ? Number(m[1]) : undefined })
  })
})

export function monitor(): Plugin {
  return {
    name: 'netmap-monitor',
    configureServer(server) {
      const dir = resolve(server.config.root, '.netmap-data')
      const file = resolve(dir, 'status.json')
      mkdirSync(dir, { recursive: true })
      const state = new Map<string, LiveState>()
      let events: StatusEvent[] = []
      try {
        const j = JSON.parse(readFileSync(file, 'utf8')) as { state?: Record<string, LiveState>; events?: StatusEvent[] }
        Object.entries(j.state ?? {}).forEach(([k, v]) => state.set(k, v))
        events = j.events ?? []
      } catch { /* belum ada */ }
      const save = () => { try { writeFileSync(file, JSON.stringify({ state: Object.fromEntries(state), events })) } catch { /* abaikan */ } }

      const doc = getYDoc('netmap')
      let running = false
      const tick = async () => {
        if (running) return
        running = true
        try {
          const devs = [...doc.getMap('devices').values()].map((v) => v as { properties: { id: string; name: string; ip: string } }).filter((d) => IP_OK.test(d.properties?.ip ?? ''))
          const alive = new Set(devs.map((d) => d.properties.id))
          for (const k of [...state.keys()]) if (!alive.has(k)) state.delete(k)
          let changed = false
          const queue = [...devs]
          await Promise.all(Array.from({ length: 8 }, async () => { // maks 8 ping bersamaan
            for (let d = queue.shift(); d; d = queue.shift()) {
              const { id, name, ip } = d.properties
              const r = await ping(ip), now = Date.now()
              const cur = state.get(id)
              if (!cur) { state.set(id, { status: r.ok ? 'up' : 'down', rtt: r.rtt, since: now, last: now, fails: r.ok ? 0 : 2 }); changed = true; continue }
              cur.last = now
              if (r.ok) { cur.rtt = r.rtt; cur.fails = 0 } else cur.fails++
              const next = r.ok ? 'up' : cur.fails >= 2 ? 'down' : cur.status
              if (next !== cur.status) {
                cur.status = next; cur.since = now; changed = true
                events.push({ t: now, id, name, status: next })
                if (events.length > MAX_EVENTS) events = events.slice(-MAX_EVENTS)
              }
            }
          }))
          if (changed) save()
        } finally { running = false }
      }
      const timer = setInterval(() => tick().catch((e) => server.config.logger.error(String(e))), INTERVAL)
      setTimeout(() => tick().catch(() => undefined), 3000)
      server.httpServer?.on('close', () => clearInterval(timer))

      // GET /api/status → keadaan terkini + 200 kejadian terakhir (login dijaga oleh plugin auth)
      server.middlewares.use('/api/status', (_req, res) => {
        res.setHeader('content-type', 'application/json')
        res.setHeader('cache-control', 'no-store')
        res.end(JSON.stringify({ devices: Object.fromEntries(state), events: events.slice(-200), interval: INTERVAL, now: Date.now() }))
      })
    },
  }
}

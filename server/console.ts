import { execFile } from 'node:child_process'
import { lookupService } from 'node:dns'
import { connect, isIP } from 'node:net'
import type { ServerPlugin } from './host.ts'
import { audit } from './audit.ts'
import { can, reqUser } from './auth.ts'
import { body, json } from './http.ts'
import { db } from './db.ts'
import { readTopo } from './metrics/index.ts'
import type { Topo, TopoDevice } from './metrics/provider.ts'

// Konsol tahap 1: diagnosis BACA SAJA dari server Campus NetMap ke IP perangkat. Tidak ada shell dan tidak ada input bebas:
// klien hanya memilih id perintah, argumen dibentuk di sini dari data peta, dan exec memakai argv (tanpa shell).
// Hanya admin; setiap jalankan masuk log audit sebelum perintahnya dimulai.
const PORTS = [22, 23, 80, 443]
const MAX_OUT = 8000
const TIMEOUT = 25_000

interface Command { id: string; label: string; line: string; run: () => Promise<{ ok: boolean; output: string }> }

const exec = (file: string, args: string[]) => new Promise<{ ok: boolean; output: string }>((done) => {
  execFile(file, args, { timeout: TIMEOUT, maxBuffer: 64 * 1024 }, (err, out, errOut) => {
    const missing = (err as NodeJS.ErrnoException | null)?.code === 'ENOENT'
    done({ ok: !err, output: missing ? `${file} tidak tersedia di server ini` : `${out}${errOut}`.slice(0, MAX_OUT) || String(err?.message ?? '') })
  })
})

const port = (ip: string, p: number) => new Promise<string>((done) => {
  const s = connect({ host: ip, port: p, timeout: 2000 })
  const end = (state: string) => { s.destroy(); done(`${p}/tcp  ${state}`) }
  s.once('connect', () => end('terbuka'))
  s.once('timeout', () => end('tidak menjawab'))
  s.once('error', (e: NodeJS.ErrnoException) => end(e.code === 'ECONNREFUSED' ? 'tertutup' : 'tidak terjangkau'))
})

/** Tetangga ke arah router: BFS dari semua router, lalu induk perangkat ini. */
export function uplink(id: string, topo: Pick<Topo, 'devices' | 'links'>): TopoDevice | null {
  const next = new Map<string, string[]>()
  for (const l of topo.links) for (const [a, b] of [[l.a, l.b], [l.b, l.a]]) next.set(a, [...(next.get(a) ?? []), b])
  const parent = new Map<string, string | null>(topo.devices.filter((d) => d.type === 'router').map((d) => [d.id, null]))
  const queue = [...parent.keys()]
  const ap = new Set(topo.devices.filter((d) => d.type === 'ap').map((d) => d.id))
  const held: string[] = [] // AP baru meneruskan bila tidak ada jalur lain (mis. jembatan nirkabel AP ke AP)
  for (let at = queue.shift(); at; at = queue.shift() ?? held.shift()) for (const n of next.get(at) ?? []) if (!parent.has(n)) { parent.set(n, at); (ap.has(n) ? held : queue).push(n) }
  const up = parent.get(id)
  return topo.devices.find((d) => d.id === up) ?? null
}

function commandsFor(dev: TopoDevice, topo: Topo): Command[] {
  const ip = dev.ip
  if (!isIP(ip)) return []
  const run = (id: string, label: string, file: string, args: string[]): Command => ({ id, label, line: [file, ...args].join(' '), run: () => exec(file, args) })
  const up = uplink(dev.id, topo)
  return [
    run('ping', 'Ping perangkat', 'ping', ['-c', '4', '-W', '2', ip]),
    ...(up && isIP(up.ip) ? [run('ping-uplink', `Ping uplink (${up.name})`, 'ping', ['-c', '4', '-W', '2', up.ip])] : []),
    run('traceroute', 'Traceroute ke perangkat', 'tracepath', ['-n', '-m', '12', ip]), // tracepath: tanpa raw socket, jalan sebagai user node
    {
      id: 'ports', label: 'Cek port manajemen', line: `cek TCP ${PORTS.join(',')} ${ip}`,
      run: async () => ({ ok: true, output: (await Promise.all(PORTS.map((p) => port(ip, p)))).join('\n') }),
    },
    {
      id: 'dns', label: 'Nama DNS balik', line: `nama balik ${ip}`,
      run: () => new Promise((done) => lookupService(ip, 0, (e, host) => done(e || host === ip ? { ok: false, output: 'tidak ada nama terdaftar' } : { ok: true, output: host }))),
    },
  ]
}

const history = (device: string) => db.prepare("SELECT t, user, detail FROM audit WHERE action = 'konsol.jalankan' AND target = ? ORDER BY seq DESC LIMIT 8").all(device)

const running = new Set<string>()

// GET /api/console/<id perangkat> → perintah dan riwayat · POST /api/console/<id> {command} → keluaran. Admin saja.
export function diagnostics(): ServerPlugin {
  return {
    name: 'netmap-console',
    install(server) {
      server.middlewares.use('/api/console', async (req, res) => {
        const user = reqUser(req)
        if (!can(user, 'admin')) return json(res, 403, { error: 'Hanya admin' })
        let id = ''
        try { id = decodeURIComponent((req.url ?? '/').split('?')[0].slice(1)) } catch { return json(res, 400, { error: 'url' }) }
        const topo = readTopo()
        const dev = topo.devices.find((d) => d.id === id)
        if (!dev) return json(res, 404, { error: 'perangkat tidak ada' })
        const commands = commandsFor(dev, topo)
        if (req.method === 'GET') return json(res, 200, { ip: dev.ip, commands: commands.map(({ id, label, line }) => ({ id, label, line })), history: history(id) })
        if (req.method !== 'POST') return json(res, 405, { error: 'method' })
        const b = await body(req)
        const cmd = commands.find((c) => c.id === b?.command)
        if (!cmd) return json(res, 400, { error: isIP(dev.ip) ? 'perintah tidak dikenal' : 'perangkat belum punya alamat IP yang sah' })
        if (running.has(user!.username)) return json(res, 429, { error: 'tunggu perintah sebelumnya selesai' })
        running.add(user!.username)
        try {
          audit(user, 'konsol.jalankan', id, cmd.line)
          const start = Date.now()
          const r = await cmd.run()
          json(res, 200, { ...r, line: cmd.line, ms: Date.now() - start })
        } finally { running.delete(user!.username) }
      })
    },
  }
}

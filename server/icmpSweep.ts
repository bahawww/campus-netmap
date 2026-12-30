import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

// Satu echo, timeout miss ~2 dtk, RTT dalam md bila hidup. Sweep paralel lewat helper ICMP;
// bila soket datagram ICMP tidak tersedia (sysctl host), kembali ke ping 8-lebar.
export const IP_OK = /^[0-9A-Za-z][0-9A-Za-z.:-]{0,100}$/
const PING_TIMEOUT_MS = 5000
const MISS_MS = 2000
const FALLBACK_CONCURRENCY = 8

export interface SweepRow { ip: string; ok: boolean; rtt?: number }

export function parseSweepOutput(out: string): SweepRow[] {
  const rows: SweepRow[] = []
  for (const line of out.split('\n')) {
    const m = /^(\S+) (UP|DOWN)(?: ([\d.]+))?$/.exec(line.trim())
    if (!m) continue
    const rtt = m[3] !== undefined ? Number(m[3]) : undefined
    rows.push({ ip: m[1], ok: m[2] === 'UP', ...(m[2] === 'UP' && rtt !== undefined && Number.isFinite(rtt) ? { rtt } : {}) })
  }
  return rows
}

const pingArgs = (ip: string) => ['-c', '1', '-W', '2', ip]

export const pingOne = (ip: string) => new Promise<{ ok: boolean; rtt?: number }>((done) => {
  if (!IP_OK.test(ip)) { done({ ok: false }); return }
  execFile('ping', pingArgs(ip), { timeout: PING_TIMEOUT_MS }, (err, out) => {
    const m = /time[=<]([\d.]+)/.exec(String(out))
    done({ ok: !err, rtt: m ? Number(m[1]) : undefined })
  })
})

const helperCandidates = () => [
  process.env.NETMAP_ICMP_SWEEP,
  '/usr/local/bin/icmp-sweep',
  resolve('scripts/icmp-sweep'),
].filter((p): p is string => !!p)

export const findSweepHelper = () => helperCandidates().find((p) => existsSync(p)) ?? null

const sweepWithPing = async (ips: string[]): Promise<SweepRow[]> => {
  const out: SweepRow[] = ips.map((ip) => ({ ip, ok: false }))
  let next = 0
  await Promise.all(Array.from({ length: Math.min(FALLBACK_CONCURRENCY, ips.length) }, async () => {
    for (let i = next++; i < ips.length; i = next++) {
      const r = await pingOne(ips[i])
      out[i] = { ip: ips[i], ok: r.ok, ...(r.rtt !== undefined ? { rtt: r.rtt } : {}) }
    }
  }))
  return out
}

const sweepWithHelper = (bin: string, ips: string[]) => new Promise<SweepRow[] | null>((done) => {
  const pace = process.env.NETMAP_ICMP_PACE_US
  const args = ['-t', String(MISS_MS), ...(pace !== undefined && pace !== '' ? ['-i', pace] : [])]
  const child = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'] })
  let stdout = ''
  const timer = setTimeout(() => { child.kill('SIGKILL') }, Math.max(8000, MISS_MS + ips.length * 2 + 2000))
  child.stdout.on('data', (c) => { stdout += String(c) })
  child.stderr.on('data', () => undefined)
  child.on('error', () => { clearTimeout(timer); done(null) })
  child.on('close', (code) => {
    clearTimeout(timer)
    if (code === 3) { done(null); return }
    if (code !== 0) { done(null); return }
    const rows = parseSweepOutput(stdout)
    if (rows.length !== ips.length) { done(null); return }
    done(rows)
  })
  child.stdin.on('error', () => undefined)
  child.stdin.end(ips.join('\n') + '\n')
})

export async function sweepIps(ips: string[]): Promise<SweepRow[]> {
  const cleaned = ips.map((ip) => (IP_OK.test(ip) ? ip : ''))
  const valid = cleaned.map((ip, i) => ({ ip, i })).filter((x) => x.ip)
  const result: SweepRow[] = ips.map((ip) => ({ ip, ok: false }))
  if (!valid.length) return result
  const list = valid.map((x) => x.ip)
  const bin = findSweepHelper()
  let rows: SweepRow[] | null = null
  if (bin) rows = await sweepWithHelper(bin, list)
  if (!rows) rows = await sweepWithPing(list)
  valid.forEach((x, k) => { result[x.i] = rows![k] ?? { ip: x.ip, ok: false } })
  return result
}

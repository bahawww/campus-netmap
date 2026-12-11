import type { InterfaceStatus, ResourceUsage, TrafficTotals } from './types.ts'

// Laju bit/detik dari counter oktet kumulatif (ifHCInOctets, rx-byte): butuh dua sampel.
// Counter turun = perangkat reboot atau counter di-reset → laju tidak diketahui untuk sampel ini (bukan angka negatif).
export class RateTracker {
  private last = new Map<string, { v: number; t: number }>()
  rate(key: string, octets: number | null, t: number): number | null {
    if (octets === null || !Number.isFinite(octets)) return null
    const prev = this.last.get(key)
    this.last.set(key, { v: octets, t })
    if (!prev || t <= prev.t || octets < prev.v) return null
    return ((octets - prev.v) * 8 * 1000) / (t - prev.t)
  }
  has(prefix: string): boolean {
    for (const k of this.last.keys()) if (k.startsWith(prefix)) return true
    return false
  }
}

export function totals(ifs: InterfaceStatus[]): TrafficTotals {
  let inBps = 0, outBps = 0, measured = 0
  for (const i of ifs) {
    if (i.inBps === null && i.outBps === null) continue
    inBps += i.inBps ?? 0; outBps += i.outBps ?? 0; measured++
  }
  return { inBps, outBps, measured }
}

export function resources(cpuPct: number | null, used: number | null, total: number | null): ResourceUsage {
  const ok = used !== null && total !== null && total > 0
  return {
    cpuPct: cpuPct === null || !Number.isFinite(cpuPct) ? null : Math.round(Math.min(100, Math.max(0, cpuPct)) * 10) / 10,
    memUsedBytes: ok ? used : null,
    memTotalBytes: ok ? total : null,
    memPct: ok ? Math.round((used / total) * 1000) / 10 : null,
  }
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

// Jalankan fn untuk tiap item dengan batas paralel (poll SNMP/REST ke banyak perangkat)
export async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (let i = next++; i < items.length; i = next++) out[i] = await fn(items[i])
  }))
  return out
}

// Uptime RouterOS: "1w2d3h4m5s", "3h4m5s", atau format lama "2w3d04:05:06" / "03:04:05"
export function parseRosUptime(s: string | undefined | null): number | null {
  if (!s) return null
  // Bagian jam di belakang ("2w3d04:05:06") dipisah dulu, sisanya satuan w/d/h/m/s
  const clock = /(\d+):(\d{2}):(\d{2})$/.exec(s)
  const head = clock ? s.slice(0, clock.index) : s
  let sec = clock ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) : 0
  const unit: Record<string, number> = { w: 604800, d: 86400, h: 3600, m: 60, s: 1 }
  let matched = ''
  for (const m of head.matchAll(/(\d+)([wdhms])/g)) { sec += Number(m[1]) * unit[m[2]]; matched += m[0] }
  return matched === head && (matched || clock) ? sec : null
}

// FNV-1a 32-bit + mulberry32: angka "acak" yang sama untuk input yang sama (data mock deterministik, bisa dites)
export function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return h >>> 0
}
export function rng(seed: string): () => number {
  let a = hash(seed)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

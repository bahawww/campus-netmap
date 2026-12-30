import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// db.ts ikut terimpor: arahkan ke direktori sementara dulu
let S: typeof import('../server/sla.ts')
let db: typeof import('../server/db.ts').db
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-sla-'))
  S = await import('../server/sla.ts')
  ;({ db } = await import('../server/db.ts'))
  const put = db.prepare('INSERT INTO rtt_hourly (id, hour, n, up, rtt_n, rtt_sum) VALUES (?, ?, ?, ?, ?, ?)')
  // a: 2 jam berisi sampel (10/10 dan 5/10), b: 1 jam 30/30, c: hanya sampel di luar jendela 7 hari
  put.run('a', NOW_H, 10, 10, 10, 100); put.run('a', NOW_H - 5, 10, 5, 5, 100)
  put.run('b', NOW_H - 1, 30, 30, 30, 30)
  put.run('c', NOW_H - 24 * 10, 10, 0, 0, 0)
  // d: 3 jam berurutan semua down tanpa kejadian status (H21), lalu satu jam sebagian
  put.run('d', NOW_H - 10, 10, 0, 0, 0); put.run('d', NOW_H - 9, 10, 0, 0, 0); put.run('d', NOW_H - 8, 10, 0, 0, 0); put.run('d', NOW_H - 6, 10, 5, 5, 50)
  const ev = db.prepare('INSERT INTO status_events (t, id, name, status) VALUES (?, ?, ?, ?)')
  ev.run(NOW - 50 * H, 'a', 'A', 'down'); ev.run(NOW - 49 * H, 'a', 'A', 'up') // insiden 1 jam
  ev.run(NOW - 3 * H, 'a', 'A', 'down') // masih down: 3 jam sampai sekarang
  ev.run(NOW - 24 * 9 * H, 'c', 'C', 'down') // down sebelum jendela 7 hari, belum pulih
})
const H = 3_600_000, NOW = 1_800_000_000_000 + 30 * 60_000, NOW_H = Math.floor(NOW / H)
const topo = { buildings: [{ id: 'g1', name: 'Gedung 1' }], devices: [{ id: 'a', name: 'A', building: 'g1' }, { id: 'b', name: 'B', building: 'g1' }, { id: 'c', name: 'C', building: '' }] }

describe('laporan SLA', () => {
  it('uptime per perangkat = sum(up)/sum(n), jam kosong tidak dihitung down', () => {
    const r = S.slaReport(topo, 7, 'device', NOW, 99.5).rows
    const a = r.find((x) => x.id === 'a')!
    expect(a.uptime).toBe(75) // 15/20, bukan dibagi 168 jam
    expect(a.rtt).toBe(200 / 15)
    expect(a.coverage).toBeCloseTo((2 / 168) * 100)
    expect(a.incidents).toBe(2)
    expect(a.longestDown).toBe(3 * H)
  })
  it('gedung = rata-rata berbobot sampel perangkatnya', () => {
    const g = S.slaReport(topo, 7, 'building', NOW, 99.5).rows.find((x) => x.id === 'g1')!
    expect(g.uptime).toBe((45 / 50) * 100) // bukan rata-rata biasa (75 + 100) / 2
    expect(g.rtt).toBe(230 / 45)
    expect(g.coverage).toBeCloseTo((3 / (168 * 2)) * 100)
    expect(g.devices!.map((d) => d.id)).toEqual(['a', 'b'])
  })
  it('perangkat tanpa sampel di jendela: uptime null, down sejak sebelum jendela dihitung dari awal jendela', () => {
    const rep = S.slaReport(topo, 7, 'device', NOW, 99.5)
    const c = rep.rows.find((x) => x.id === 'c')!
    expect(c.uptime).toBeNull()
    expect(c.incidents).toBe(0)
    expect(c.longestDown).toBe(NOW - rep.from)
    expect(S.slaReport(topo, 30, 'device', NOW, 99.5).rows.find((x) => x.id === 'c')!.uptime).toBe(0)
  })
  it('H21: mati terlama juga dihitung dari jam berurutan yang semua sampelnya down, walau tanpa kejadian status', () => {
    const d = S.slaReport({ ...topo, devices: [...topo.devices, { id: 'd', name: 'D', building: 'g2' }] }, 7, 'device', NOW, 99.5).rows.find((x) => x.id === 'd')!
    expect(d.uptime).toBe(12.5)
    expect(d.incidents).toBe(0)
    expect(d.longestDown).toBe(3 * H)
  })
  it('validasi parameter dan target', () => {
    expect(S.parseSlaQuery('')).toEqual({ days: 7, by: 'building' })
    expect(S.parseSlaQuery('days=30&by=device')).toEqual({ days: 30, by: 'device' })
    for (const q of ['days=14', 'days=abc', 'days=', 'by=room', 'days=7&by=']) expect(S.parseSlaQuery(q)).toBeNull()
    expect(S.slaTarget(undefined)).toBe(99.5)
    expect(S.slaTarget('99.9')).toBe(99.9)
    for (const v of ['', 'x', '0', '101']) expect(S.slaTarget(v)).toBe(99.5)
  })
  it('cache JSON SLA: hit kedua memakai payload yang sama sampai invalidate', () => {
    S.invalidateSlaCache()
    const first = S.cachedSlaJson(topo, 7, 'device', NOW, 99.5, 'Asia/Jakarta')
    const parsed = JSON.parse(first) as { rows: { id: string; n: number }[] }
    const a = parsed.rows.find((x) => x.id === 'a')!
    db.prepare('INSERT INTO rtt_hourly (id, hour, n, up, rtt_n, rtt_sum) VALUES (?, ?, ?, ?, ?, ?)').run('a', NOW_H - 2, 10, 10, 10, 10)
    const stale = S.cachedSlaJson(topo, 7, 'device', NOW, 99.5, 'Asia/Jakarta')
    expect(stale).toBe(first)
    expect(JSON.parse(stale).rows.find((x: { id: string }) => x.id === 'a').n).toBe(a.n)
    S.invalidateSlaCache()
    const fresh = JSON.parse(S.cachedSlaJson(topo, 7, 'device', NOW, 99.5, 'Asia/Jakarta')) as { rows: { id: string; n: number }[] }
    expect(fresh.rows.find((x) => x.id === 'a')!.n).toBe(a.n + 10)
  })
  it('agregat GROUP BY sama dengan jalan per jam pada fixture', () => {
    const hours = 7 * 24
    const walk = new Map<string, { n: number; up: number; rtt_n: number; rtt_sum: number; hours: number }>()
    for (const r of db.prepare('SELECT id, hour, n, up, rtt_n, rtt_sum FROM rtt_hourly WHERE hour > ? AND n > 0').all(NOW_H - hours) as { id: string; n: number; up: number; rtt_n: number; rtt_sum: number }[]) {
      const cur = walk.get(r.id) ?? { n: 0, up: 0, rtt_n: 0, rtt_sum: 0, hours: 0 }
      cur.n += r.n; cur.up += r.up; cur.rtt_n += r.rtt_n; cur.rtt_sum += r.rtt_sum; cur.hours += 1
      walk.set(r.id, cur)
    }
    const grouped = db.prepare(`SELECT id, SUM(n) AS n, SUM(up) AS up, SUM(rtt_n) AS rtt_n, SUM(rtt_sum) AS rtt_sum, COUNT(*) AS hours
      FROM rtt_hourly WHERE hour > ? AND n > 0 GROUP BY id`).all(NOW_H - hours) as { id: string; n: number; up: number; rtt_n: number; rtt_sum: number; hours: number }[]
    expect(grouped.length).toBe(walk.size)
    for (const g of grouped) {
      const w = walk.get(g.id)!
      expect({ n: Number(g.n), up: Number(g.up), rtt_n: Number(g.rtt_n), rtt_sum: Number(g.rtt_sum), hours: Number(g.hours) }).toEqual(w)
    }
    const rows = S.slaReport(topo, 7, 'device', NOW, 99.5).rows
    for (const row of rows) {
      const w = walk.get(row.id)
      if (!w) { expect(row.n).toBe(0); continue }
      expect(row.n).toBe(w.n)
      expect(row.up).toBe(w.up)
      expect(row.rtt).toBe(w.rtt_n ? w.rtt_sum / w.rtt_n : null)
      expect(row.coverage).toBeCloseTo((w.hours / hours) * 100)
    }
  })
  it('cachedSlaJsonAsync menghasilkan JSON yang sama dengan jalur sinkron', async () => {
    S.invalidateSlaCache()
    const sync = S.cachedSlaJson(topo, 7, 'building', NOW, 99.5, 'Asia/Jakarta')
    S.invalidateSlaCache()
    const asyncBody = await S.cachedSlaJsonAsync(topo, 7, 'building', NOW, 99.5, 'Asia/Jakarta')
    expect(asyncBody).toBe(sync)
  })
  it('hasil hitung yang selesai setelah invalidate tidak mengisi cache generasi baru', async () => {
    S.invalidateSlaCache()
    const pending = S.cachedSlaJsonAsync(topo, 7, 'device', NOW, 99.5, 'Asia/Jakarta')
    S.invalidateSlaCache()
    await pending
    db.prepare('INSERT INTO rtt_hourly (id, hour, n, up, rtt_n, rtt_sum) VALUES (?, ?, ?, ?, ?, ?)').run('a', NOW_H - 3, 4, 4, 4, 4)
    const fresh = JSON.parse(S.cachedSlaJson(topo, 7, 'device', NOW, 99.5, 'Asia/Jakarta')) as { rows: { id: string; n: number }[] }
    const before = JSON.parse(await pending) as { rows: { id: string; n: number }[] }
    expect(fresh.rows.find((x) => x.id === 'a')!.n).toBe(before.rows.find((x) => x.id === 'a')!.n + 4)
  })
  it('cache SLA memisahkan days, by, target, dan tz', () => {
    S.invalidateSlaCache()
    const a = S.cachedSlaJson(topo, 7, 'building', NOW, 99.5, 'Asia/Jakarta')
    const b = S.cachedSlaJson(topo, 30, 'building', NOW, 99.5, 'Asia/Jakarta')
    const c = S.cachedSlaJson(topo, 7, 'device', NOW, 99.5, 'Asia/Jakarta')
    const d = S.cachedSlaJson(topo, 7, 'building', NOW, 99.9, 'Asia/Jakarta')
    const e = S.cachedSlaJson(topo, 7, 'building', NOW, 99.5, 'UTC')
    expect(JSON.parse(a).days).toBe(7)
    expect(JSON.parse(b).days).toBe(30)
    expect(JSON.parse(c).by).toBe('device')
    expect(JSON.parse(d).target).toBe(99.9)
    expect(JSON.parse(e).tz).toBe('UTC')
    expect(new Set([a, b, c, d, e]).size).toBe(5)
  })
})

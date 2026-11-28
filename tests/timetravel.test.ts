import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

// db.ts ikut terimpor: arahkan ke direktori sementara dulu
let T: typeof import('../server/timetravel.ts')
const NOW = 1_800_000_000_000, M = 60_000
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-tt-'))
  T = await import('../server/timetravel.ts')
  const { db } = await import('../server/db.ts')
  const ev = db.prepare('INSERT INTO status_events (t, id, name, status) VALUES (?, ?, ?, ?)')
  ev.run(NOW - 60 * M, 'a', 'A', 'down'); ev.run(NOW - 30 * M, 'a', 'A', 'up')
  ev.run(NOW - 40 * M, 'b', 'B', 'up'); ev.run(NOW - 40 * M, 'b', 'B', 'down') // t sama: yang tercatat belakangan menang
})

describe('putar ulang status', () => {
  it('rekonstruksi: event terakhir <= t, event sesudah t diabaikan, tanpa event = unknown', () => {
    expect(T.statusAt(['a', 'b', 'c'], NOW - 45 * M)).toEqual({ a: 'down', b: 'unknown', c: 'unknown' })
    expect(T.statusAt(['a', 'b'], NOW - 40 * M)).toEqual({ a: 'down', b: 'down' })
    expect(T.statusAt(['a', 'b'], NOW - 30 * M)).toEqual({ a: 'up', b: 'down' })
    expect(T.statusAt(['a', 'b'], NOW - 50 * M)).toEqual({ a: 'down', b: 'unknown' })
  })
  it('range = event tertua dan terbaru', () => {
    expect(T.statusRange()).toEqual({ oldest: NOW - 60 * M, newest: NOW - 30 * M })
    expect(T.statusMarks().map((m) => m.t)).toEqual([NOW - 60 * M, NOW - 40 * M, NOW - 40 * M, NOW - 30 * M])
  })
  it('validasi t: masa depan, lebih tua dari riwayat, bukan angka, tanpa riwayat', () => {
    const r = { oldest: NOW - 60 * M, newest: NOW - 30 * M }
    expect(T.parseAt(`t=${NOW - 10 * M}`, r, NOW)).toBe(NOW - 10 * M)
    expect(T.parseAt(`t=${NOW - 60 * M}`, r, NOW)).toBe(NOW - 60 * M)
    expect(T.parseAt(`t=${NOW + 1}`, r, NOW)).toMatch(/masa depan/)
    expect(T.parseAt(`t=${NOW - 61 * M}`, r, NOW)).toMatch(/tertua/)
    for (const q of ['', 't=', 't=abc', 't=-5', 't=1.5', 't=1e12']) expect(typeof T.parseAt(q, r, NOW)).toBe('string')
    expect(T.parseAt(`t=${NOW}`, { oldest: null, newest: null }, NOW)).toMatch(/belum ada/)
  })
})

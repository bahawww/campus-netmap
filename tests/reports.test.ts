import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// db.ts ikut terimpor: arahkan ke direktori sementara dulu
let S: typeof import('../server/sla.ts')
let db: typeof import('../server/db.ts').db
const H = 3_600_000, D = 24 * H
const NOW = Date.UTC(2026, 11, 14, 3) // Senin 14 Des 2026 10.00 WIB
const topo = { buildings: [{ id: 'A', name: 'Gedung A' }], devices: [{ id: 'x', name: 'x', building: 'A' }, { id: 'y', name: 'y', building: 'A' }] }
const put = (id: string, t: number, up: number) => db.prepare('INSERT INTO rtt_hourly (id, hour, n, up, rtt_n, rtt_sum) VALUES (?, ?, 1, ?, 0, 0)').run(id, Math.floor(t / H), up)

beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-reports-'))
  S = await import('../server/sla.ts')
  ;({ db } = await import('../server/db.ts'))
})
beforeEach(() => db.exec('DELETE FROM rtt_hourly; DELETE FROM status_events'))

describe('kotak 30 hari per gedung', () => {
  it('hijau, sebagian, gedung mati, dan tanpa data; hari mengikuti zona kampus', () => {
    put('x', NOW, 1); put('y', NOW, 1)
    put('x', NOW - D, 0); put('y', NOW - D, 1)
    put('x', NOW - 2 * D, 0); put('y', NOW - 2 * D, 0)
    const g = S.dayGrid(topo, NOW).A
    expect(g).toHaveLength(30)
    expect(g.slice(-4)).toBe('-dpu')
  })
})

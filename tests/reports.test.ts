import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// db.ts ikut terimpor: arahkan ke direktori sementara dulu
let R: typeof import('../server/reports.ts')
let S: typeof import('../server/sla.ts')
let db: typeof import('../server/db.ts').db
const H = 3_600_000, D = 24 * H
const NOW = Date.UTC(2026, 11, 14, 3) // Senin 14 Des 2026 10.00 WIB
const topo = { buildings: [{ id: 'A', name: 'Gedung A' }], devices: [{ id: 'x', name: 'x', building: 'A' }, { id: 'y', name: 'y', building: 'A' }] }
const put = (id: string, t: number, up: number) => db.prepare('INSERT INTO rtt_hourly (id, hour, n, up, rtt_n, rtt_sum) VALUES (?, ?, 1, ?, 0, 0)').run(id, Math.floor(t / H), up)

beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-reports-'))
  R = await import('../server/reports.ts')
  S = await import('../server/sla.ts')
  ;({ db } = await import('../server/db.ts'))
})
beforeEach(() => db.exec("DELETE FROM rtt_hourly; DELETE FROM status_events; DELETE FROM meta WHERE k LIKE 'report.%'"))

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

describe('kirim terjadwal', () => {
  it('kunci periode: mingguan berganti Senin 07.00 WIB, bulanan tanggal 1 07.00', () => {
    const wib = (d: number, h: number) => Date.UTC(2026, 11, d, h - 7)
    expect(R.periodKey('weekly', wib(14, 6))).toBe(R.periodKey('weekly', wib(13, 12)))
    expect(R.periodKey('weekly', wib(14, 7))).not.toBe(R.periodKey('weekly', wib(14, 6)))
    expect(R.periodKey('monthly', wib(1, 6))).toBe('2026-11')
    expect(R.periodKey('monthly', wib(1, 7))).toBe('2026-12')
  })

  it('tidak langsung terkirim saat disimpan, terkirim sekali di periode berikutnya, dan tidak bila mati', async () => {
    const send = vi.fn(async () => true)
    R.saveSchedule('weekly', NOW)
    await R.sendDue(topo, send, NOW + H)
    expect(send).not.toHaveBeenCalled()
    await R.sendDue(topo, send, NOW + 7 * D)
    await R.sendDue(topo, send, NOW + 7 * D + H)
    expect(send).toHaveBeenCalledTimes(1)
    expect(R.readSchedule().lastSent).toBe(NOW + 7 * D)
    R.saveSchedule('off', NOW)
    await R.sendDue(topo, send, NOW + 30 * D)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('gagal kirim dicoba lagi', async () => {
    const send = vi.fn(async () => false)
    R.saveSchedule('weekly', NOW)
    await R.sendDue(topo, send, NOW + 7 * D)
    await R.sendDue(topo, send, NOW + 7 * D + H)
    expect(send).toHaveBeenCalledTimes(2)
    expect(R.readSchedule().lastSent).toBeNull()
  })
})

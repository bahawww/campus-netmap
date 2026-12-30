import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// db.ts ikut terimpor: arahkan ke direktori sementara dulu
let A: typeof import('../server/alarms.ts')
let N: typeof import('../server/notifications.ts')
let db: typeof import('../server/db.ts').db
let ani: number
let budi: number
const NOW = 1_800_000_000_000
const topo = {
  buildings: [{ id: 'LTT', name: 'LTT', floors: [{ level: 0, name: 'LTT.I' }] }],
  devices: [
    { id: 'sw1', name: 'SW-1', type: 'switch', ip: '', building: 'LTT', level: 0, room: '' },
    { id: 'ap1', name: 'AP-1', type: 'ap', ip: '', building: 'LTT', level: 0, room: '' },
  ],
  links: [],
}
const list = (id: number, username = 'ani') => N.listNotifications({ id, username }, topo, NOW + 10_000)

beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-notif-'))
  A = await import('../server/alarms.ts')
  N = await import('../server/notifications.ts')
  ;({ db } = await import('../server/db.ts'))
  const add = db.prepare("INSERT INTO users (username, name, role, hash, created) VALUES (?, ?, 'editor', 'x', 0)")
  ani = Number(add.run('ani', 'Ani').lastInsertRowid)
  budi = Number(add.run('budi', 'Budi').lastInsertRowid)
})
beforeEach(() => db.exec('DELETE FROM notifications; DELETE FROM alarms'))

describe('notifikasi', () => {
  it('alarm baru jadi satu notifikasi; switch kritis, AP sendirian tidak', () => {
    A.onStatus('sw1', 'SW-1', 'down', NOW)
    A.onStatus('sw1', 'SW-1', 'down', NOW + 1) // tidak dobel
    A.onStatus('ap1', 'AP-1', 'down', NOW + 2)
    expect(list(ani)).toMatchObject([
      { kind: 'alarm', title: 'AP-1 mati', critical: false, read: false, state: 'open', where: 'LTT, LTT.I' },
      { kind: 'alarm', title: 'SW-1 mati', critical: true, affected: 0 },
    ])
  })

  it('alarm anak digabung ke akarnya', () => {
    A.onStatus('sw1', 'SW-1', 'down', NOW)
    A.onStatus('ap1', 'AP-1', 'down', NOW + 1)
    db.exec("UPDATE alarms SET parent = (SELECT id FROM alarms WHERE device = 'sw1') WHERE device = 'ap1'")
    expect(list(ani)).toMatchObject([{ title: 'SW-1 mati', affected: 1 }])
    expect(list(ani)).toHaveLength(1)
  })

  it('pulih: baris alarm diganti kejadian pulih dengan lama mati', () => {
    A.onStatus('sw1', 'SW-1', 'down', NOW)
    A.onStatus('sw1', 'SW-1', 'up', NOW + 5 * 60_000)
    expect(list(ani)).toMatchObject([{ kind: 'system', title: 'SW-1 pulih', body: 'Mati 5 menit' }])
  })

  it('status dibaca dan tunda milik tiap pengguna', () => {
    A.onStatus('sw1', 'SW-1', 'down', NOW)
    const [n] = list(ani)
    N.markRead(ani, [n.id], NOW)
    N.snooze(ani, n.id, NOW + 3_600_000)
    expect(list(ani)[0]).toMatchObject({ read: true, snoozed: NOW + 3_600_000 })
    expect(list(budi, 'budi')[0]).toMatchObject({ read: false, snoozed: null })
    N.markRead(budi, 'all', NOW)
    expect(list(budi, 'budi')[0].read).toBe(true)
  })

  it('tunda lewat waktunya tidak berlaku lagi; id tak dikenal diabaikan', () => {
    A.onStatus('sw1', 'SW-1', 'down', NOW)
    N.snooze(ani, list(ani)[0].id, NOW + 1)
    expect(list(ani)[0].snoozed).toBeNull()
    expect(() => N.markRead(ani, [999_999], NOW)).not.toThrow()
  })

  it('migrasi memasang indeks alarms(parent, state) untuk hitungan affected', () => {
    const idx = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'alarms_parent_state'").get() as { sql: string } | undefined
    expect(idx?.sql).toMatch(/alarms\s*\(\s*parent\s*,\s*state\s*\)/i)
    const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT n.id,
        (SELECT COUNT(*) FROM alarms c WHERE c.parent = a.id AND c.state != 'resolved') AS affected
      FROM notifications n
      LEFT JOIN alarms a ON a.id = n.alarm_id`).all() as { detail: string }[]
    const details = plan.map((r) => r.detail).join('\n')
    expect(details).toMatch(/alarms_parent_state/)
    expect(details).not.toMatch(/SCAN c\b/)
  })

  it('jam tenang melewati tengah malam, zona waktu kampus', () => {
    const at = (h: number) => new Date(Date.UTC(2026, 11, 12, h - 7)) // WIB = UTC+7
    expect(N.isQuiet('22-06', at(23))).toBe(true)
    expect(N.isQuiet('22-06', at(5))).toBe(true)
    expect(N.isQuiet('22-06', at(6))).toBe(false)
    expect(N.isQuiet('22-06', at(12))).toBe(false)
    expect(N.isQuiet(undefined, at(23))).toBe(false)
    expect(N.isQuiet('ngawur', at(23))).toBe(false)
  })
})

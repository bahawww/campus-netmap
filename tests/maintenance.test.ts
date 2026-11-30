import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

// db.ts ikut terimpor: arahkan ke direktori sementara dulu
let M: typeof import('../server/maintenance.ts')
let A: typeof import('../server/alarms.ts')
let db: typeof import('../server/db.ts').db
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-maint-'))
  M = await import('../server/maintenance.ts')
  A = await import('../server/alarms.ts')
  ;({ db } = await import('../server/db.ts'))
})
const H = 3_600_000
const add = (scope: string, target: string | null, start: number, end: number) =>
  db.prepare('INSERT INTO maintenance (title, start, "end", scope, target, created) VALUES (?, ?, ?, ?, ?, 0)').run('uji', start, end, scope, target)
const of = (device: string) => A.listAlarms(['open', 'ack', 'resolved'], 500).filter((a) => a.device === device)

describe('window maintenance', () => {
  it('cakupan perangkat, gedung, dan semua; end eksklusif', () => {
    add('device', 'sw1', 1000, 2000)
    add('building', 'B1', 5000, 6000)
    expect(M.inMaintenance('sw1', 'B9', 1000)).toBe(true)
    expect(M.inMaintenance('sw1', 'B9', 2000)).toBe(false)
    expect(M.inMaintenance('sw2', 'B9', 1500)).toBe(false)
    expect(M.inMaintenance('sw2', 'B1', 5500)).toBe(true)
    add('all', null, 9000, 9500)
    expect(M.inMaintenance('apa', 'saja', 9200)).toBe(true)
  })

  it('DOWN saat window: alarm diredam, notify tidak dikirim; window lewat: alarm normal lagi', () => {
    add('device', 'r1', 10 * H, 11 * H)
    expect(M.statusChange('r1', 'B2', 'Router 1', 'down', 10 * H + 5)).toBe(false)
    expect(of('r1')).toMatchObject([{ state: 'open', suppressed: 1 }])
    expect(M.statusChange('r1', 'B2', 'Router 1', 'up', 10 * H + 9)).toBe(false) // pulih dalam window juga senyap
    expect(M.statusChange('r1', 'B2', 'Router 1', 'down', 12 * H)).toBe(true)
    expect(of('r1')[0]).toMatchObject({ state: 'open', suppressed: 0 })
  })

  it('masih DOWN saat window berakhir: alarm dilepas dan dinotifikasi sekali', () => {
    add('building', 'B3', 20 * H, 21 * H)
    M.statusChange('ap1', 'B3', 'AP 1', 'down', 20 * H + 1)
    const bld = () => 'B3'
    expect(M.releaseSuppressed(bld, 20 * H + 2)).toHaveLength(0)
    expect(M.releaseSuppressed(bld, 21 * H).map((a) => a.device)).toEqual(['ap1'])
    expect(of('ap1')[0].suppressed).toBe(0)
    expect(M.releaseSuppressed(bld, 21 * H + 1)).toHaveLength(0)
  })
})

describe('validasi window', () => {
  const topo = { buildings: [{ id: 'B1', name: 'Gedung 1', floors: [] }], devices: [{ id: 'sw1', name: 'Switch 1', type: 'switch', ip: '', building: 'B1', level: 0, room: '' }] }
  const now = 1_000 * H
  const ok = { title: ' Ganti UPS ', scope: 'building', target: 'B1', start: now, end: now + 2 * H }
  it('menerima window sah, judul dirapikan, target null untuk all', () => {
    expect(M.validateWindow(ok, topo, now)).toEqual({ title: 'Ganti UPS', scope: 'building', target: 'B1', start: now, end: now + 2 * H })
    expect(M.validateWindow({ ...ok, scope: 'all', target: 'x' }, topo, now)).toMatchObject({ scope: 'all', target: null })
  })
  it.each([
    [{ title: '' }, 'judul'],
    [{ title: 'x'.repeat(101) }, 'judul'],
    [{ scope: 'lantai' }, 'cakupan'],
    [{ start: 'kemarin' }, 'mulai'],
    [{ end: now + 0.5 }, 'mulai'],
    [{ end: now }, 'selesai harus setelah mulai'],
    [{ end: now - H }, 'selesai harus setelah mulai'],
    [{ end: now + 7 * 24 * H + 1 }, 'durasi maksimal 7 hari'],
    [{ start: now - 3 * H, end: now - H }, 'sudah lewat'],
    [{ target: 'B9' }, 'gedung tidak ada'],
    [{ scope: 'device', target: 'B1' }, 'perangkat tidak ada'],
  ])('menolak %o', (patch, msg) => {
    const r = M.validateWindow({ ...ok, ...patch }, topo, now)
    expect(typeof r === 'string' && r).toContain(msg)
  })
})

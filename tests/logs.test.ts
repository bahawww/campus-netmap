import { createSocket } from 'node:dgram'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

// db.ts ikut terimpor: arahkan ke direktori sementara dulu
let L: typeof import('../server/logs.ts')
let db: typeof import('../server/db.ts').db
const NOW = 1_800_000_000_000
const topo = {
  buildings: [{ id: 'LTT', name: 'LTT', floors: [] }, { id: 'SB', name: 'SB', floors: [] }],
  devices: [
    { id: 'sw1', name: 'SW-1', type: 'switch', ip: '10.0.0.1', building: 'LTT', level: 0, room: '' },
    { id: 'sw2', name: 'SW-2', type: 'switch', ip: '10.0.0.2', building: 'SB', level: 0, room: '' },
  ],
  links: [],
}
const q = (over: Partial<Parameters<typeof L.queryLogs>[0]> = {}) => L.queryLogs({ from: NOW - 3_600_000, to: NOW, levels: [], building: '', text: '', syslog: true, ...over }, topo)

beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-logs-'))
  L = await import('../server/logs.ts')
  ;({ db } = await import('../server/db.ts'))
})
beforeEach(() => db.exec('DELETE FROM logs; DELETE FROM status_events; DELETE FROM alarms'))

describe('parseSyslog', () => {
  it('RFC 3164: severity, host, program, pesan', () => {
    expect(L.parseSyslog('<187>Dec 12 10:00:00 sw-gedung-a %LINK-3-UPDOWN: Gi0/1 down')).toEqual({ level: 'error', host: 'sw-gedung-a', program: '%LINK-3-UPDOWN', message: 'Gi0/1 down' })
    expect(L.parseSyslog('<188>Dec  1 10:00:00 sw1 sshd[42]: gagal masuk')).toMatchObject({ level: 'warning', program: 'sshd', message: 'gagal masuk' })
  })
  it('RFC 5424 dan teks tanpa PRI', () => {
    expect(L.parseSyslog('<190>1 2026-12-12T10:00:00Z rtr ospf 12 ID1 - tetangga naik')).toEqual({ level: 'info', host: 'rtr', program: 'ospf', message: 'tetangga naik' })
    expect(L.parseSyslog('halo saja')).toEqual({ level: 'info', host: '', program: '', message: 'halo saja' })
  })
})

describe('queryLogs', () => {
  it('menggabung syslog dan status perangkat, terbaru dulu, dengan alarm terkait', () => {
    db.prepare("INSERT INTO alarms (id, device, name, kind, opened, state) VALUES (7, 'sw1', 'SW-1', 'down', ?, 'open')").run(NOW - 60_000)
    L.addLog({ device: 'sw1', ip: '10.0.0.1', level: 'error', host: 'SW-1', program: 'LINK', message: 'Gi0/1 down' }, NOW - 120_000)
    db.prepare("INSERT INTO status_events (t, id, name, status) VALUES (?, 'sw1', 'SW-1', 'down')").run(NOW - 60_000)
    const r = q()
    expect(r.rows.map((x) => [x.program, x.level, x.alarm])).toEqual([['nettwin', 'error', 7], ['LINK', 'error', 7]])
    expect(r.total).toBe(2)
    expect(r.buckets.reduce((a, b) => a + b.error + b.warning + b.info, 0)).toBe(2)
  })
  it('filter tingkat, gedung, teks, dan rentang; syslog disembunyikan bila tidak berhak', () => {
    L.addLog({ device: 'sw1', ip: '', level: 'warning', host: 'SW-1', program: 'x', message: 'suhu tinggi' }, NOW - 1000)
    L.addLog({ device: 'sw2', ip: '', level: 'info', host: 'SW-2', program: 'x', message: '100% penuh' }, NOW - 1000)
    L.addLog({ device: 'sw1', ip: '', level: 'info', host: 'SW-1', program: 'x', message: 'lama' }, NOW - 7_200_000)
    expect(q({ levels: ['warning'] }).rows).toHaveLength(1)
    expect(q({ building: 'SB' }).rows.map((x) => x.message)).toEqual(['100% penuh'])
    expect(q({ text: '0% p' }).rows).toHaveLength(1)
    expect(q({ text: '_' }).rows).toHaveLength(0) // karakter LIKE diperlakukan sebagai teks biasa
    expect(q().total).toBe(2)
    expect(q({ syslog: false }).total).toBe(0)
  })
})

describe('penerima syslog', () => {
  it('mati tanpa NETMAP_SYSLOG_PORT, menolak port istimewa', () => {
    expect(L.startSyslog(undefined, () => topo.devices, () => {})).toBeNull()
    expect(L.startSyslog('', () => topo.devices, () => {})).toBeNull()
    expect(L.startSyslog('514', () => topo.devices, () => {})).toBeNull()
    expect(L.startSyslog('abc', () => topo.devices, () => {})).toBeNull()
  })
  it('hanya menyimpan pesan dari IP perangkat terdaftar', async () => {
    const server = L.startSyslog('47514', () => [{ ...topo.devices[0], ip: '127.0.0.1' }], () => {})!
    await new Promise((r) => server.once('listening', r))
    const c = createSocket('udp4')
    const send = (m: string) => new Promise((r) => c.send(m, 47514, '127.0.0.1', r))
    await send('<187>Dec 12 10:00:00 sw1 LINK: mati')
    await new Promise((r) => setTimeout(r, 100))
    expect(db.prepare('SELECT device, level, message FROM logs').all()).toEqual([{ device: 'sw1', level: 'error', message: 'mati' }])
    server.close()
    const other = L.startSyslog('47515', () => topo.devices, () => {})!
    await new Promise((r) => other.once('listening', r))
    await new Promise((r) => c.send('<187>x: asing', 47515, '127.0.0.1', r))
    await new Promise((r) => setTimeout(r, 100))
    expect(db.prepare('SELECT COUNT(*) AS n FROM logs').get()).toEqual({ n: 1 })
    other.close(); c.close()
  })
})

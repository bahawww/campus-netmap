import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

// db.ts ikut terimpor: arahkan ke direktori sementara dulu
let A: typeof import('../server/alarms.ts')
let db: typeof import('../server/db.ts').db
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-alarms-'))
  A = await import('../server/alarms.ts')
  ;({ db } = await import('../server/db.ts'))
})
const of = (device: string) => A.listAlarms(['open', 'ack', 'resolved'], 500).filter((a) => a.device === device)

describe('alarm dari status perangkat', () => {
  it('down membuka, up menutup otomatis', () => {
    A.onStatus('sw1', 'Switch 1', 'down', 1000)
    expect(of('sw1')).toMatchObject([{ state: 'open', kind: 'down', name: 'Switch 1', opened: 1000 }])
    A.onStatus('sw1', 'Switch 1', 'up', 2000)
    expect(of('sw1')).toMatchObject([{ state: 'resolved', resolved_at: 2000 }])
  })
  it('tidak ada duplikat alarm aktif, termasuk yang sudah di-ack', () => {
    A.onStatus('sw2', 'Switch 2', 'down', 1000)
    A.onStatus('sw2', 'Switch 2', 'down', 1500)
    expect(of('sw2')).toHaveLength(1)
    db.prepare("UPDATE alarms SET state = 'ack' WHERE device = 'sw2'").run()
    A.onStatus('sw2', 'Switch 2', 'down', 1600)
    expect(of('sw2')).toHaveLength(1)
    A.onStatus('sw2', 'Switch 2', 'up', 1700)
    A.onStatus('sw2', 'Switch 2', 'down', 1800) // turun lagi setelah pulih = alarm baru
    expect(of('sw2').map((a) => a.state)).toEqual(['open', 'resolved'])
  })
  it('unknown tidak membuka dan tidak menutup alarm', () => {
    A.onStatus('sw3', 'Switch 3', 'unknown')
    expect(of('sw3')).toHaveLength(0)
    A.onStatus('sw3', 'Switch 3', 'down', 1000)
    A.onStatus('sw3', 'Switch 3', 'unknown')
    expect(of('sw3')).toMatchObject([{ state: 'open' }])
  })
})

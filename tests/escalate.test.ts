import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

// db.ts ikut terimpor: arahkan ke direktori sementara dulu
let A: typeof import('../server/alarms.ts')
let M: typeof import('../server/maintenance.ts')
let db: typeof import('../server/db.ts').db
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-esc-'))
  A = await import('../server/alarms.ts')
  M = await import('../server/maintenance.ts')
  ;({ db } = await import('../server/db.ts'))
})
const MIN = 60_000
const ids = (now: number, only?: string) => A.escalate(15, now).map((a) => a.device).filter((d) => !only || d === only)
const get = (device: string) => db.prepare("SELECT * FROM alarms WHERE device = ? ORDER BY id DESC").get(device) as unknown as import('../server/alarms.ts').Alarm

describe('eskalasi alarm', () => {
  it('tepat sekali per jeda, berhenti setelah 3 kali', () => {
    const t0 = 1_000 * MIN
    A.onStatus('e1', 'Edge 1', 'down', t0)
    expect(ids(t0 + 14 * MIN)).toEqual([])
    expect(ids(t0 + 15 * MIN)).toEqual(['e1'])
    expect(ids(t0 + 15 * MIN + 15_000)).toEqual([]) // tick berikutnya: belum lewat jeda
    expect(ids(t0 + 29 * MIN)).toEqual([])
    expect(ids(t0 + 30 * MIN)).toEqual(['e1'])
    expect(ids(t0 + 45 * MIN)).toEqual(['e1'])
    expect(ids(t0 + 60 * MIN)).toEqual([])
    expect(get('e1')).toMatchObject({ escalations: 3, last_escalated: t0 + 45 * MIN })
  })

  it('berhenti saat ack atau resolved', () => {
    const t0 = 2_000 * MIN
    A.onStatus('e2', 'Edge 2', 'down', t0)
    A.onStatus('e3', 'Edge 3', 'down', t0)
    expect(ids(t0 + 15 * MIN).sort()).toEqual(['e2', 'e3'])
    db.prepare("UPDATE alarms SET state = 'ack' WHERE device = 'e2'").run()
    A.onStatus('e3', 'Edge 3', 'up', t0 + 20 * MIN)
    expect(ids(t0 + 30 * MIN)).toEqual([])
  })

  it('tidak untuk alarm suppressed atau alarm anak; 0 = mati', () => {
    const t0 = 3_000 * MIN
    A.onStatus('e4', 'Edge 4', 'down', t0, true)
    A.onStatus('e5', 'Edge 5', 'down', t0)
    A.onStatus('e6', 'Edge 6', 'down', t0)
    db.prepare("UPDATE alarms SET parent = (SELECT id FROM alarms WHERE device = 'e6') WHERE device = 'e5' AND state = 'open'").run()
    expect(A.escalate(0, t0 + 60 * MIN)).toEqual([])
    expect(ids(t0 + 60 * MIN)).toEqual(['e6'])
  })

  it('lepas dari maintenance: jeda dihitung dari saat dilepas', () => {
    const t0 = 4_000 * MIN
    db.prepare('INSERT INTO maintenance (title, start, "end", scope, target, created) VALUES (?, ?, ?, ?, ?, 0)').run('uji', t0, t0 + 60 * MIN, 'device', 'e7')
    M.statusChange('e7', 'B1', 'Edge 7', 'down', t0 + MIN)
    expect(ids(t0 + 30 * MIN, 'e7')).toEqual([])
    expect(M.releaseSuppressed(() => 'B1', t0 + 60 * MIN).map((a) => a.device)).toContain('e7')
    expect(ids(t0 + 70 * MIN, 'e7')).toEqual([])
    expect(ids(t0 + 75 * MIN, 'e7')).toEqual(['e7'])
  })
})

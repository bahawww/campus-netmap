import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, expect, it } from 'vitest'

// db.ts ikut terimpor: arahkan ke direktori sementara dulu
let A: typeof import('../server/audit.ts')
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-audit-'))
  A = await import('../server/audit.ts')
})
const D = 86_400_000

it('retensi 180 hari: yang lebih tua dipangkas, sisanya tetap', () => {
  const now = 1000 * D
  A.audit('lama', 'login', null, null, now - 181 * D)
  A.audit('baru', 'login', null, null, now - 179 * D)
  A.audit(null, 'backup', 'netmap-x.db', null, now)
  expect(A.pruneAudit(now)).toBe(1)
  expect(A.listAudit(10).map((e) => e.user)).toEqual(['sistem', 'baru'])
})

it('pelaku dari req.user, objek pengguna, atau string; teks panjang dipotong', () => {
  A.audit({ user: { username: 'ed' } } as never, 'alarm.ack', 'x'.repeat(300))
  A.audit({ username: 'vi' }, 'logout')
  const [b, a] = A.listAudit(2)
  expect(a).toMatchObject({ user: 'ed', action: 'alarm.ack' })
  expect(a.target).toHaveLength(200)
  expect(b).toMatchObject({ user: 'vi', target: null, detail: null })
})

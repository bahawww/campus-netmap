import { mkdtempSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { beforeAll, describe, expect, it } from 'vitest'

// db.ts ikut terimpor: arahkan ke direktori sementara dulu. Rute dipasang lewat plugin asli, tanpa server HTTP.
let db: typeof import('../server/db.ts').db
let handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-idem-'))
  ;({ db } = await import('../server/db.ts'))
  const { versions } = await import('../server/versions.ts')
  const routes = new Map<string, typeof handler>()
  versions().install({ middlewares: { use: (r: string, fn: typeof handler) => void routes.set(r, fn) }, config: { logger: { info() {} } } } as never)
  handler = routes.get('/api/versions')!
})

const post = async (label: string, key?: string, uid = 1) => {
  const req = Readable.from([JSON.stringify({ label })]) as unknown as IncomingMessage
  Object.assign(req, { method: 'POST', url: '/', headers: key === undefined ? {} : { 'idempotency-key': key }, user: { id: uid, username: `admin${uid}`, name: `admin${uid}`, role: 'admin' } })
  const res = { code: 0, out: '', writeHead(c: number) { this.code = c; return this }, end(s?: string) { this.out = s ?? '' } }
  await handler(req, res as never)
  return res
}
const count = (label: string) => (db.prepare('SELECT COUNT(*) AS n FROM versions WHERE label = ?').get(label) as { n: number }).n

describe('Idempotency-Key di POST /api/versions', () => {
  it('kunci sama dua kali: satu baris, respons kedua sama dengan yang pertama', async () => {
    const a = await post('uji-idem', 'k-1')
    const b = await post('uji-idem', 'k-1')
    expect(a.code).toBe(200)
    expect(b.code).toBe(200)
    expect(b.out).toBe(a.out)
    expect(count('uji-idem')).toBe(1)
  })

  it('kunci beda atau tanpa kunci tetap menulis tiap POST', async () => {
    await post('uji-beda', 'k-2')
    await post('uji-beda', 'k-3')
    await post('uji-beda')
    expect(count('uji-beda')).toBe(3)
  })

  it('kunci kadaluarsa (lewat 10 menit) ditulis ulang', async () => {
    await post('uji-ttl', 'k-ttl')
    db.exec("UPDATE idem SET t = 0 WHERE k LIKE '%k-ttl'")
    await post('uji-ttl', 'k-ttl')
    expect(count('uji-ttl')).toBe(2)
  })

  it('kunci terlalu panjang ditolak 400 tanpa menulis', async () => {
    const r = await post('uji-panjang', 'x'.repeat(200))
    expect(r.code).toBe(400)
    expect(count('uji-panjang')).toBe(0)
  })

  it('kunci sama dari pengguna lain tidak memutar ulang respons pengguna pertama', async () => {
    const a = await post('uji-lintas', 'k-lintas', 1)
    const b = await post('uji-lintas', 'k-lintas', 2)
    expect(a.code).toBe(200)
    expect(b.code).toBe(200)
    expect(b.out).not.toBe(a.out)
    expect(count('uji-lintas')).toBe(2)
  })
})

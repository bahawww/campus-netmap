import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// Audit S6: restore versi memakai batas dekompresi dan validator server sebelum menulis ke dokumen live
const dirV = mkdtempSync(join(tmpdir(), 'netmap-restore-'))
let mod: typeof import('../server/versions.ts')
let readSeed: typeof import('../server/doc.ts').readSeed
let db: typeof import('../server/db.ts').db
beforeAll(async () => {
  process.env.NETMAP_DATA = dirV
  mod = await import('../server/versions.ts')
  ;({ readSeed } = await import('../server/doc.ts'))
  ;({ db } = await import('../server/db.ts'))
})
afterAll(() => { db.close(); rmSync(dirV, { recursive: true, force: true }) })

const seed = () => JSON.parse(JSON.stringify(readSeed('public/data'))) as Record<string, Record<string, unknown>[]>

describe('checkSnapshot (S6)', () => {
  it('data seed kampus lolos tanpa masalah', () => {
    expect(mod.checkSnapshot(seed())).toEqual([])
  })
  it('entitas rusak, id ganda, dan rujukan yatim ditolak dengan alasan per entitas', () => {
    const s = seed()
    s.buildings[0].zoom = 'besar'
    s.devices.push({ ...s.devices[0] }) // id ganda
    s.links.push({ id: 'L-yatim', a: 'tidak-ada', b: s.devices[0].properties ? (s.devices[0].properties as { id: string }).id : 'x', kind: 'utp' })
    s.rooms.push(null as never)
    const bad = mod.checkSnapshot(s)
    expect(bad.some((x) => x.startsWith('buildings '))).toBe(true)
    expect(bad.some((x) => x.includes('id ganda'))).toBe(true)
    expect(bad.some((x) => x.startsWith('links L-yatim'))).toBe(true)
    expect(bad.some((x) => x.includes('bukan objek'))).toBe(true)
  })
  it('bukan objek atau kind bukan daftar ditolak', () => {
    expect(mod.checkSnapshot(null)).toEqual(['snapshot bukan objek'])
    expect(mod.checkSnapshot({ rooms: 'x' })).toEqual(['rooms: bukan daftar'])
  })
})

describe('readVersion (S6)', () => {
  it('snapshot yang mengembang melewati batas dekompresi melempar ERR_BUFFER_TOO_LARGE, bukan menghabiskan memori', () => {
    const bomb = gzipSync(Buffer.alloc(80 * 1024 * 1024, 32)) // 80 MiB spasi, ~80 KB terkompresi
    db.prepare('INSERT INTO versions (id, t, label, auto, counts, data) VALUES (?, ?, ?, ?, ?, ?)').run('42', 42, 'bom', 0, '{}', bomb)
    expect(() => mod.readVersion('42')).toThrow(expect.objectContaining({ code: 'ERR_BUFFER_TOO_LARGE' }))
  })
})

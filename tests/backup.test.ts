import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as Y from 'yjs'

// Backup menyertakan denah, dicek integritasnya, rotasi; cli export tidak menulis ke database.
const dir = mkdtempSync(join(tmpdir(), 'netmap-bk-'))
process.env.NETMAP_DATA = dir
let backupNow: typeof import('../server/backup.ts').backupNow
let db: typeof import('../server/db.ts').db
beforeAll(async () => { ({ backupNow } = await import('../server/backup.ts')); ({ db } = await import('../server/db.ts')) })
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('backup', () => {
  it('menyalin db + plans, tanpa sisa .tmp, rotasi 14, hari sama = null', () => {
    mkdirSync(join(dir, 'plans'))
    writeFileSync(join(dir, 'plans', 'a.png'), 'x')
    expect(backupNow('20260101')).toMatch(/netmap-20260101\.db$/)
    expect(existsSync(join(dir, 'backup', 'plans-20260101', 'a.png'))).toBe(true)
    expect(backupNow('20260101')).toBeNull()
    for (let i = 2; i < 20; i++) backupNow(`202601${String(i).padStart(2, '0')}`)
    const f = readdirSync(join(dir, 'backup'))
    expect(f.filter((x) => /^netmap-/.test(x))).toHaveLength(14)
    expect(f.filter((x) => /^plans-/.test(x))).toHaveLength(14)
    expect(f.some((x) => x.endsWith('.tmp'))).toBe(false)
  })
  it('cli export hanya baca: baris ydoc_updates tidak dipadatkan', () => {
    const d = new Y.Doc()
    const ins = db.prepare('INSERT INTO ydoc_updates (data) VALUES (?)')
    d.on('update', (u: Uint8Array) => ins.run(u))
    d.getMap('buildings').set('a', 1); d.getMap('buildings').set('b', 2)
    const n = () => Number((db.prepare('SELECT COUNT(*) AS n FROM ydoc_updates').get() as { n: number }).n)
    expect(n()).toBe(2)
    const r = spawnSync(process.execPath, ['server/cli.ts', 'export'], { env: { ...process.env, NETMAP_DATA: dir }, encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(n()).toBe(2)
  })
})

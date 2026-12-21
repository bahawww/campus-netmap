import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'netmap-doc-cache-'))
process.env.NETMAP_DATA = dir

let mod: typeof import('../../server/doc.ts')
let db: typeof import('../../server/db.ts').db

beforeAll(async () => {
  mod = await import('../../server/doc.ts')
  ;({ db } = await import('../../server/db.ts'))
})

afterAll(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const baseSnap = () => ({
  buildings: [{ id: 'b1', name: 'Gedung A', center: [110.43, -7.05], outline: [[110.43, -7.05], [110.431, -7.05], [110.431, -7.049]], zoom: 18, floors: [{ level: 0, name: 'L1' }] }],
  rooms: [],
  devices: [],
  links: [],
  doors: [],
  views: [],
})

describe('server/doc snapshot cache, vlans/site, dan penanda restore', () => {
  it('maps() menyediakan vlans dan site serta cache tetap identik sampai doc berubah', () => {
    const m = mod.maps()
    expect(m.vlans).toBeDefined()
    expect(m.site).toBeDefined()

    const v0 = mod.getSnapshotVersion()
    const s1 = mod.getCachedSnapshot()
    const s2 = mod.getCachedSnapshot()
    expect(s1).toBe(s2)
    expect(Object.isFrozen(s1)).toBe(true)
    expect(mod.getSnapshotVersion()).toBe(v0)

    mod.replaceAll(
      {
        ...baseSnap(),
        vlans: [{ id: 'v10', vid: 10, name: 'Mgmt', cidr: '10.10.10.0/24' }],
        site: { name: 'Polines', shortName: 'PNM', slaTarget: 99.5 },
      },
      mod.SERVER,
    )

    const v1 = mod.getSnapshotVersion()
    expect(v1).toBeGreaterThan(v0)
    const s3 = mod.getCachedSnapshot()
    expect(s3).not.toBe(s1)
    expect(s3.vlans).toEqual([{ id: 'v10', vid: 10, name: 'Mgmt', cidr: '10.10.10.0/24' }])
    expect(s3.site).toEqual({ name: 'Polines', shortName: 'PNM', slaTarget: 99.5 })
    expect(mod.getCachedSnapshot()).toBe(s3)
    expect(mod.counts(mod.capture()).vlans).toBe(1)
  })

  it('replaceAll dengan origin RESTORE mencatat log Pulihkan versi dan menaikkan _restoreSeq', () => {
    const seqBefore = mod.getRestoreSeq()
    const logLenBefore = mod.doc.getArray('log').length

    // Snapshot lama tanpa vlans dan site harus memulihkan keduanya sebagai map kosong
    mod.replaceAll(baseSnap(), mod.RESTORE)

    expect(mod.getRestoreSeq()).toBe(seqBefore + 1)
    expect(mod.maps().site.get('_restoreSeq')).toBe(seqBefore + 1)
    expect(mod.maps().vlans.size).toBe(0)
    expect(mod.capture().site).toEqual({})

    const logArr = mod.doc.getArray<{ t: number; u: string; x: string }>('log')
    expect(logArr.length).toBe(logLenBefore + 1)
    const entry = logArr.get(logArr.length - 1)
    expect(entry.u).toBe('server')
    expect(entry.x).toBe('Pulihkan versi')
    expect(typeof entry.t).toBe('number')

    // replaceAll SERVER dengan snapshot lama tidak boleh memundurkan _restoreSeq
    mod.replaceAll(baseSnap(), mod.SERVER)
    expect(mod.getRestoreSeq()).toBe(seqBefore + 1)
    expect(mod.maps().site.get('_restoreSeq')).toBe(seqBefore + 1)

    // Restore kedua menaikkan _restoreSeq lagi
    mod.replaceAll(baseSnap(), mod.RESTORE)
    expect(mod.getRestoreSeq()).toBe(seqBefore + 2)
  })
})

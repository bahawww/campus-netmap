import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

// Auto-snapshot: edit di dalam jendela 5 menit dijadwalkan ulang, tidak dibuang.
const dir = mkdtempSync(join(tmpdir(), 'netmap-ver-'))
process.env.NETMAP_DATA = dir
let versions: typeof import('../server/versions.ts').versions
let readVersion: typeof import('../server/versions.ts').readVersion
let doc: typeof import('../server/doc.ts').doc
let db: typeof import('../server/db.ts').db

beforeAll(async () => {
  ;({ versions, readVersion } = await import('../server/versions.ts'))
  ;({ doc } = await import('../server/doc.ts'))
  ;({ db } = await import('../server/db.ts'))
})
afterEach(() => vi.useRealTimers())
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('versions auto-snapshot', () => {
  it('menjadwalkan ulang suntingan dalam jendela 5 menit lalu menyimpannya saat jendela berakhir', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))

    const onClose: (() => void)[] = []
    versions().install({
      middlewares: { use: () => undefined },
      httpServer: { on: (ev, fn) => { if (ev === 'close') onClose.push(fn as () => void) }, prependListener: () => undefined },
      config: { root: dir, publicDir: dir, build: { outDir: 'dist' }, logger: { info: () => undefined, warn: () => undefined, error: () => undefined } },
    })

    const rows = () => db.prepare('SELECT id, label, auto FROM versions ORDER BY t ASC').all() as { id: string; label: string; auto: number }[]
    const buildings = doc.getMap<Record<string, unknown>>('buildings')

    // Suntingan pertama -> tersimpan setelah debounce 20 detik
    buildings.set('g-1', { id: 'g-1', name: 'Awal' })
    vi.advanceTimersByTime(19_999)
    expect(rows()).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(rows()).toHaveLength(1)

    // Suntingan kedua 30 detik kemudian (masih dalam jendela 5 menit): tidak langsung disimpan, dijadwalkan ulang
    vi.advanceTimersByTime(30_000)
    buildings.set('g-1', { id: 'g-1', name: 'Akhir' })
    vi.advanceTimersByTime(20_000) // total 50 dtk sejak snapshot pertama; sisa jendela = 250 dtk
    expect(rows()).toHaveLength(1)

    vi.advanceTimersByTime(249_999)
    expect(rows()).toHaveLength(1)
    vi.advanceTimersByTime(1) // tepat 5 menit sejak snapshot pertama
    const all = rows()
    expect(all).toHaveLength(2)
    expect((readVersion(all[1].id)!.buildings[0] as { name: string }).name).toBe('Akhir')

    // Server tutup membatalkan timer tertunda
    vi.advanceTimersByTime(300_000)
    buildings.set('g-1', { id: 'g-1', name: 'Batal' })
    onClose.forEach((fn) => fn())
    vi.advanceTimersByTime(60_000)
    expect(rows()).toHaveLength(2)
  })
})

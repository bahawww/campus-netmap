import { createServer as realCreateServer } from 'node:http'
import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { rectRing, type Pt } from '../../src/geo'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati agar Y.Doc jalan lokal tanpa jaringan
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../../src/dataStore')
const { useEditor } = await import('../../src/editorStore')
const { useMapStore } = await import('../../src/store')
const { maps, ydoc, provider, undoManager } = await import('../../src/collab')
const { useToastStore } = await import('../../src/components/ui/Toast')
const { useMetrics, refreshMetrics } = await import('../../src/metrics/client')
provider.synced = true

const D = () => useDataStore.getState().data!
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const OUT = rectRing([0, 0], [0.004, 0.004])
const makeRoom = (id: string, col: number, row: number) => {
  const x0 = 0.0002 + col * 0.001
  const y0 = 0.0002 + row * 0.001
  return {
    type: 'Feature' as const,
    geometry: { type: 'Polygon' as const, coordinates: ring(rectRing([x0, y0], [x0 + 0.0006, y0 + 0.0006])) },
    properties: { id, building: 'b1', level: 0, kind: 'room' as const, name: `Ruang-${id}` },
  }
}

const ROOM_IDS = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5'] as const
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => {
  m.clear()
  for (const i of items) m.set(i.id, i.v)
}

function seedRooms() {
  const rooms = ROOM_IDS.map((id, i) => makeRoom(id, i % 3, Math.floor(i / 3)))
  ydoc.transact(() => {
    put(
      [{ id: 'b1', name: 'G', center: [0.002, 0.002], outline: OUT, zoom: 19, floors: [{ level: 0, name: 'L1' }] }].map((v) => ({ id: v.id, v })),
      maps.buildings as never,
    )
    put(rooms.map((v) => ({ id: v.properties.id, v })), maps.rooms as never)
    ;(maps.devices as never as Map<string, unknown>).clear()
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  useToastStore.setState({ items: [] })
  undoManager.clear()
}

seedRooms()
await useDataStore.getState().load()

const snapshotRooms = (): [string, string][] =>
  D().rooms.features
    .map((f): [string, string] => [f.properties.id, f.properties.name])
    .sort(([a], [b]) => a.localeCompare(b))

describe('regress-b: regresi berbasis properti', () => {
  it('13a280c: undo dari toast hapus k hanya memulihkan entitas k (bukan edit/hapus sebelum atau sesudahnya)', () => {
    const opArb = fc.record({
      kind: fc.constantFrom<'delete' | 'edit'>('delete', 'edit'),
      idx: fc.integer({ min: 0, max: ROOM_IDS.length - 1 }),
    })

    fc.assert(
      fc.property(fc.array(opArb, { minLength: 2, maxLength: 10 }), fc.nat(), (ops, pick) => {
        seedRooms()
        const deletes: { step: number; id: string; prevName: string; undoClick: () => void }[] = []
        let lastStep = -1

        for (let step = 0; step < ops.length; step++) {
          const { kind, idx } = ops[step]
          const id = ROOM_IDS[idx]
          const cur = D().rooms.features.find((f) => f.properties.id === id)
          if (!cur) continue

          if (kind === 'delete') {
            const prevName = cur.properties.name
            useEditor.setState({ editing: true, mode: 'rooms', selectedIds: [id] })
            useEditor.getState().deleteSelected()
            const toastItem = useToastStore.getState().items.at(-1)
            expect(toastItem?.action?.onClick).toBeTypeOf('function')
            deletes.push({ step, id, prevName, undoClick: toastItem!.action!.onClick })
            lastStep = step
          } else {
            useDataStore.getState().updateRoom(id, { name: `ubah-${step}` })
            lastStep = step
          }
        }

        fc.pre(deletes.length > 0)
        const chosen = deletes[pick % deletes.length]
        const before = snapshotRooms()

        chosen.undoClick()
        const after = snapshotRooms()

        if (chosen.step === lastStep) {
          // Hapus k ada di puncak stack: hanya entitas k yang kembali, entitas lain tidak berubah
          const expected = [...before, [chosen.id, chosen.prevName] as [string, string]].sort(([a], [b]) => a.localeCompare(b))
          expect(after).toEqual(expected)
        } else {
          // Sudah ada hapus/edit sesudah k: tombol toast k tidak boleh membatalkan perubahan sesudahnya
          expect(after).toEqual(before)
        }

        // Klik ulang tombol toast yang sama tidak boleh meng-undo operasi lain di bawahnya
        chosen.undoClick()
        expect(snapshotRooms()).toEqual(after)
      }),
      { numRuns: 80 },
    )
  })

  describe('ba29861: retry polling metrik tiap 5 detik', () => {
    afterEach(() => {
      vi.useRealTimers()
      vi.unstubAllGlobals()
      vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
    })

    it('ba29861: N kegagalan menghasilkan N+1 percobaan berjarak tepat 5 detik dengan fake timers', async () => {
      await fc.assert(
        fc.asyncProperty(fc.integer({ min: 1, max: 6 }), async (n) => {
          vi.useFakeTimers()
          vi.setSystemTime(0)
          let attempts = 0
          let forceSuccess = false
          let currentFails = true
          const attemptTimes: number[] = []

          vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL) => {
              const url = String(input)
              if (url.endsWith('/summary')) {
                currentFails = !forceSuccess && attempts < n
                attempts++
                attemptTimes.push(Date.now())
              }
              if (currentFails && !url.includes('throughput')) {
                return { ok: false, status: 503, headers: new Headers(), json: async () => ({}) }
              }
              return {
                ok: true,
                status: 200,
                headers: new Headers(),
                json: async () => (url.endsWith('/summary') ? { source: 'snmp' } : []),
              }
            }),
          )

          try {
            await refreshMetrics()
            expect(attemptTimes).toHaveLength(1)

            for (let k = 1; k <= n; k++) {
              await vi.advanceTimersByTimeAsync(4_999)
              expect(attemptTimes).toHaveLength(k)
              await vi.advanceTimersByTimeAsync(1)
              expect(attemptTimes).toHaveLength(k + 1)
            }

            // Setelah berhasil di percobaan ke-(N+1), tidak ada retry tambahan
            await vi.advanceTimersByTimeAsync(30_000)
            expect(attemptTimes).toHaveLength(n + 1)
            for (let i = 1; i < attemptTimes.length; i++) {
              expect(attemptTimes[i] - attemptTimes[i - 1]).toBe(5_000)
            }
            expect(useMetrics.getState().error).toBeUndefined()
          } finally {
            // Kosongkan timer retry di modul jika iterasi gagal di tengah jalan
            forceSuccess = true
            await vi.advanceTimersByTimeAsync(5_000)
            vi.clearAllTimers()
            vi.useRealTimers()
          }
        }),
        { numRuns: 15 },
      )
    })
  })

  it('9298569: httpServer di server/index.ts menetapkan keepAliveTimeout >= 65000 tanpa membuka soket jaringan', async () => {
    const server = realCreateServer()
    const listenSpy = vi.spyOn(server, 'listen').mockImplementation((() => server) as never)
    const timers: ReturnType<typeof setInterval>[] = []
    const origSetInterval = globalThis.setInterval
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval').mockImplementation(((...args: Parameters<typeof setInterval>) => {
      const id = origSetInterval(...args)
      timers.push(id)
      return id
    }) as typeof setInterval)

    const beforeTerm = new Set(process.listeners('SIGTERM'))
    const beforeInt = new Set(process.listeners('SIGINT'))

    vi.resetModules()
    vi.doMock('node:http', async (orig) => {
      const mod = await orig<typeof import('node:http')>()
      return { ...mod, createServer: () => server }
    })
    vi.doMock('../../server/db.ts', () => ({ db: { close: vi.fn() }, meta: { set: vi.fn() } }))
    vi.doMock('../../server/plugins.ts', () => ({ serverPlugins: () => [] }))
    vi.doMock('../../server/assets.ts', () => ({
      assets: () => ({ install() {} }),
      staticFiles: () => async () => {},
    }))

    try {
      await import('../../server/index.ts')
      expect(listenSpy).toHaveBeenCalledTimes(1)
      expect(server.keepAliveTimeout).toBeGreaterThanOrEqual(65_000)
      expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout)
    } finally {
      for (const id of timers) clearInterval(id)
      setIntervalSpy.mockRestore()
      for (const fn of process.listeners('SIGTERM')) {
        if (!beforeTerm.has(fn)) process.off('SIGTERM', fn as () => void)
      }
      for (const fn of process.listeners('SIGINT')) {
        if (!beforeInt.has(fn)) process.off('SIGINT', fn as () => void)
      }
      vi.doUnmock('node:http')
      vi.doUnmock('../../server/db.ts')
      vi.doUnmock('../../server/plugins.ts')
      vi.doUnmock('../../server/assets.ts')
      vi.resetModules()
    }
  })
})

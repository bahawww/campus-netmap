/** @jest-environment @happy-dom/jest-environment */
import { waitFor } from '../helpers/jestCompat'
import { useSync } from '../../src/collab'
import { useDataStore, type Data } from '../../src/dataStore'
import { prefetchVersion, restoreVersion, undoRestore, useDiffStore, useVersions } from '../../src/diffStore'
import { useEditor } from '../../src/editorStore'
import { api, type VersionInfo, type VersionSnapshot } from '../../src/live'
import { runOptimistic, usePending } from '../../src/pending'
import { toast } from '../../src/toast'

const EMPTY: Data = {
  buildings: [],
  rooms: { type: 'FeatureCollection', features: [] },
  devices: { type: 'FeatureCollection', features: [] },
  links: [],
  doors: { type: 'FeatureCollection', features: [] },
} as unknown as Data

const VER = (id: string, label: string): VersionInfo => ({
  id,
  t: 1,
  label,
  auto: false,
  counts: { buildings: 0, rooms: 0, devices: 0, links: 0 },
})

const SNAP = (id: string, label: string): VersionSnapshot => ({
  id,
  t: 1,
  label,
  auto: false,
  data: { buildings: [], rooms: [], devices: [], links: [], doors: [] },
})

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

beforeEach(() => {
  useSync.setState({ status: 'online' })
  useDataStore.setState({ data: EMPTY })
  useVersions.setState({ list: [VER('race-1', 'Satu'), VER('race-2', 'Dua')] })
  jest.spyOn(toast, 'error').mockImplementation(() => 't-err')
  jest.spyOn(toast, 'success').mockImplementation(() => 't-ok')
})

afterEach(async () => {
  await new Promise((r) => setTimeout(r, 0))
  jest.restoreAllMocks()
  usePending.setState({ ops: [] })
  useDiffStore.getState().exit()
  useEditor.getState().setLocked(false)
  useVersions.setState({ list: null })
})

describe('diffStore race and isolation regressions', () => {
  it('compare(v1) yang lambat dan selesai setelah exit() tidak menghidupkan lagi mode Diff', async () => {
    const d1 = deferred<VersionSnapshot>()
    jest.spyOn(api, 'versionData').mockReturnValueOnce(d1.promise)

    const p1 = useDiffStore.getState().compare(VER('race-exit-1', 'Lama'))
    expect(useDiffStore.getState().loadingId).toBe('race-exit-1')

    useDiffStore.getState().exit()
    expect(useDiffStore.getState().loadingId).toBeNull()

    d1.resolve(SNAP('race-exit-1', 'Lama'))
    expect(await p1).toBe(false)
    expect(useDiffStore.getState().active).toBeNull()
    expect(useDiffStore.getState().loadingId).toBeNull()
    expect(useDiffStore.getState().error).toBeNull()
  })

  it('compare(v1) yang lambat dan selesai setelah compare(v2) tidak menimpa state v2', async () => {
    const d1 = deferred<VersionSnapshot>()
    const d2 = deferred<VersionSnapshot>()
    jest.spyOn(api, 'versionData').mockImplementation((id) => (id === 'race-seq-1' ? d1.promise : d2.promise))

    const p1 = useDiffStore.getState().compare(VER('race-seq-1', 'Satu'))
    const p2 = useDiffStore.getState().compare(VER('race-seq-2', 'Dua'))

    d2.resolve(SNAP('race-seq-2', 'Dua'))
    expect(await p2).toBe(true)
    expect(useDiffStore.getState().active?.version.id).toBe('race-seq-2')

    d1.resolve(SNAP('race-seq-1', 'Satu'))
    expect(await p1).toBe(false)
    expect(useDiffStore.getState().active?.version.id).toBe('race-seq-2')
    expect(useDiffStore.getState().loadingId).toBeNull()
  })

  it('subscriber toast error di diffStore hanya menyiarkan op versi.simpan dan versi.pulihkan', async () => {
    runOptimistic({
      domain: 'alarms',
      kind: 'alarm.ack',
      target: 'alarm:1',
      patch: {},
      send: async () => new Response(JSON.stringify({ message: 'alarm gagal' }), { status: 500 }),
      landed: () => false,
    })
    runOptimistic({
      domain: 'users',
      kind: 'tambah',
      target: 'pengguna',
      patch: {},
      send: async () => new Response(JSON.stringify({ message: 'user gagal' }), { status: 500 }),
      landed: () => false,
    })

    await waitFor(() => expect(usePending.getState().ops).toHaveLength(2))
    await waitFor(() => expect(usePending.getState().ops.every((o) => o.status === 'failed')).toBe(true))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('undoRestore menangkap error refreshVersions tanpa unhandled rejection', async () => {
    jest.spyOn(api, 'versions').mockRejectedValueOnce(new Error('500'))
    await expect(undoRestore()).resolves.toBeUndefined()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Gagal memuat versi'))
  })

  it('restoreVersion tidak mendarat hanya karena counts sama sebelum ada update Yjs, lalu mendarat setelah useDataStore berubah', async () => {
    const v = VER('epoch-v1', 'Sama')
    jest.spyOn(api, 'versionData').mockResolvedValueOnce(SNAP('epoch-v1', 'Sama'))
    await prefetchVersion('epoch-v1')

    jest.spyOn(api, 'restore').mockResolvedValueOnce(new Response('{}', { status: 200 }))
    jest.spyOn(api, 'versions').mockResolvedValue([v])

    restoreVersion(v)
    await waitFor(() => expect(usePending.getState().ops[0]?.sent).toBe(true))
    await new Promise((r) => setTimeout(r, 20))

    // Counts saat ini sudah identik dengan SNAP, tetapi dokumen Yjs belum berubah sejak restore dimulai
    expect(usePending.getState().ops).toHaveLength(1)

    // Simulasi pembaruan dokumen Yjs masuk setelah restore dimulai
    useDataStore.setState({ data: { ...EMPTY } })
    await waitFor(() => expect(usePending.getState().ops).toEqual([]))
    expect(toast.success).toHaveBeenCalledWith('Data dikembalikan', expect.anything())
  })
})

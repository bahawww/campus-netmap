// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDataStore, type Data } from '../src/dataStore'
import { overlayVersions, prefetchVersion, RESTORE_KIND, restoreVersion, saveVersion, useDiffStore, useVersions } from '../src/diffStore'
import { useEditor } from '../src/editorStore'
import { api, type VersionInfo, type VersionSnapshot } from '../src/live'
import { usePending } from '../src/pending'
import { useSync } from '../src/collab'

const EMPTY: Data = { buildings: [], rooms: { type: 'FeatureCollection', features: [] }, devices: { type: 'FeatureCollection', features: [] }, links: [], doors: { type: 'FeatureCollection', features: [] } } as unknown as Data
const VER = (id: string, label: string): VersionInfo => ({ id, t: 1, label, auto: false, counts: { buildings: 0, rooms: 0, devices: 0, links: 0 } })
const SNAP: VersionSnapshot = { id: 'v1', t: 1, label: 'Lama', auto: false, data: {} }
const ok = () => new Response('{}', { status: 200 })
const bad = (message: string) => new Response(JSON.stringify({ message }), { status: 500 })
// fetch yang belum selesai: dilepas di afterEach, supaya antrean pending.ts (flushing) tidak macet antar tes
const hung: Array<(r: Response) => void> = []
const never = () => new Promise<Response>((r) => { hung.push(r) })

beforeEach(() => {
  useSync.setState({ status: 'online' })
  useDataStore.setState({ data: EMPTY })
  useVersions.setState({ list: [VER('v1', 'Lama')] })
  vi.spyOn(api, 'versions').mockResolvedValue([VER('v1', 'Lama')])
  vi.spyOn(api, 'versionData').mockResolvedValue(SNAP)
})
afterEach(async () => {
  hung.splice(0).forEach((r) => r(bad('dilepas')))
  await new Promise((r) => setTimeout(r, 0))
  vi.restoreAllMocks()
  vi.useRealTimers()
  usePending.setState({ ops: [] })
  useDiffStore.getState().exit()
  useEditor.getState().setLocked(false)
  useVersions.setState({ list: null })
})

describe('optimistic: simpan versi', () => {
  it('baris baru tampil sebelum server membalas', () => {
    vi.spyOn(api, 'save').mockImplementation(never)
    saveVersion('Tes')
    const rows = overlayVersions([VER('v1', 'Lama')], usePending.getState().ops)
    expect(rows.map((r) => r.label)).toEqual(['Tes', 'Lama'])
    expect(usePending.getState().ops[0].status).toBe('pending')
  })

  it('gagal: baris kembali ke server, alasan tersimpan, retry memakai Idempotency-Key yang sama', async () => {
    const save = vi.spyOn(api, 'save').mockResolvedValueOnce(bad('Hanya editor')).mockResolvedValueOnce(ok())
    saveVersion('Tes')
    const id = usePending.getState().ops[0].id
    await vi.waitFor(() => expect(usePending.getState().ops[0].status).toBe('failed'))
    expect(usePending.getState().ops[0].error).toBe('Hanya editor')
    expect(overlayVersions([VER('v1', 'Lama')], usePending.getState().ops).map((r) => r.label)).toEqual(['Lama'])
    usePending.getState().ops[0].retry()
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    expect(save.mock.calls.map((c) => c[1])).toEqual([id, id])
  })

  it('poll yang belum memuat versi baru tidak membatalkan overlay', async () => {
    vi.spyOn(api, 'save').mockResolvedValue(ok())
    saveVersion('Tes')
    await vi.waitFor(() => expect(usePending.getState().ops[0].sent).toBe(true))
    await new Promise((r) => setTimeout(r, 0)) // respons 2xx sudah diproses (acked)
    await vi.waitFor(() => expect(api.versions).toHaveBeenCalled())
    expect(usePending.getState().ops.length).toBe(1)
  })
})

describe('optimistic: kembalikan versi', () => {
  it('pratinjau tampil seketika dari cache dan editor terkunci sampai server membalas', async () => {
    await prefetchVersion('v1')
    vi.spyOn(api, 'restore').mockImplementation(never)
    restoreVersion(VER('v1', 'Lama'))
    // baris bergaris putus tergambar dulu; kunci + pratinjau menyusul dalam dua frame
    await vi.waitFor(() => expect(useEditor.getState().locked).toBe(true))
    expect(useDiffStore.getState().active?.version.id).toBe('v1')
  })

  it('gagal: pratinjau dibersihkan, editor dibuka, alasan di op', async () => {
    vi.spyOn(api, 'restore').mockResolvedValue(bad('Tidak ada'))
    restoreVersion(VER('v1', 'Lama'))
    await vi.waitFor(() => expect(usePending.getState().ops.find((o) => o.kind === RESTORE_KIND)?.status).toBe('failed'))
    expect(useDiffStore.getState().active).toBeNull()
    expect(useEditor.getState().locked).toBe(false)
  })

  it('berhasil: versi "Sebelum dikembalikan" muncul di daftar, lalu kunci dan pratinjau dilepas', async () => {
    vi.spyOn(api, 'restore').mockResolvedValue(ok())
    vi.spyOn(api, 'versions').mockResolvedValue([VER('v2', 'Sebelum dikembalikan'), VER('v1', 'Lama')])
    restoreVersion(VER('v1', 'Lama'))
    await vi.waitFor(() => expect(usePending.getState().ops.length).toBe(0))
    expect(useDiffStore.getState().active).toBeNull()
    expect(useEditor.getState().locked).toBe(false)
  })
})

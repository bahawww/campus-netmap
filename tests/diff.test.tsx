// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HistoryPanel from '../src/components/HistoryPanel'
import DiffBar from '../src/components/DiffBar'
import { LOCAL, maps, undoManager, useMe, useUndo, ydoc } from '../src/collab'
import { useDataStore, type Data } from '../src/dataStore'
import { canonicalJson, diffData, snapshotToData } from '../src/diff'
import { useDiffStore } from '../src/diffStore'
import { useSync } from '../src/collab'
import { useToastStore } from '../src/toast'
import { api, type VersionInfo, type VersionSnapshot } from '../src/live'

const BASE_DATA: Data = {
  buildings: [{
    id: 'b1', name: 'Gedung A', center: [110.434, -7.052],
    outline: [[110.433, -7.051], [110.435, -7.051], [110.435, -7.053], [110.433, -7.053]],
    zoom: 18, floors: [{ level: 0, name: 'Lantai 1' }],
  }],
  rooms: {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [[[110.4335, -7.0515], [110.4345, -7.0515], [110.4345, -7.0525], [110.4335, -7.0525], [110.4335, -7.0515]]] },
      properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'Lab 1' },
    }],
  },
  devices: {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: { type: 'Point', coordinates: [110.434, -7.052] }, properties: { id: 'd1', building: 'b1', name: 'SW-1', type: 'switch', level: 0, ip: '10.0.1.10', status: 'up', room: 'Lab 1' } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: [110.4342, -7.052] }, properties: { id: 'd2', building: 'b1', name: 'AP-Lama', type: 'ap', level: 0, ip: '10.0.1.11', status: 'up', room: 'Lab 1' } },
    ],
  },
  links: [{ id: 'l1', a: 'd1', b: 'd2', kind: 'utp' }],
  doors: { type: 'FeatureCollection', features: [] },
}

const CUR_DATA: Data = {
  ...BASE_DATA,
  devices: {
    type: 'FeatureCollection',
    features: [
      // d1 diubah namanya, d2 dihapus, d3 ditambah
      { type: 'Feature', geometry: { type: 'Point', coordinates: [110.434, -7.052] }, properties: { id: 'd1', building: 'b1', name: 'SW-1-Baru', type: 'switch', level: 0, ip: '10.0.1.10', status: 'up', room: 'Lab 1' } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: [110.4344, -7.052] }, properties: { id: 'd3', building: 'b1', name: 'AP-Baru', type: 'ap', level: 0, ip: '10.0.1.12', status: 'up', room: 'Lab 1' } },
    ],
  },
  links: [],
}

const VERS: VersionInfo[] = [{
  id: '1700000000000',
  t: 1700000000000,
  label: 'Sebelum audit',
  auto: false,
  counts: { buildings: 1, rooms: 1, devices: 2, links: 1, doors: 0 },
}]

const SNAP: VersionSnapshot = {
  id: '1700000000000',
  t: 1700000000000,
  label: 'Sebelum audit',
  auto: false,
  data: {
    buildings: BASE_DATA.buildings,
    rooms: BASE_DATA.rooms.features,
    devices: BASE_DATA.devices.features,
    links: BASE_DATA.links,
    doors: BASE_DATA.doors.features,
  },
}

describe('diff unit & UI (HistoryPanel + DiffBar)', () => {
  let unpinOnline = () => {}
  beforeEach(() => {
    useSync.setState({ status: 'online' }) // antrean aksi versi hanya terkirim saat online
    // websocket tes (127.0.0.1:1) bisa gagal kapan saja di bawah beban dan menandai offline; kunci online supaya antrean tetap terkirim
    unpinOnline = useSync.subscribe((s) => { if (s.status !== 'online') useSync.setState({ status: 'online' }) })
    useDiffStore.getState().exit()
    useDataStore.setState({ data: CUR_DATA })
  })

  afterEach(() => {
    unpinOnline()
    cleanup()
    vi.restoreAllMocks()
    useDiffStore.getState().exit()
    useMe.setState({ role: null })
    undoManager.clear()
    ydoc.transact(() => { maps.devices.delete('d-test') }, 'test-cleanup')
  })

  it('canonicalJson mengabaikan urutan kunci dan field undefined; snapshotToData aman terhadap field kosong', () => {
    expect(canonicalJson({ b: 2, a: 1, c: undefined })).toBe(canonicalJson({ a: 1, b: 2 }))
    const empty = snapshotToData({})
    expect(empty.buildings).toEqual([])
    expect(empty.rooms.features).toEqual([])
    expect(empty.devices.features).toEqual([])
    expect(empty.links).toEqual([])
    expect(empty.doors.features).toEqual([])
    const d = diffData(BASE_DATA, CUR_DATA)
    expect(d.devices).toEqual({ added: ['d3'], removed: ['d2'], modified: ['d1'] })
    expect(d.links).toEqual({ added: [], removed: ['l1'], modified: [] })
    expect(d.counts).toEqual({ added: 1, removed: 2, modified: 1, total: 4 })
  })

  it('HistoryPanel: klik Bandingkan dengan sekarang menampilkan ringkasan jumlah, tidak mengubah dataStore, dan Keluar kembali normal', async () => {
    vi.spyOn(api, 'versions').mockResolvedValue(VERS)
    vi.spyOn(api, 'versionData').mockResolvedValue(SNAP)

    render(<HistoryPanel />)
    const details = screen.getByText('Riwayat & versi').closest('details')!
    details.open = true
    fireEvent(details, new Event('toggle'))

    const btn = await screen.findByRole('button', { name: 'Bandingkan dengan sekarang' })
    const beforeRef = useDataStore.getState().data
    fireEvent.click(btn)

    await waitFor(() => {
      expect(screen.getByText('Bandingkan: Sebelum audit')).toBeTruthy()
    })
    expect(screen.getByText('+1 ditambah')).toBeTruthy()
    expect(screen.getByText('~1 diubah')).toBeTruthy()
    expect(screen.getByText('-2 dihapus')).toBeTruthy()
    // Tidak mengubah dokumen / store live
    expect(useDataStore.getState().data).toBe(beforeRef)

    fireEvent.click(screen.getAllByRole('button', { name: 'Keluar banding' })[0])
    await waitFor(() => {
      expect(useDiffStore.getState().active).toBeNull()
    })
    expect(screen.queryByText('Bandingkan: Sebelum audit')).toBeNull()
  })

  it('DiffBar menampilkan ringkasan saat aktif dan tombol Keluar menonaktifkan mode banding', () => {
    useDiffStore.setState({ active: { version: VERS[0], oldData: BASE_DATA }, loadingId: null, error: null })
    render(<DiffBar data={CUR_DATA} />)
    expect(screen.getByText('Bandingkan: Sebelum audit')).toBeTruthy()
    expect(screen.getByText('+1 ditambah')).toBeTruthy()
    expect(screen.getByText('~1 diubah')).toBeTruthy()
    expect(screen.getByText('-2 dihapus')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Keluar mode banding' }))
    expect(useDiffStore.getState().active).toBeNull()
  })

  it('HistoryPanel: pemulihan versi yang berhasil mengosongkan tumpukan undo/redo klien', async () => {
    useMe.setState({ role: 'admin' })
    ydoc.transact(() => { maps.devices.set('d-test', { id: 'd-test', v: 1 }) }, LOCAL)
    undoManager.stopCapturing()
    ydoc.transact(() => { maps.devices.set('d-test', { id: 'd-test', v: 2 }) }, LOCAL)
    undoManager.undo()
    expect(undoManager.undoStack.length).toBeGreaterThan(0)
    expect(undoManager.redoStack.length).toBeGreaterThan(0)
    expect(useUndo.getState().canUndo).toBe(true)
    expect(useUndo.getState().canRedo).toBe(true)

    // server membalas dengan versi "Sebelum dikembalikan" baru: tanda op sudah terkonfirmasi
    const UNDO: VersionInfo = { ...VERS[0], id: '1700000009999', label: 'Sebelum dikembalikan', t: 1700000009999 }
    // versi UNDO baru muncul hanya setelah restore terkirim; urutan fetch daftar versi tidak boleh menentukan hasil tes
    let restored = false
    vi.spyOn(api, 'versions').mockImplementation(async () => (restored ? [UNDO, ...VERS] : VERS))
    vi.spyOn(api, 'restore').mockImplementation(async () => { restored = true; return new Response(JSON.stringify({ ok: true }), { status: 200 }) })

    render(<HistoryPanel />)
    const details = screen.getByText('Riwayat & versi').closest('details')!
    details.open = true
    fireEvent(details, new Event('toggle'))

    const trigger = await screen.findByRole('button', { name: 'Kembalikan' })
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', { name: 'Kembalikan' }))

    await waitFor(() => {
      expect(useToastStore.getState().items.some((t) => t.message === 'Data dikembalikan')).toBe(true)
    }, { timeout: 3000 }) // restore lewat beberapa tahap async; tes paralel bisa lambat
    expect(undoManager.undoStack.length).toBe(0)
    expect(undoManager.redoStack.length).toBe(0)
    expect(useUndo.getState().canUndo).toBe(false)
    expect(useUndo.getState().canRedo).toBe(false)
  })

  it('HistoryPanel: pemulihan versi yang gagal tidak mengosongkan tumpukan undo klien', async () => {
    useMe.setState({ role: 'admin' })
    ydoc.transact(() => { maps.devices.set('d-test', { id: 'd-test', v: 1 }) }, LOCAL)
    expect(undoManager.undoStack.length).toBe(1)

    vi.spyOn(api, 'versions').mockResolvedValue(VERS)
    vi.spyOn(api, 'restore').mockResolvedValue(new Response(JSON.stringify({ error: 'gagal' }), { status: 500 }))

    render(<HistoryPanel />)
    const details = screen.getByText('Riwayat & versi').closest('details')!
    details.open = true
    fireEvent(details, new Event('toggle'))

    const trigger = await screen.findByRole('button', { name: 'Kembalikan' })
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', { name: 'Kembalikan' }))

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Gagal mengembalikan')
    }, { timeout: 3000 })
    expect(undoManager.undoStack.length).toBe(1)
  })
})

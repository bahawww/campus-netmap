/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { press } from './ui/press'
import { mPerDeg, rectRing, type Pt } from '../src/geo'
import { matchKeys, RESERVED } from '../src/editorKeys'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati (store tetap jalan lokal di Y.Doc)
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { useDataStore } = require('../src/dataStore')
const { useMapStore } = require('../src/store')
const { useEditor } = require('../src/editorStore')
const { maps, provider, undoManager, ydoc, SEED } = require('../src/collab')
const { useEditorCtx } = require('../src/components/editor/ctx')
const { default: SelectionInspector } = require('../src/components/editor/Properti')
const { inspActions, useRenameFocus } = require('../src/inspActions')
const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
const dev = (id: string, type: string, extra: object = {}) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: P(4, 4) }, properties: { id, building: 'b1', level: 0, type, name: id.toUpperCase(), ip: `10.0.1.${id.length + 20}${id.slice(-1)}`, status: 'up', room: 'R1', ...extra } })

function seed() {
  ydoc.transact(() => {
    for (const k of Object.keys(maps) as (keyof typeof maps)[]) for (const key of [...maps[k].keys()]) maps[k].delete(key)
    maps.buildings.set('b1', { id: 'b1', name: 'G', center: P(15, 15), outline: rectRing(P(0, 0), P(30, 30)), zoom: 19, floors: [{ level: 0, name: 'L1' }] })
    maps.rooms.set('r1', { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...rectRing(P(2, 2), P(8, 8)), P(2, 2)]] }, properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R1' } })
    for (const d of [dev('d1', 'ap', { model: 'U6', channel: 6 }), dev('d2', 'ap', { model: 'cAP', channel: 11 }), dev('d3', 'switch')]) maps.devices.set(d.properties.id, d)
    maps.links.set('l1', { id: 'l1', a: 'd1', b: 'd3', kind: 'utp' })
  }, SEED)
  undoManager.clear()
}
provider.synced = true
provider.disconnect()
seed()
beforeAll(async () => {
  await useDataStore.getState().load()
})

const D = () => useDataStore.getState().data!
const props = (id: string) => D().devices.features.find((f) => f.properties.id === id)!.properties
const undos = () => undoManager.undoStack.length

function Inspector() {
  const ctx = useEditorCtx()
  return ctx ? <SelectionInspector ctx={ctx} /> : null
}
// pilih sesudah mount: efek pindah-lantai di ctx memangkas pilihan (termasuk kabel) saat mount
const show = (ids: string[]) => {
  const r = render(<Inspector />)
  act(() => useEditor.getState().select(ids))
  return r
}
const openBulk = () => fireEvent.click(screen.getByText(/^Ubah \d+ perangkat$/))
const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement
const idNum = (s: string) => Number(s.replace(',', '.')) // NumScrub menampilkan koma Indonesia
const jenis = () => screen.getByRole('combobox', { name: /Jenis/ })

beforeEach(() => {
  seed()
  undoManager.clear()
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  useRenameFocus.getState().clear()
})
afterEach(() => cleanup())

describe('F03 ubah massal perangkat', () => {
  it('nilai berbeda tampil sebagai "— campuran —"; nilai sama tampil apa adanya', () => {
    show(['d1', 'd2', 'd3'])
    openBulk()
    expect(field('Model').value).toBe('')
    expect(field('Model').placeholder).toBe('— campuran —')
    expect(jenis().textContent).toContain('— campuran —')
    cleanup()
    show(['d1', 'd2'])
    openBulk()
    expect(jenis().textContent).toContain('AP')
  })

  it('satu simpan = satu langkah undo untuk semua perangkat', () => {
    show(['d1', 'd2', 'd3'])
    openBulk()
    const before = undos()
    fireEvent.change(field('Model'), { target: { value: 'Ubiquiti U7' } })
    fireEvent.blur(field('Model'))
    expect(['d1', 'd2', 'd3'].map((id) => props(id).model)).toEqual(['Ubiquiti U7', 'Ubiquiti U7', 'Ubiquiti U7'])
    expect(undos()).toBe(before + 1)
    act(() => { undoManager.undo() })
    expect(['d1', 'd2', 'd3'].map((id) => props(id).model)).toEqual(['U6', 'cAP', undefined])
  })

  it('jenis lewat Selector dan status lewat segmen: masing-masing satu undo', async () => {
    show(['d1', 'd2', 'd3'])
    openBulk()
    const before = undos()
    press(jenis())
    press(await screen.findByRole('option', { name: 'Server' }))
    expect(['d1', 'd2', 'd3'].every((id) => props(id).type === 'server')).toBe(true)
    expect(undos()).toBe(before + 1)
    undoManager.stopCapturing() // dua klik nyata berjarak > captureTimeout
    fireEvent.click(screen.getByRole('radio', { name: /Mati/ }))
    expect(['d1', 'd2', 'd3'].every((id) => props(id).sim && props(id).status === 'down')).toBe(true)
    expect(undos()).toBe(before + 2)
  })

  it('kanal di luar 1..233 ditolak dengan pesan, data tidak berubah', () => {
    show(['d1', 'd2', 'd3'])
    openBulk()
    const before = undos()
    fireEvent.change(field('Kanal'), { target: { value: '300' } })
    fireEvent.blur(field('Kanal'))
    expect(screen.getByRole('alert').textContent).toMatch(/1.*233/)
    expect([props('d1').channel, props('d2').channel]).toEqual([6, 11])
    expect(undos()).toBe(before)
    // nilai sah hanya ke AP (switch tidak ikut)
    fireEvent.change(field('Kanal'), { target: { value: '36' } })
    fireEvent.blur(field('Kanal'))
    expect([props('d1').channel, props('d2').channel, props('d3').channel]).toEqual([36, 36, undefined])
    expect(undos()).toBe(before + 1)
  })

  it('daya PoE di luar 0..100 ditolak', () => {
    show(['d1', 'd2'])
    openBulk()
    fireEvent.change(field('Daya PoE (W)'), { target: { value: '150' } })
    fireEvent.blur(field('Daya PoE (W)'))
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(props('d1').poeDrawW).toBeUndefined()
  })
})

describe('F26 ringkasan pilihan dan F2', () => {
  it('tombol kategori mempersempit pilihan', () => {
    show(['r1', 'd1', 'd2', 'l1'])
    fireEvent.click(screen.getByRole('button', { name: '2 perangkat' }))
    expect(useEditor.getState().selectedIds).toEqual(['d1', 'd2'])
    cleanup()
    show(['r1', 'd1', 'l1'])
    fireEvent.click(screen.getByRole('button', { name: '1 kabel' }))
    expect(useEditor.getState().selectedIds).toEqual(['l1'])
    cleanup()
    show(['r1', 'd1'])
    fireEvent.click(screen.getByRole('button', { name: '1 ruangan' }))
    expect(useEditor.getState().selectedIds).toEqual(['r1'])
  })

  it('F2 memfokuskan isian nama ruangan / perangkat; mati untuk banyak item', () => {
    const f2 = inspActions.find((a) => a.id === 'insp-rename')!
    expect(f2.keys).toEqual(['F2'])
    expect(f2.keys!.some((k) => RESERVED.includes(k))).toBe(false)
    expect(matchKeys(new KeyboardEvent('keydown', { key: 'F2', code: 'F2' }), f2.keys!)).toBe(true)
    show(['r1'])
    expect(f2.enabled()).toBe(true)
    act(() => f2.run())
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Nama ruangan')
    expect(useRenameFocus.getState().want).toBe(false)
    cleanup()
    show(['d1'])
    act(() => f2.run())
    expect((document.activeElement as HTMLInputElement).name).toBe('name')
    act(() => useEditor.getState().select(['d1', 'd2']))
    expect(f2.enabled()).toBe(false)
  })
})

describe('F24 panjang sisi di inspektor ruangan', () => {
  const ring = () => D().rooms.features.find((f) => f.properties.id === 'r1')!.geometry.coordinates[0]
  it('sisi keluar bentuk lantai ditolak dengan pesan; sah = satu undo', () => {
    show(['r1'])
    fireEvent.click(screen.getByText(/Panjang sisi/))
    const s1 = screen.getByLabelText('Sisi 1 (m)') as HTMLInputElement
    expect(idNum(s1.value)).toBeCloseTo(6, 2)
    const before = JSON.stringify(ring()), u = undos()
    fireEvent.change(s1, { target: { value: '40' } })
    fireEvent.blur(s1)
    expect(screen.getByRole('alert').textContent).toMatch(/bentuk lantai/)
    expect(JSON.stringify(ring())).toBe(before)
    fireEvent.change(screen.getByLabelText('Sisi 1 (m)'), { target: { value: '7.5' } })
    fireEvent.blur(screen.getByLabelText('Sisi 1 (m)'))
    expect(idNum((screen.getByLabelText('Sisi 1 (m)') as HTMLInputElement).value)).toBeCloseTo(7.5, 2)
    expect(undos()).toBe(u + 1)
  })

  it('ruangan terkunci: isian sisi hanya baca', () => {
    act(() => useDataStore.getState().updateRoom('r1', { locked: true }))
    show(['r1'])
    fireEvent.click(screen.getByText(/Panjang sisi/))
    expect((screen.getByLabelText('Sisi 1 (m)') as HTMLInputElement).disabled).toBe(true)
  })
})

describe('Properti tanpa pilihan', () => {
  it('menampilkan bagian lantai, isi lantai, gedung; formulir tambah lantai dibuka dari useAddFloor', async () => {
    const { useAddFloor } = await import('../src/addFloorActions')
    show([])
    expect(screen.getByText('Lantai')).toBeTruthy()
    expect(screen.getByText('Isi lantai')).toBeTruthy()
    expect(screen.getByText('Gedung G')).toBeTruthy()
    expect(screen.queryByLabelText('Nama lantai baru')).toBeNull()
    act(() => useAddFloor.getState().open())
    const name = screen.getByLabelText('Nama lantai baru') as HTMLInputElement
    fireEvent.change(name, { target: { value: 'L2' } })
    fireEvent.submit(name.form!)
    expect(D().buildings[0].floors.map((f) => f.name)).toContain('L2')
    expect(useAddFloor.getState().want).toBe(false)
  })
})

describe('Properti kabel & pintu', () => {
  it('kabel terpilih: kepala, jalur, hapus dari registry', () => {
    show(['l1'])
    expect(screen.getByText('Kabel')).toBeTruthy()
    for (const t of ['Lurus', 'Siku otomatis', 'Rute lewat koridor', 'Tempel ke tembok', 'Rapikan miring', 'Hapus kabel']) expect(screen.getByRole('button', { name: new RegExp(t) })).toBeTruthy()
  })
})

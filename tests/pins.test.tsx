// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Data } from '../src/dataStore'
import { usePinUi, type SpatialPin } from '../src/pins'
import { useMapStore } from '../src/store'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useMe } = await import('../src/collab')
const { useDataStore } = await import('../src/dataStore')
const { default: PinsSection } = await import('../src/components/PinsSection')

const PINS: SpatialPin[] = [
  {
    id: 'p-open-1',
    building: 'b1',
    level: 0,
    pt: [110.434, -7.052],
    title: 'AP aula mati',
    note: 'Cek port 12 di switch lantai 1',
    status: 'open',
    author: 'Budi',
    createdAt: Date.now() - 60_000,
    view: { center: [110.434, -7.052], zoom: 19.5, pitch: 60, bearing: 20, explode: 1.5 },
  },
  {
    id: 'p-done-1',
    building: 'b1',
    level: 1,
    pt: [110.4341, -7.0521],
    title: 'Kabel patch longgar',
    note: 'Sudah diganti',
    status: 'resolved',
    author: 'Siti',
    createdAt: Date.now() - 120_000,
  },
]

const DATA: Data = {
  buildings: [{ id: 'b1', name: 'Gedung A', center: [110.434, -7.052], outline: [[110.43, -7.05], [110.44, -7.05], [110.44, -7.04]], zoom: 19, floors: [{ level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }] }],
  rooms: { type: 'FeatureCollection', features: [] },
  devices: { type: 'FeatureCollection', features: [] },
  links: [],
  doors: { type: 'FeatureCollection', features: [] },
  pins: PINS,
}

beforeEach(() => {
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  usePinUi.setState({ placing: false, selectedPinId: null, draftPin: null, flyReq: null, showPins: true })
  useMe.setState({ name: 'Budi', username: 'budi', role: 'editor' })
})

afterEach(() => {
  cleanup()
})

describe('PinsSection render', () => {
  it('menampilkan daftar isu aktif, menyembunyikan yang selesai sampai toggle Semua, dan klik memicu flyToPin', () => {
    render(<PinsSection data={DATA} />)
    expect(screen.getByText('1 aktif')).toBeTruthy()
    expect(screen.getByText('AP aula mati')).toBeTruthy()
    expect(screen.queryByText('Kabel patch longgar')).toBeNull()

    // Klik pin aktif -> flyReq terisi dengan pose 3D-nya
    fireEvent.click(screen.getByText('AP aula mati'))
    const req = usePinUi.getState().flyReq
    expect(req?.pin.id).toBe('p-open-1')
    expect(req?.pin.view?.pitch).toBe(60)
    // Detail catatan dan aksi editor tampil setelah dipilih
    expect(screen.getByText('Cek port 12 di switch lantai 1')).toBeTruthy()
    expect(screen.getByText('Tandai selesai')).toBeTruthy()

    // Toggle Semua -> pin selesai ikut muncul
    fireEvent.click(screen.getByText('Semua (2)'))
    expect(screen.getByText('Kabel patch longgar')).toBeTruthy()
  })

  it('peran viewer tidak melihat tombol + Pin maupun tombol aksi ubah/hapus', () => {
    useMe.setState({ name: 'Viewer', username: 'vi', role: 'viewer' })
    usePinUi.setState({ selectedPinId: 'p-open-1' })
    render(<PinsSection data={DATA} />)
    expect(screen.queryByText('Pin')).toBeNull()
    expect(screen.queryByText('Ubah')).toBeNull()
    expect(screen.queryByText('Tandai selesai')).toBeNull()
    expect(screen.queryByText('Hapus')).toBeNull()
  })

  it('editor bisa membuka form edit pin, membatasi panjang, dan menyimpan lewat updatePin', () => {
    const spy = vi.spyOn(useDataStore.getState(), 'updatePin').mockImplementation(() => undefined)
    usePinUi.setState({ selectedPinId: 'p-open-1' })
    render(<PinsSection data={DATA} />)

    fireEvent.click(screen.getByRole('button', { name: 'Ubah' }))
    const titleInput = screen.getByLabelText('Edit judul pin isu') as HTMLInputElement
    const noteInput = screen.getByLabelText('Edit catatan pin isu') as HTMLTextAreaElement
    expect(titleInput.maxLength).toBe(120)
    expect(noteInput.maxLength).toBe(1000)

    fireEvent.change(titleInput, { target: { value: 'J'.repeat(130) } })
    fireEvent.change(noteInput, { target: { value: 'N'.repeat(1050) } })
    fireEvent.submit(titleInput.closest('form')!)

    expect(spy).toHaveBeenCalledWith('p-open-1', {
      title: 'J'.repeat(120),
      note: 'N'.repeat(1000),
    })
    spy.mockRestore()
  })
})

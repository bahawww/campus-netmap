/** @jest-environment @happy-dom/jest-environment */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { floorShape, pointInRing, type Pt } from '../../src/geo'
import { useDataStore, type Data } from '../../src/dataStore'
import { DeviceForm, interiorPoint, matchRoomName } from '../../src/screens/DeviceForm'
import { validateDraft } from '../../src/screens/devicesModel'
import type { Building, DeviceProps } from '../../src/types'

jest.mock('../../src/router', () => ({
  navigate: jest.fn(),
  onLinkClick: jest.fn(),
}))

const RECT: Pt[] = [
  [107.6, -6.9],
  [107.6005, -6.9],
  [107.6005, -6.9005],
  [107.6, -6.9005],
]

// Poligon cekung berbentuk L: titik rata-rata sudut jatuh di luar atau dekat tepi cekungan
const L_SHAPE: Pt[] = [
  [107.6, -6.9],
  [107.6005, -6.9],
  [107.6005, -6.90015],
  [107.60015, -6.90015],
  [107.60015, -6.9005],
  [107.6, -6.9005],
]

const BUILDING: Building = {
  id: 'b-ltb',
  name: 'Gedung LTB',
  center: [107.60025, -6.90025],
  outline: RECT,
  zoom: 19,
  floors: [{ level: 0, name: 'Lantai 1' }],
}

const SAMPLE_DATA: Data = {
  buildings: [BUILDING],
  rooms: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { id: 'r-101', building: 'b-ltb', level: 0, kind: 'room', name: 'Ruang Server', code: 'L.101' },
        geometry: { type: 'Polygon', coordinates: [[...L_SHAPE, L_SHAPE[0]]] },
      },
    ],
  },
  devices: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          id: 'sw-1',
          building: 'b-ltb',
          level: 0,
          type: 'switch',
          name: 'SW-LTB-1',
          ip: '10.0.1.10',
          status: 'up',
          room: 'L.101',
          ports: 24,
        },
        geometry: { type: 'Point', coordinates: [107.60008, -6.90008] },
      },
      {
        type: 'Feature',
        properties: {
          id: 'sw-2',
          building: 'b-ltb',
          level: 0,
          type: 'switch',
          name: 'SW-LTB-2',
          ip: '10.0.1.11',
          status: 'up',
          room: 'Ruang Server',
        },
        geometry: { type: 'Point', coordinates: [107.6002, -6.90008] },
      },
    ],
  },
  links: [],
  doors: { type: 'FeatureCollection', features: [] },
}

afterEach(() => {
  cleanup()
  useDataStore.setState({ data: null, error: null })
})

describe('DeviceForm room & validation helpers', () => {
  it('interiorPoint menemukan titik di dalam poligon cekung berbentuk L', () => {
    const shape = floorShape(BUILDING, 0)
    const pt = interiorPoint(L_SHAPE, shape)
    expect(pt).not.toBeNull()
    expect(pointInRing(pt!, L_SHAPE)).toBe(true)
  })

  it('matchRoomName mencocokkan nama, kode, dan id ruang tanpa peka huruf besar', () => {
    const rooms = SAMPLE_DATA.rooms.features
    expect(matchRoomName('L.101', rooms)).toBe('Ruang Server')
    expect(matchRoomName('l.101', rooms)).toBe('Ruang Server')
    expect(matchRoomName('r-101', rooms)).toBe('Ruang Server')
    expect(matchRoomName('Ruang Server', rooms)).toBe('Ruang Server')
    expect(matchRoomName('Gudang Lama', rooms)).toBe('Gudang Lama')
  })

  it('validateDraft menolak input jaringan, PoE, rak, WiFi, dan VLAN yang tidak valid', () => {
    const peers = SAMPLE_DATA.devices.features.map((f) => f.properties)
    const errs = validateDraft(
      {
        name: 'AP-Test',
        type: 'ap',
        model: '',
        ip: '10.0.1.11',
        mac: 'bukan-mac',
        building: 'b-ltb',
        level: 0,
        room: '',
        ports: '999',
        poeBudgetW: '-5',
        poeDrawW: '250',
        uPos: '60',
        uHeight: '0',
        channel: '300',
        txPower: '99',
        mgmtVlan: '5000',
      },
      peers,
      'sw-1',
      (id) => id,
    )
    expect(errs.ip).toMatch(/SW-LTB-2/)
    expect(errs.mac).toBeDefined()
    expect(errs.ports).toBeDefined()
    expect(errs.poeBudgetW).toBeDefined()
    expect(errs.poeDrawW).toBeDefined()
    expect(errs.uPos).toBeDefined()
    expect(errs.uHeight).toBeDefined()
    expect(errs.channel).toBeDefined()
    expect(errs.txPower).toBeDefined()
    expect(errs.mgmtVlan).toBeDefined()
  })

  it('DeviceForm memetakan kode ruang lama ke nama kanonis dan menyimpan field tambahan', () => {
    const updateDevice = jest.fn()
    useDataStore.setState({ data: SAMPLE_DATA, error: null, updateDevice })
    const onSaved = jest.fn()
    const dev: DeviceProps = SAMPLE_DATA.devices.features[0].properties

    render(<DeviceForm mode="edit" device={dev} phone={false} onClose={jest.fn()} onSaved={onSaved} />)

    expect(screen.getByText('Ditempatkan di Ruang Server')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Vendor'), { target: { value: 'MikroTik' } })
    fireEvent.change(screen.getByLabelText('VLAN manajemen'), { target: { value: '10' } })
    fireEvent.submit(screen.getByRole('form', { name: /Ubah SW-LTB-1/ }))

    expect(updateDevice).toHaveBeenCalledTimes(1)
    expect(updateDevice).toHaveBeenCalledWith(
      'sw-1',
      expect.objectContaining({
        room: 'Ruang Server',
        vendor: 'MikroTik',
        mgmtVlan: 10,
      }),
    )
    expect(onSaved).toHaveBeenCalledWith('sw-1')
  })
})

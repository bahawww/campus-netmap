/** @jest-environment @happy-dom/jest-environment */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { stubGlobal } from '../helpers/jestCompat'
import { rectRing } from '../../src/geo'
import type { Data } from '../../src/dataStore'

stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))

const { useDataStore } = require('../../src/dataStore')
const { useEditor } = require('../../src/editorStore')
const { useMapStore } = require('../../src/store')
const { default: SelectionBar } = require('../../src/components/editor/SelectionBar')

const makeData = (): Data => ({
  buildings: [
    {
      id: 'b1',
      name: 'Gedung A',
      center: [110.434, -7.052],
      outline: rectRing([110.43, -7.055], [110.438, -7.049]),
      zoom: 19,
      floors: [
        { level: 0, name: 'Lantai 1' },
        { level: 1, name: 'Lantai 2' },
      ],
    },
  ],
  rooms: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { id: 'r1', building: 'b1', level: 0, name: 'Lab 1', kind: 'room' },
        geometry: { type: 'Polygon', coordinates: [[...rectRing([110.431, -7.053], [110.432, -7.052]), [110.431, -7.053]]] },
      },
    ],
  },
  devices: { type: 'FeatureCollection', features: [] },
  links: [],
  doors: { type: 'FeatureCollection', features: [] },
})

afterEach(() => {
  cleanup()
  useDataStore.setState({ data: null, error: null })
  useEditor.setState({ editing: false, selectedIds: [], multiTap: false, tool: 'select', mode: 'room' })
  useMapStore.setState({ buildingId: 'b1', level: 0 })
})

describe('SelectionBar nested submenus', () => {
  it('shows "Pindahkan ke lantai" and drills down to floor options', () => {
    useDataStore.setState({ data: makeData(), error: null })
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    useEditor.setState({ editing: true, selectedIds: ['r1'], tool: 'select', mode: 'room' })

    render(<SelectionBar />)
    fireEvent.click(screen.getByRole('button', { name: 'Aksi lain' }))

    const moveBtn = screen.getByRole('button', { name: 'Pindahkan ke lantai' })
    expect(moveBtn).toBeTruthy()
    fireEvent.click(moveBtn)

    const floor2Btn = screen.getByRole('button', { name: 'Lantai 2' })
    const floor1Btn = screen.getByRole('button', { name: 'Lantai 1' })
    expect(floor2Btn).toBeTruthy()
    expect(floor1Btn.hasAttribute('disabled')).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Kembali' }))
    expect(screen.getByRole('button', { name: 'Pindahkan ke lantai' })).toBeTruthy()
  })
})

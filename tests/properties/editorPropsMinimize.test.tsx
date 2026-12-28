/** @jest-environment @happy-dom/jest-environment */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { stubGlobal } from '../helpers/jestCompat'
import { rectRing } from '../../src/geo'
import type { Data } from '../../src/dataStore'

stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))

const { useDataStore } = require('../../src/dataStore')
const { useEditor } = require('../../src/editorStore')
const { useMapStore } = require('../../src/store')
const { useAddFloor } = require('../../src/addFloorActions')
const { useApPlannerOpen } = require('../../src/apPlannerActions')
const { useAutoNumberOpen } = require('../../src/autoNumberActions')
const { useRenameFocus } = require('../../src/inspActions')
const { useEditRail } = require('../../src/shell/editRail')
const { useMobileEdit } = require('../../src/components/editor/mobileTab')
const { default: EditorPanel } = require('../../src/components/EditorPanel')

const activeRegion = (name: string) =>
  screen.queryAllByRole('region', { name }).filter((e) => e.tagName === 'SECTION' && !e.closest('[inert]'))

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
        geometry: { type: 'Polygon', coordinates: [[...rectRing([110.432, -7.054], [110.436, -7.05]), [110.432, -7.054]]] },
        properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R-101' },
      },
    ],
  },
  devices: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [110.434, -7.052] },
        properties: { id: 'd1', building: 'b1', level: 0, type: 'ap', name: 'AP-1', ip: '10.0.0.1', status: 'up', room: 'R-101' },
      },
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [110.4345, -7.052] },
        properties: { id: 'd2', building: 'b1', level: 0, type: 'switch', name: 'SW-1', ip: '10.0.0.2', status: 'up', room: 'R-101' },
      },
    ],
  },
  links: [],
  doors: { type: 'FeatureCollection', features: [] },
})

beforeEach(() => {
  useDataStore.setState({ data: makeData(), error: null })
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  useEditor.setState({ editing: true, selectedIds: [], mode: 'rooms', help: false })
  useAddFloor.getState().clear()
  useApPlannerOpen.getState().clear()
  useAutoNumberOpen.getState().clear()
  useRenameFocus.getState().clear()
  useEditRail.setState({ on: true, phone: false, right: false })
  useMobileEdit.setState({ tab: null })
})

afterEach(() => {
  cleanup()
  useAddFloor.getState().clear()
  useApPlannerOpen.getState().clear()
  useAutoNumberOpen.getState().clear()
  useRenameFocus.getState().clear()
  useDataStore.setState({ data: null, error: null })
  useEditor.setState({ editing: false, selectedIds: [], mode: 'rooms', help: false })
  useEditRail.setState({ on: false, phone: false, right: true })
  useMobileEdit.setState({ tab: null })
})

describe('EditorPanel right panel minimize', () => {
  it('minimizes Properti without clearing selection, updates useEditRail.right, and restores cleanly', () => {
    useEditor.setState({ selectedIds: ['d1'] })
    render(<EditorPanel mobile={false} />)

    expect(activeRegion('Properti')).toHaveLength(1)
    expect(useEditRail.getState().right).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan Properti' }))
    expect(activeRegion('Properti')).toHaveLength(0)
    expect(useEditor.getState().selectedIds).toEqual(['d1'])
    expect(useEditRail.getState().right).toBe(false)
    expect(screen.getByRole('button', { name: 'Tampilkan Properti' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan Properti' }))
    expect(activeRegion('Properti')).toHaveLength(1)
    expect(useEditRail.getState().right).toBe(true)
    expect(screen.queryByRole('button', { name: 'Tampilkan Properti' })).toBeNull()
  })

  it('keeps Properti minimized when changing selection, hides restore button when empty, and restores button on re-select', () => {
    useEditor.setState({ selectedIds: ['d1'] })
    render(<EditorPanel mobile={false} />)

    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan Properti' }))
    expect(activeRegion('Properti')).toHaveLength(0)

    act(() => { useEditor.setState({ selectedIds: ['d2'] }) })
    expect(activeRegion('Properti')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Tampilkan Properti' })).toBeTruthy()

    act(() => { useEditor.setState({ selectedIds: ['r1'] }) })
    expect(activeRegion('Properti')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Tampilkan Properti' })).toBeTruthy()

    act(() => { useEditor.setState({ selectedIds: [] }) })
    expect(activeRegion('Properti')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Tampilkan Properti' })).toBeNull()

    act(() => { useEditor.setState({ selectedIds: ['d1'] }) })
    expect(activeRegion('Properti')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Tampilkan Properti' })).toBeTruthy()
  })

  it('auto-expands on explicit actions (AddFloor, ApPlanner, AutoNumber, Rename, Help)', () => {
    useEditor.setState({ selectedIds: ['d1'] })
    render(<EditorPanel mobile={false} />)

    const minimize = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan Properti' }))
      expect(activeRegion('Properti')).toHaveLength(0)
    }

    minimize()
    act(() => { useAddFloor.getState().open() })
    expect(activeRegion('Properti')).toHaveLength(1)

    act(() => { useAddFloor.getState().clear(); useEditor.setState({ selectedIds: ['d1'] }) })
    minimize()
    act(() => { useApPlannerOpen.getState().request() })
    expect(activeRegion('Properti')).toHaveLength(1)

    act(() => { useApPlannerOpen.getState().clear(); useEditor.setState({ selectedIds: ['d1', 'd2'] }) })
    minimize()
    act(() => { useAutoNumberOpen.getState().request() })
    expect(activeRegion('Properti')).toHaveLength(1)

    act(() => { useAutoNumberOpen.getState().clear(); useEditor.setState({ selectedIds: ['d1'] }) })
    minimize()
    act(() => { useRenameFocus.getState().request() })
    expect(activeRegion('Properti')).toHaveLength(1)

    minimize()
    act(() => { useEditor.getState().setHelp(true) })
    expect(activeRegion('Bantuan')).toHaveLength(1)
  })

  it('supports minimizing and restoring BuildingModeProps, FloorProps, DataPanel, and HelpPanel', () => {
    // FloorProps
    useAddFloor.getState().open()
    const { rerender } = render(<EditorPanel mobile={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan Properti' }))
    expect(activeRegion('Properti')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan Properti' }))
    expect(activeRegion('Properti')).toHaveLength(1)
    act(() => { useAddFloor.getState().clear() })

    // BuildingModeProps
    act(() => { useEditor.setState({ mode: 'building', selectedIds: [] }) })
    expect(activeRegion('Properti')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan Properti' }))
    expect(activeRegion('Properti')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan Properti' }))
    expect(activeRegion('Properti')).toHaveLength(1)

    // DataPanel (Riwayat)
    act(() => { useEditor.setState({ mode: 'rooms' }) })
    fireEvent.click(screen.getByRole('button', { name: 'Riwayat' }))
    expect(activeRegion('Data & riwayat')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan Data & riwayat' }))
    expect(activeRegion('Data & riwayat')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Tampilkan Data & riwayat' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Riwayat' }))
    expect(activeRegion('Data & riwayat')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan Data & riwayat' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan Data & riwayat' }))
    expect(activeRegion('Data & riwayat')).toHaveLength(1)

    // HelpPanel (?)
    act(() => { useEditor.getState().setHelp(true) })
    rerender(<EditorPanel mobile={false} />)
    expect(activeRegion('Bantuan')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan Bantuan' }))
    expect(activeRegion('Bantuan')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan Bantuan' }))
    expect(activeRegion('Bantuan')).toHaveLength(1)
  })

  it('does not render desktop minimize button on mobile sheet', () => {
    useEditor.setState({ selectedIds: ['d1'] })
    useMobileEdit.setState({ tab: 'properti' })
    render(<EditorPanel mobile />)

    expect(screen.queryByRole('button', { name: 'Sembunyikan Properti' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tampilkan Properti' })).toBeNull()
  })
})

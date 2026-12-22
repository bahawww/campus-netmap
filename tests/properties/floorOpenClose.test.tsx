/** @jest-environment @happy-dom/jest-environment */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { stubGlobal } from '../helpers/jestCompat'
import { rectRing } from '../../src/geo'
import type { Data } from '../../src/dataStore'
import type { EditorCtx } from '../../src/components/editor/ctx'

stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))

const { useDataStore } = require('../../src/dataStore')
const { useEditor } = require('../../src/editorStore')
const { useMapStore } = require('../../src/store')
const { useAddFloor } = require('../../src/addFloorActions')
const { useApPlannerOpen } = require('../../src/apPlannerActions')
const { FloorProps } = require('../../src/components/editor/props/FloorProps')
const { default: EditorPanel } = require('../../src/components/EditorPanel')

// Panel yang sedang bergerak keluar masih terpasang sebentar, tetapi inert
const activeProps = () => screen.queryAllByRole('region', { name: 'Properti' }).filter((e) => !e.closest('[inert]'))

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
  rooms: { type: 'FeatureCollection', features: [] },
  devices: { type: 'FeatureCollection', features: [] },
  links: [],
  doors: { type: 'FeatureCollection', features: [] },
})

const makeCtx = (data: Data, onCloseFloor?: () => void) =>
  ({
    data,
    buildingId: 'b1',
    level: 0,
    building: data.buildings[0],
    floors: data.buildings[0].floors,
    rooms: [],
    devs: [],
    sel: [],
    floorLinks: [],
    crossLinks: [],
    floorDoors: [],
    selectedIds: [],
    bmode: false,
    bsize: { w: 100, h: 60 },
    renameFloor: jest.fn(),
    updateFloor: jest.fn(),
    swapFloors: jest.fn(() => true),
    removeFloor: jest.fn(),
    mergeFloors: jest.fn(() => 0),
    mergeBuildings: jest.fn(),
    addFloor: jest.fn(() => 2),
    renameBuilding: jest.fn(),
    removeBuilding: jest.fn(),
    updateBuilding: jest.fn(),
    setFloorOutline: jest.fn(),
    setLevel: jest.fn(),
    setBuilding: jest.fn(),
    select: jest.fn(),
    setTool: jest.fn(),
    goTo: jest.fn(),
    mergeFl: [],
    setMergeFl: jest.fn(),
    mergeBl: [],
    setMergeBl: jest.fn(),
    mergeMsg: '',
    setMergeMsg: jest.fn(),
    mergeMode: false,
    setMergeMode: jest.fn(),
    newFloor: '',
    setNewFloor: jest.fn(),
    copyFloor: false,
    setCopyFloor: jest.fn(),
    sameShape: true,
    setSameShape: jest.fn(),
    insertAt: 'top',
    setInsertAt: jest.fn(),
    ed: { help: false, setHelp: jest.fn(), mode: 'room', focus: false, requestFit: jest.fn() },
    showData: false,
    setShowData: jest.fn(),
    onCloseFloor,
  }) as unknown as EditorCtx

afterEach(() => {
  cleanup()
  useAddFloor.getState().clear()
  useApPlannerOpen.getState().clear()
  useDataStore.setState({ data: null, error: null })
  useEditor.setState({ editing: false, selectedIds: [], mode: 'room', help: false })
  useMapStore.setState({ buildingId: 'b1', level: 0 })
})

describe('FloorProps and EditorPanel floorOpen close behavior', () => {
  it('invokes onClose from FloorProps header close button', () => {
    const onClose = jest.fn()
    render(<FloorProps ctx={makeCtx(makeData())} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Lepas pilihan' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes floorOpen panel in EditorPanel when clicking Header close button', () => {
    useDataStore.setState({ data: makeData(), error: null })
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    useEditor.setState({ editing: true, selectedIds: [], mode: 'room', help: false })
    useAddFloor.getState().open()

    render(<EditorPanel mobile={false} />)
    expect(screen.getAllByRole('region', { name: 'Properti' }).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Lepas pilihan' }))
    expect(activeProps()).toHaveLength(0)
  })

  it('resets floorOpen in EditorPanel on Escape and ] keydown', () => {
    useDataStore.setState({ data: makeData(), error: null })
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    useEditor.setState({ editing: true, selectedIds: [], mode: 'room', help: false })
    useAddFloor.getState().open()

    render(<EditorPanel mobile={false} />)
    expect(screen.getAllByRole('region', { name: 'Properti' }).length).toBeGreaterThan(0)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(activeProps()).toHaveLength(0)

    act(() => { useAddFloor.getState().open() })
    expect(screen.getAllByRole('region', { name: 'Properti' }).length).toBeGreaterThan(0)
    fireEvent.keyDown(document.body, { key: ']' })
    expect(activeProps()).toHaveLength(0)
  })
})

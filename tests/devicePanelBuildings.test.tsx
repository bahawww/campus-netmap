// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Building, DeviceProps, Devices } from '../src/types'
import { useMapStore } from '../src/store'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/digital-twin', search: '', hash: '' })
vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 401 }))))

const { useMe } = await import('../src/collab')
const { useDataStore } = await import('../src/dataStore')
const { useLive } = await import('../src/live')
const { default: DevicePanel } = await import('../src/components/DevicePanel')

const bld = (id: string, name: string): Building => ({ id, name, floors: [{ level: 0, name: 'Lantai 1' }], outline: [[110.43, -7.05], [110.431, -7.05], [110.431, -7.051]] } as unknown as Building)
const dev = (id: string, building: string): DeviceProps => ({ id, name: `SW ${id}`, type: 'switch', building, level: 0, status: 'up', ip: '10.0.0.1', room: null } as unknown as DeviceProps)

const buildings = [bld('a', 'Gedung A'), bld('b', 'Gedung B')]
const devices: Devices = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', geometry: null, properties: dev('d1', 'a') },
    { type: 'Feature', geometry: null, properties: { ...dev('d2', 'a'), status: 'down' } },
    { type: 'Feature', geometry: null, properties: dev('d3', 'b') },
  ],
} as unknown as Devices

beforeEach(() => {
  useMe.setState({ name: 'Admin', username: 'admin', role: 'viewer' })
  useDataStore.setState({
    data: { buildings, rooms: { type: 'FeatureCollection', features: [] }, devices, links: [], doors: { type: 'FeatureCollection', features: [] }, views: [] } as never,
    error: null,
  })
  useLive.setState({ enabled: true, stable: { d2: { status: 'down', since: 0, last: 0 } } } as never)
  useMapStore.setState({ inspecting: false, buildingId: null, statusFilter: 'all' } as never)
})

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('DevicePanel: daftar gedung tanpa tab', () => {
  it('tanpa tab; satu chip "mati" menyaring ke perangkat mati', () => {
    render(<DevicePanel buildings={buildings} devices={devices} data={useDataStore.getState().data!} />)
    expect(screen.queryAllByRole('tab')).toHaveLength(0)
    const chip = screen.getByRole('button', { name: '1 mati' })
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(chip)
    expect(useMapStore.getState().statusFilter).toBe('down')
    expect(screen.getByRole('button', { name: /SW d2/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /SW d1/ })).toBeNull()
    fireEvent.click(chip)
    expect(useMapStore.getState().statusFilter).toBe('all')
  })

  it('gedung terpilih: tombol kembali ke semua gedung', () => {
    useMapStore.setState({ buildingId: 'a', level: 0 } as never)
    render(<DevicePanel buildings={buildings} devices={devices} data={useDataStore.getState().data!} />)
    fireEvent.click(screen.getByTitle('Kembali ke semua gedung'))
    expect(useMapStore.getState().buildingId).toBe('')
  })

  it('bar status hanya untuk gedung yang punya perangkat mati', () => {
    render(<DevicePanel buildings={buildings} devices={devices} data={useDataStore.getState().data!} />)
    const rowOf = (name: string) => screen.getAllByRole('listitem').find((li) => li.textContent?.startsWith(name)) as HTMLElement
    const rowA = rowOf('Gedung A')
    const rowB = rowOf('Gedung B')
    expect(within(rowA).queryByRole('img', { name: /mati dari/ })).toBeTruthy()
    expect(within(rowB).queryByRole('img', { name: /mati dari/ })).toBeNull()
    expect(within(rowA).getByRole('img', { name: /mati dari/ }).getAttribute('aria-label')).toBe('1 mati dari 2 perangkat')
  })

  it('klik baris gedung memilih gedung', () => {
    render(<DevicePanel buildings={buildings} devices={devices} data={useDataStore.getState().data!} />)
    fireEvent.click(screen.getAllByRole('button').find((b) => b.textContent?.startsWith('Gedung B'))!)
    expect(useMapStore.getState().buildingId).toBe('b')
  })
})

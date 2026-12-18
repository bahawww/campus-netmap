/** @jest-environment @happy-dom/jest-environment */
// Topologi: AP di bawah switch yang mati tampil sebagai Terputus (cincin putus-putus), tidak dihitung mati.
import { stubGlobal } from './helpers/jestCompat'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { Building, DeviceProps, Devices, Link } from '../src/types'

let phone = true
jest.mock('../src/shell/phone', () => ({ usePhone: () => phone, useMedia: () => false }))

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/digital-twin', search: '?view=topologi', hash: '' })
stubGlobal('fetch', jest.fn(() => Promise.resolve(new Response(null, { status: 401 }))))

const { useLive } = require('../src/live')
const { useAnalysis } = require('../src/analysis')
const { useMapStore } = require('../src/store')
const { default: TopologyTree } = require('../src/components/TopologyTree')

const bld = (id: string, name: string): Building => ({ id, name, floors: [{ level: 0, name: 'Lantai 1' }], outline: [], center: [0, 0], zoom: 18 } as unknown as Building)
const dev = (id: string, name: string, type: DeviceProps['type'], building: string): DeviceProps => ({ id, name, type, building, level: 0, status: 'up', ip: `10.0.0.${id.length}`, room: '' })
const lk = (a: string, b: string, kind: Link['kind'] = 'utp'): Link => ({ id: `${a}-${b}`, a, b, kind })

const devs = [dev('core', 'Router Core', 'router', 'gkt'), dev('sw3', 'Switch 3', 'switch', 'sb'), dev('ap11', 'AP 11', 'ap', 'sb'), dev('ap12', 'AP 12', 'ap', 'sb'), dev('ap20', 'AP 20', 'ap', 'gkt')]
const data = {
  buildings: [bld('gkt', 'GKT'), bld('sb', 'SB')],
  rooms: { type: 'FeatureCollection', features: [] },
  devices: { type: 'FeatureCollection', features: devs.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: p })) } as unknown as Devices,
  links: [lk('core', 'sw3', 'fiber'), lk('sw3', 'ap11'), lk('sw3', 'ap12'), lk('core', 'ap20')],
  doors: { type: 'FeatureCollection', features: [] },
}

beforeEach(() => {
  phone = true
  const st = (status: 'up' | 'down') => ({ status, since: 0, last: 0 })
  useLive.setState({ enabled: true, ok: true, devices: { core: st('up'), sw3: st('down'), ap11: st('up'), ap12: st('up'), ap20: st('up') }, stable: { core: st('up'), sw3: st('down'), ap11: st('up'), ap12: st('up'), ap20: st('up') } } as never)
  useAnalysis.setState({ hl: null, sim: false, simDevices: [], simLinks: [] })
  useMapStore.setState({ selectedId: null } as never)
})
afterEach(() => cleanup())

describe('Topologi: status Terputus', () => {
  it('AP di bawah switch mati = Terputus, bukan Mati', () => {
    render(<TopologyTree data={data as never} />)
    const tree = screen.getByRole('list', { name: 'Pohon topologi' })
    expect(within(tree).getByRole('button', { name: 'Switch 3, Switch, Mati' })).toBeTruthy()
    expect(within(tree).getByRole('button', { name: 'AP 11, Access point, Terputus' })).toBeTruthy()
    expect(within(tree).getByRole('button', { name: 'AP 12, Access point, Terputus' })).toBeTruthy()
    expect(within(tree).getByRole('button', { name: 'AP 20, Access point, Normal' })).toBeTruthy()
    // hitungan: 1 mati, 2 AP terputus (AP terputus tidak ikut dihitung mati). Ponsel (mockup): jumlah perangkat di baris
    // "Masalah dulu", kapsul status hanya memuat masalah.
    const facts = screen.getAllByRole('status').map((s) => s.textContent).join(' | ')
    expect(facts).toContain('1 mati · 2 AP terputus')
    expect(facts).not.toContain('3 mati')
    expect(screen.getByText('Masalah dulu').parentElement!.textContent).toContain('5 perangkat')
  })

  it('masalah dulu: cabang dengan perangkat mati di atas cabang sehat', () => {
    render(<TopologyTree data={data as never} />)
    const names = within(screen.getByRole('list', { name: 'Pohon topologi' })).getAllByRole('button', { pressed: false }).map((b) => b.getAttribute('aria-label')?.split(',')[0])
    expect(names.indexOf('Switch 3')).toBeLessThan(names.indexOf('AP 20'))
  })

  it('memilih perangkat mati membuka lembar dengan perangkat terdampak', async () => {
    render(<TopologyTree data={data as never} />)
    fireEvent.click(screen.getByRole('button', { name: 'Switch 3, Switch, Mati' }))
    const sheet = screen.getByRole('complementary', { name: 'Detail perangkat' })
    expect(within(sheet).getByRole('heading', { name: /Switch 3/ })).toBeTruthy()
    expect(sheet.textContent).toContain('2 AP terputus')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Lihat detail' }))
    expect(within(sheet).getByText('AP terputus')).toBeTruthy()
    expect(within(sheet).getByRole('region', { name: 'Perangkat terdampak' }).textContent).toContain('AP 11')
    await act(() => new Promise((r) => setTimeout(r, 0))) // riwayat ping (fetch 401) selesai
  })

  it('simulasi di ponsel: tombol kabel memutus uplink', () => {
    useAnalysis.setState({ sim: true })
    render(<TopologyTree data={data as never} />)
    const cutBtn = screen.getByRole('button', { name: 'Putuskan kabel ke AP 20' })
    expect(cutBtn.getAttribute('data-link')).toBe('core-ap20')
    fireEvent.click(cutBtn)
    expect(useAnalysis.getState().simLinks).toEqual(['core-ap20'])
    expect(screen.getByRole('button', { name: 'AP 20, Access point, Terputus' })).toBeTruthy()
  })
  it('desktop: panel kiri merangkum status, Terputus terpisah dari mati', () => {
    phone = false
    render(<TopologyTree data={data as never} />)
    const panel = screen.getByRole('complementary', { name: 'Panel topologi' })
    expect(panel.textContent).toContain('2/5 normal')
    expect(panel.textContent).toContain('1 mati')
    expect(panel.textContent).toContain('2 terputus')
    expect(within(panel).getByRole('navigation', { name: 'Sorot gedung' }).textContent).toContain('SB1 mati')
    expect(within(panel).getByRole('region', { name: 'Perlu perhatian' }).textContent).toContain('Switch 3')
    // simpul kanvas React Flow tidak dirender tanpa ukuran tata letak (happy-dom); kanvas cukup ada
    expect(screen.getByLabelText('Pohon topologi')).toBeTruthy()
  })
})

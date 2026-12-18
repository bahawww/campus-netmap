/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Data } from '../src/dataStore'
import { rectRing } from '../src/geo'
import type { EditorCtx } from '../src/components/editor/ctx'

stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: Lapisan } = require('../src/components/editor/Lapisan')
const { searchAll, buildSearchNodes } = require('../src/components/editor/lapisan/model')
const room = (id: string, name: string, level: number) => ({
  type: 'Feature' as const,
  properties: { id, building: 'b1', level, name, kind: 'room' as const, code: '', use: '' },
  geometry: { type: 'Polygon' as const, coordinates: [rectRing([110.43, -7.05], [110.4301, -7.0499])] },
})
const dev = (id: string, name: string, level: number, ip: string) => ({
  type: 'Feature' as const,
  properties: { id, building: 'b1', level, name, type: 'ap', ip, status: 'up', room: '' },
  geometry: { type: 'Point' as const, coordinates: [110.432, -7.052] },
})
const DATA = {
  buildings: [{ id: 'b1', name: 'Gedung A', center: [110.434, -7.052], outline: rectRing([110.43, -7.055], [110.438, -7.049]), zoom: 19, floors: [{ level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }] }],
  rooms: { type: 'FeatureCollection', features: [room('r1', 'Lab', 0), room('r2', 'Aula', 0), room('r3', 'Gudang', 1)] },
  devices: { type: 'FeatureCollection', features: [dev('d1', 'AP-1', 0, '10.0.0.11'), dev('d2', 'AP-2', 1, '10.0.1.12')] },
  links: [],
  doors: { type: 'FeatureCollection', features: [] },
} as unknown as Data

function makeCtx(over: Partial<EditorCtx> = {}) {
  const b = DATA.buildings[0]
  return {
    data: DATA, building: b, level: 0, bmode: false, selectedIds: [], select: jest.fn(), setTool: jest.fn(), goTo: jest.fn(), setBuilding: jest.fn(),
    query: '', setQuery: jest.fn(), updateRoom: jest.fn(), routeLinks: jest.fn(),
    rooms: DATA.rooms.features.filter((f) => f.properties.level === 0), devs: DATA.devices.features.filter((f) => f.properties.level === 0),
    floorLinks: [], crossLinks: [], floorDoors: [], lenOf: () => 0, SCOPE: { floor: '', 'cross-floor': '', backbone: '' }, scopeOf: () => 'floor', devName: (id: string) => id, totals: {},
    ...over,
  } as unknown as EditorCtx
}

afterEach(() => { cleanup(); try { localStorage.clear() } catch { /* abaikan */ } })

describe('Lapisan', () => {
  it('cari mencocokkan IP lintas lantai dan memberi label lantai', () => {
    const hits = searchAll(DATA, '10.0.1')
    expect(hits.devices.map((f) => f.properties.id)).toEqual(['d2'])
    const nodes = buildSearchNodes(DATA, searchAll(DATA, 'ap'), { bid: 'b1', level: 0 }, new Set())
    const d2 = nodes.find((n) => n.id === 'd2')!
    expect(d2.lv).toBe(1)
    expect(d2.meta).toContain('Lantai 2')
  })

  it('klik hasil lantai lain = pindah lantai + pilih', () => {
    const ctx = makeCtx({ query: 'AP' })
    render(<Lapisan ctx={ctx} />)
    fireEvent.click(screen.getByText('AP-2'))
    expect(ctx.goTo).toHaveBeenCalledWith('b1', 1, ['d2'])
  })

  it('pilihan peta tersorot; Shift+klik menambah pilihan', () => {
    const ctx = makeCtx({ selectedIds: ['r1'] })
    render(<Lapisan ctx={ctx} />)
    const lab = screen.getByText('Lab').closest('[role="treeitem"]')!
    expect(lab.getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByText('Aula'), { shiftKey: true })
    expect(ctx.select).toHaveBeenCalledWith(['r1', 'r2'])
    expect(ctx.goTo).not.toHaveBeenCalled()
  })

  it('navigasi keyboard: ↓/End/Home/← memindah fokus, Enter memilih', () => {
    const ctx = makeCtx()
    render(<Lapisan ctx={ctx} />)
    const items = () => screen.getAllByRole('treeitem')
    expect(items().filter((el) => el.tabIndex === 0)).toHaveLength(1)
    const first = items()[0]
    first.focus()
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toContain('Lab')
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' })
    expect(ctx.goTo).toHaveBeenCalledWith('b1', 0, ['r1'])
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(items()[0])
    fireEvent.keyDown(document.activeElement!, { key: 'End' })
    expect(document.activeElement).toBe(items().at(-1))
    fireEvent.keyDown(document.activeElement!, { key: 'Home' })
    expect(document.activeElement).toBe(items()[0])
  })

  it('`/` memfokuskan kolom cari saat mengedit', () => {
    render(<Lapisan ctx={makeCtx()} />)
    const spy = jest.fn()
    window.addEventListener('keydown', spy)
    jest.useFakeTimers()
    fireEvent.keyDown(document.body, { key: '/' })
    jest.runAllTimers()
    jest.useRealTimers()
    window.removeEventListener('keydown', spy)
    expect(spy).not.toHaveBeenCalled()
  })

  it('mode gedung: klik gedung = pilih gedung', () => {
    const ctx = makeCtx({ bmode: true })
    render(<Lapisan ctx={ctx} />)
    fireEvent.click(screen.getByText('Gedung A'))
    expect(ctx.setBuilding).toHaveBeenCalledWith('b1')
  })

  it('kaki: 0 masalah = Denah bersih, klik membuka daftar masalah sebaris', () => {
    render(<Lapisan ctx={makeCtx()} />)
    fireEvent.click(screen.getByText('Denah bersih'))
    expect(screen.getByText('Tidak ada masalah ditemukan.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Lapisan' }))
    expect(screen.getByRole('tree')).toBeTruthy()
  })
})

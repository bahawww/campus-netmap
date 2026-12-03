// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as checks from '../src/checks'
import type { Data } from '../src/dataStore'
import { rectRing } from '../src/geo'
import type { EditorCtx } from '../src/components/editor/ctx'

vi.stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { useDataStore } = await import('../src/dataStore')
const { useMapStore } = await import('../src/store')
const { useEditorCtx } = await import('../src/components/editor/ctx')
const { default: CheckTab } = await import('../src/components/editor/CheckTab')

const DATA: Data = {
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
  devices: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { id: 'd1', building: 'b1', level: 0, name: 'SW1', type: 'switch', ip: '', status: 'up', room: '' },
        geometry: { type: 'Point', coordinates: [110.432, -7.052] },
      },
    ],
  },
  links: [],
  doors: { type: 'FeatureCollection', features: [] },
}

beforeEach(() => {
  checks.useIssues.setState({ issues: [] })
  useMapStore.setState({ buildingId: 'b1', level: 0 })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('CheckTab dan store useIssues', () => {
  it('menampilkan status bersih saat tidak ada masalah', () => {
    const ctx = { data: DATA, goTo: vi.fn() } as unknown as EditorCtx
    render(<CheckTab ctx={ctx} />)
    expect(screen.getByText('Periksa denah (0)')).toBeTruthy()
    expect(screen.getByText('Tidak ada masalah ditemukan.')).toBeTruthy()
  })

  it('menampilkan daftar err dan warn dari useIssues dengan label gedung/lantai dan memanggil goTo saat diklik', () => {
    const goTo = vi.fn()
    const issues: checks.Issue[] = [
      { key: 'badip-d1', sev: 'err', text: 'SW1: IP tidak valid', bid: 'b1', level: 0, ids: ['d1'] },
      { key: 'nm-r1', sev: 'warn', text: 'Ruangan tanpa nama', bid: 'b1', level: 1, ids: ['r1'] },
    ]
    checks.useIssues.setState({ issues })
    const ctx = { data: DATA, goTo } as unknown as EditorCtx

    render(<CheckTab ctx={ctx} />)
    expect(screen.getByText('Periksa denah (2)')).toBeTruthy()
    expect(screen.getByText('Perlu diperbaiki (1)')).toBeTruthy()
    expect(screen.getByText('Saran (1)')).toBeTruthy()
    expect(screen.getByText('SW1: IP tidak valid')).toBeTruthy()
    expect(screen.getByText('Gedung A, Lantai 1')).toBeTruthy()
    expect(screen.getByText('Ruangan tanpa nama')).toBeTruthy()
    expect(screen.getByText('Gedung A, Lantai 2')).toBeTruthy()

    fireEvent.click(screen.getByText('SW1: IP tidak valid'))
    expect(goTo).toHaveBeenCalledWith('b1', 0, ['d1'])

    fireEvent.click(screen.getByText('Ruangan tanpa nama'))
    expect(goTo).toHaveBeenCalledWith('b1', 1, ['r1'])
  })

  it('tombol Perbaiki: IP diganti lewat updateDevices, ruangan tanpa nama dibuka + minta fokus nama; isu lain tanpa tombol', async () => {
    const { useRenameFocus } = await import('../src/inspActions')
    useRenameFocus.getState().clear()
    const goTo = vi.fn()
    const upd = vi.fn(), orig = useDataStore.getState().updateDevices
    useDataStore.setState({ updateDevices: upd })
    checks.useIssues.setState({ issues: [
      { key: 'badip-d1', sev: 'err', text: 'SW1: IP tidak valid', bid: 'b1', level: 0, ids: ['d1'] },
      { key: 'nm-r1', sev: 'warn', text: 'Ruangan tanpa nama', bid: 'b1', level: 1, ids: ['r1'] },
      { key: 'out-d1', sev: 'warn', text: 'SW1 tidak berada di dalam ruangan', bid: 'b1', level: 0, ids: ['d1'] },
    ] })
    render(<CheckTab ctx={{ data: DATA, goTo } as unknown as EditorCtx} />)
    expect(screen.getAllByText('Perbaiki')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Perbaiki: SW1: IP tidak valid' }))
    expect(upd).toHaveBeenCalledWith([['d1', { ip: '10.0.1.10' }]])
    expect(goTo).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Perbaiki: Ruangan tanpa nama' }))
    expect(goTo).toHaveBeenCalledWith('b1', 1, ['r1'])
    expect(useRenameFocus.getState().want).toBe(true)
    useDataStore.setState({ updateDevices: orig })
  })

  it('useEditorCtx mengisi useIssues setelah jeda 400 ms tanpa menghitung ulang di CheckTab', () => {
    vi.useFakeTimers()
    const setSpy = vi.spyOn(checks.useIssues.getState(), 'setIssues')
    useDataStore.setState({ data: DATA })

    const { result } = renderHook(() => useEditorCtx())
    expect(checks.useIssues.getState().issues).toEqual([])
    expect(setSpy).not.toHaveBeenCalled()

    act(() => { vi.advanceTimersByTime(399) })
    expect(setSpy).not.toHaveBeenCalled()

    act(() => { vi.advanceTimersByTime(1) })
    expect(setSpy).toHaveBeenCalledTimes(1)
    expect(checks.useIssues.getState().issues).toEqual(checks.findIssues(DATA))

    render(<CheckTab ctx={result.current!} />)
    expect(setSpy).toHaveBeenCalledTimes(1)
    for (const iss of checks.findIssues(DATA)) {
      expect(screen.getByText(iss.text)).toBeTruthy()
    }
  })

  it('useEditorCtx mengosongkan useIssues saat unmount', () => {
    vi.useFakeTimers()
    useDataStore.setState({ data: DATA })

    const { unmount } = renderHook(() => useEditorCtx())
    act(() => { vi.advanceTimersByTime(400) })
    expect(checks.useIssues.getState().issues).toEqual(checks.findIssues(DATA))

    unmount()
    expect(checks.useIssues.getState().issues).toEqual([])
  })
})

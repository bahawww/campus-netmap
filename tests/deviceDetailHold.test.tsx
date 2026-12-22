/** @jest-environment @happy-dom/jest-environment */
// Pindah perangkat: panel lama ditahan (inert) sampai data baru siap; perangkat yang dilewati dibatalkan; cache terbatas
import { act, cleanup, render, screen } from '@testing-library/react'
import { stubGlobal, unstubAllGlobals } from './helpers/jestCompat'

stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
jest.mock('../src/live', () => ({ ...jest.requireActual('../src/live'), history: async () => [] }))
const { useShownId, useDetail, useDetailCache, fetchDetail, CACHE_MAX } = require('../src/screens/deviceDetailData')
const { provider } = require('../src/collab')
// Provider Yjs (port mati) terus menyambung ulang; tanpa disconnect, teardown happy-dom menunggu selamanya
afterAll(() => { provider.disconnect() })

const calls: { id: string; signal: AbortSignal; answer: (status?: number) => Promise<void> }[] = []
const lastCall = (id: string) => [...calls].reverse().find((c) => c.id === id)!
const wait = (ms: number) => act(() => new Promise<void>((r) => { setTimeout(r, ms) }))

beforeEach(() => {
  calls.length = 0
  useDetailCache.setState({ m: new Map() })
  stubGlobal('fetch', jest.fn((url: string, init: { signal: AbortSignal }) => new Promise((ok, no) => {
    const id = url.split('/').pop()!
    init.signal.addEventListener('abort', () => no(new Error('abort')))
    calls.push({ id, signal: init.signal, answer: (status = 200) => act(async () => { ok(new Response(JSON.stringify({ id }), { status })); await new Promise((r) => { setTimeout(r, 20) }) }) })
  })))
})
afterEach(() => { cleanup(); unstubAllGlobals() })

function Pane({ id }: { id: string }) {
  const { d, missing, error } = useDetail(id)
  return <p>{id}: {missing ? 'hilang' : d ? 'isi' : error ? `galat ${error}` : 'skeleton'}</p>
}
function Host({ id, place = 'panel' }: { id?: string; place?: 'panel' | 'page' }) {
  const shown = useShownId(id, place)
  return shown ? <div data-testid="panel" inert={shown !== id}><Pane key={shown} id={shown} /></div> : null
}
const text = () => screen.getByTestId('panel').textContent
const inert = () => screen.getByTestId('panel').hasAttribute('inert')

describe('useShownId dan cache detail perangkat', () => {
  it('menahan A (inert) sampai B siap, lalu menampilkan B; A dibuka lagi tanpa skeleton', async () => {
    const { rerender } = render(<Host id="a" />)
    expect(text()).toBe('a: skeleton')
    await lastCall('a').answer()
    expect(text()).toBe('a: isi')
    rerender(<Host id="b" />)
    await wait(20)
    expect(text()).toBe('a: isi')
    expect(inert()).toBe(true)
    await lastCall('b').answer()
    await wait(20)
    expect(text()).toBe('b: isi')
    expect(inert()).toBe(false)
    await wait(150)
    rerender(<Host id="a" />)
    await wait(20)
    expect(text()).toBe('a: isi')
    rerender(<Host />)
    expect(screen.queryByTestId('panel')).toBeNull()
  })

  it('lebih dari 300 ms: skeleton B, permintaan yang sama tetap berjalan', async () => {
    const { rerender } = render(<Host id="a" />)
    await lastCall('a').answer()
    rerender(<Host id="b" />)
    await wait(420)
    expect(text()).toBe('b: skeleton')
    expect(calls.filter((c) => c.id === 'b')).toHaveLength(1)
    expect(lastCall('b').signal.aborted).toBe(false)
    await lastCall('b').answer()
    expect(text()).toBe('b: isi')
  })

  it('B yang dilewati cepat dibatalkan dan tidak pernah tampil', async () => {
    const { rerender } = render(<Host id="a" />)
    await lastCall('a').answer()
    rerender(<Host id="b" />)
    await wait(10)
    rerender(<Host id="c" />)
    await wait(80)
    expect(lastCall('b').signal.aborted).toBe(true)
    expect(text()).toBe('a: isi')
    await lastCall('c').answer()
    await wait(150)
    expect(text()).toBe('c: isi')
  })

  it('404 dan 500 menampilkan keadaan perangkat baru, bukan perangkat lama', async () => {
    const { rerender } = render(<Host id="a" />)
    await lastCall('a').answer()
    rerender(<Host id="b" />)
    await wait(10)
    await lastCall('b').answer(404)
    await wait(20)
    expect(text()).toBe('b: hilang')
    await wait(150)
    rerender(<Host id="c" />)
    await wait(10)
    await lastCall('c').answer(500)
    await wait(20)
    await lastCall('c').answer(500)
    expect(text()).toBe('c: galat 500')
    expect(inert()).toBe(false)
  })

  it('ganti tata letak bersamaan dengan perangkat tidak menahan', async () => {
    const { rerender } = render(<Host id="a" />)
    await lastCall('a').answer()
    rerender(<Host id="b" place="page" />)
    expect(text()).toBe('b: skeleton')
  })

  it('cache tidak tumbuh melebihi batas', async () => {
    for (let i = 0; i < CACHE_MAX + 5; i++) { const j = fetchDetail(`x${i}`); await lastCall(`x${i}`).answer(); await j.done }
    expect(useDetailCache.getState().m.size).toBe(CACHE_MAX)
  })
})

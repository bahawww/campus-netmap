/** @jest-environment @happy-dom/jest-environment */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { stubGlobal } from '../helpers/jestCompat'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/digital-twin', search: '', hash: '' })

const { useReplay } = require('../../src/live')
const { default: ReplayBar } = require('../../src/components/ReplayBar')

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const okJson = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  jest.useFakeTimers()
  useReplay.setState({ on: true, t: null, devices: {} })
})

afterEach(() => {
  cleanup()
  jest.useRealTimers()
  jest.restoreAllMocks()
  useReplay.setState({ on: false, t: null, devices: {} })
})

describe('ReplayBar AbortController, stale seq guard, and enter/exit cleanup', () => {
  it('membersihkan t/devices basi saat masuk mode Replay dan membatalkan fetch saat unmount', async () => {
    useReplay.setState({ on: true, t: 999, devices: { stale: { status: 'down', since: 1, last: 1 } } })
    const rangeDef = deferred<Response>()
    let rangeSignal: AbortSignal | undefined
    stubGlobal(
      'fetch',
      jest.fn((_url: string, init?: RequestInit) => {
        rangeSignal = init?.signal ?? undefined
        return rangeDef.promise
      }),
    )

    const { unmount } = render(<ReplayBar />)
    expect(useReplay.getState().t).toBeNull()
    expect(useReplay.getState().devices).toEqual({})
    expect(rangeSignal).toBeDefined()
    expect(rangeSignal?.aborted).toBe(false)

    unmount()
    expect(rangeSignal?.aborted).toBe(true)

    await act(async () => {
      rangeDef.resolve(okJson({ oldest: 1000, now: 5000, marks: [] }))
      await Promise.resolve()
    })
    expect(useReplay.getState().t).toBeNull()
    expect(useReplay.getState().devices).toEqual({})
  })

  it('membatalkan request /api/status/at lama saat slider bergeser dan mengabaikan respons seq basi', async () => {
    const reqs: { url: string; signal?: AbortSignal; def: ReturnType<typeof deferred<Response>> }[] = []
    stubGlobal(
      'fetch',
      jest.fn((url: string, init?: RequestInit) => {
        if (url === '/api/status/range') {
          return Promise.resolve(okJson({ oldest: 1000, now: 10000, marks: [] }))
        }
        const def = deferred<Response>()
        reqs.push({ url, signal: init?.signal ?? undefined, def })
        return def.promise
      }),
    )

    render(<ReplayBar />)
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    // Debounce pertama: ambil posisi awal (10000)
    await act(async () => {
      jest.advanceTimersByTime(250)
    })
    expect(reqs).toHaveLength(1)
    expect(reqs[0].url).toBe('/api/status/at?t=10000')
    expect(reqs[0].signal?.aborted).toBe(false)

    // Geser slider ke 3000 -> membatalkan reqs[0]
    const slider = screen.getByRole('slider', { name: 'Waktu' })
    fireEvent.change(slider, { target: { value: '3000' } })
    expect(reqs[0].signal?.aborted).toBe(true)

    await act(async () => {
      jest.advanceTimersByTime(250)
    })
    expect(reqs).toHaveLength(2)
    expect(reqs[1].url).toBe('/api/status/at?t=3000')

    // Respons baru tiba lebih dulu
    await act(async () => {
      reqs[1].def.resolve(okJson({ t: 3000, devices: { d1: 'up' } }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(useReplay.getState().t).toBe(3000)
    expect(useReplay.getState().devices).toEqual({ d1: { status: 'up', since: 3000, last: 3000 } })

    // Respons lama tiba belakangan -> harus diabaikan
    await act(async () => {
      reqs[0].def.resolve(okJson({ t: 10000, devices: { d1: 'down' } }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(useReplay.getState().t).toBe(3000)
    expect(useReplay.getState().devices.d1.status).toBe('up')
  })

  it('mengabaikan respons /api/status/at yang tiba setelah keluar mode Replay (on=false)', async () => {
    const atDef = deferred<Response>()
    stubGlobal(
      'fetch',
      jest.fn((url: string) => {
        if (url === '/api/status/range') {
          return Promise.resolve(okJson({ oldest: 1000, now: 5000, marks: [] }))
        }
        return atDef.promise
      }),
    )

    render(<ReplayBar />)
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    await act(async () => {
      jest.advanceTimersByTime(250)
    })

    // Simulasikan keluar Replay dari luar sebelum respons tiba
    act(() => {
      useReplay.setState({ on: false, t: null, devices: {} })
    })
    await act(async () => {
      atDef.resolve(okJson({ t: 5000, devices: { d1: 'down' } }))
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(useReplay.getState().on).toBe(false)
    expect(useReplay.getState().t).toBeNull()
    expect(useReplay.getState().devices).toEqual({})
  })
})

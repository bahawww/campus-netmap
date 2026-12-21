/** @jest-environment @happy-dom/jest-environment */
import { createElement } from 'react'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import type { StyleSpecification } from 'maplibre-gl'
import { useBaseStyle } from '../../src/basemap'

function Probe({ dark, onStyle }: { dark: boolean; onStyle: (s: StyleSpecification | null) => void }) {
  const style = useBaseStyle(dark)
  onStyle(style)
  return null
}

const VALID_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#f0f0f0' } },
    { id: 'building', type: 'fill', source: 'openmaptiles', 'source-layer': 'building', paint: { 'fill-color': '#dddddd' } },
  ],
}

const origFetch = globalThis.fetch

afterEach(() => {
  cleanup()
  jest.useRealTimers()
  jest.restoreAllMocks()
  globalThis.fetch = origFetch
})

describe('useBaseStyle resilience and caching', () => {
  it('HTTP 500 JSON tanpa layers jatuh ke style fallback OSM tanpa crash', async () => {
    globalThis.fetch = jest.fn(async () => new Response(JSON.stringify({ error: 'server error' }), { status: 500 })) as typeof fetch

    let latest: StyleSpecification | null = null
    render(createElement(Probe, { dark: false, onStyle: (s) => { latest = s } }))

    await waitFor(() => expect(latest?.layers.some((l) => l.id === 'osm')).toBe(true))
    expect(latest!.sources.osm).toBeDefined()
  })

  it('HTTP 200 JSON tanpa layers jatuh ke style fallback OSM tanpa crash', async () => {
    globalThis.fetch = jest.fn(async () => new Response(JSON.stringify({ version: 8 }), { status: 200 })) as typeof fetch

    let latest: StyleSpecification | null = null
    render(createElement(Probe, { dark: true, onStyle: (s) => { latest = s } }))

    await waitFor(() => expect(latest?.layers.some((l) => l.id === 'osm')).toBe(true))
    expect(latest!.sources.osm).toBeDefined()
  })

  it('fetch yang macet dibatalkan setelah 4.000 ms dan jatuh ke style fallback', async () => {
    jest.useFakeTimers()
    let seenSignal: AbortSignal | undefined
    globalThis.fetch = jest.fn((_url: string, init?: RequestInit) => {
      seenSignal = init?.signal ?? undefined
      return new Promise<Response>((_ok, no) => {
        init?.signal?.addEventListener('abort', () => no(new DOMException('Aborted', 'AbortError')))
      })
    }) as typeof fetch

    let latest: StyleSpecification | null = null
    render(createElement(Probe, { dark: false, onStyle: (s) => { latest = s } }))

    await act(async () => {
      await jest.advanceTimersByTimeAsync(4_000)
    })

    expect(seenSignal?.aborted).toBe(true)
    expect(latest?.layers.some((l) => l.id === 'osm')).toBe(true)
  })

  it('unmount sebelum fetch selesai membatalkan AbortController', () => {
    let seenSignal: AbortSignal | undefined
    globalThis.fetch = jest.fn((_url: string, init?: RequestInit) => {
      seenSignal = init?.signal ?? undefined
      return new Promise<Response>(() => {})
    }) as typeof fetch

    const { unmount } = render(createElement(Probe, { dark: false, onStyle: () => {} }))
    expect(seenSignal?.aborted).toBe(false)
    unmount()
    expect(seenSignal?.aborted).toBe(true)
  })

  it('fetch valid dicache di scope modul sehingga mount berikutnya tidak fetch ulang', async () => {
    const fetchMock = jest.fn(async () => new Response(JSON.stringify(VALID_STYLE), { status: 200 }))
    globalThis.fetch = fetchMock as typeof fetch

    let first: StyleSpecification | null = null
    const view1 = render(createElement(Probe, { dark: false, onStyle: (s) => { first = s } }))
    await waitFor(() => expect(first?.layers.some((l) => l.id === 'building')).toBe(true))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    view1.unmount()

    let second: StyleSpecification | null = null
    render(createElement(Probe, { dark: true, onStyle: (s) => { second = s } }))
    expect(second?.layers.some((l) => l.id === 'building')).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

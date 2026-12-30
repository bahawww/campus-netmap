/** @jest-environment @happy-dom/jest-environment */
// useWarnIds feeds Digital twin, topology, and the device panel. A /api/status poll
// always writes a new `devices` object because RTT changes. Warning state must
// stay put unless up/down or the RTT-warn set actually changes.
import { stubGlobal } from './helpers/jestCompat'
import { act, cleanup, render, screen } from '@testing-library/react'
import type { DeviceProps } from '../src/types'

stubGlobal('fetch', jest.fn(() => Promise.resolve(new Response(null, { status: 401 }))))

const { useLive } = require('../src/live')
const { useMetrics } = require('../src/metrics/client')
const { useReplay } = require('../src/live')
const { useWarnIds } = require('../src/components/twinWarn')
const { WARN_LATENCY_MS } = require('../src/telemetry')

const dev = (id: string): Pick<DeviceProps, 'id' | 'status' | 'sim'> => ({ id, status: 'up' })
const DEVS = [dev('ap-ok'), dev('ap-slow'), dev('sw-down')]

let renders = 0
function Probe() {
  const ids = useWarnIds(DEVS)
  renders++
  return <div data-testid="warn">{[...ids].sort().join(',')}</div>
}

const liveOf = (rows: Record<string, { status: 'up' | 'down'; rtt?: number }>) => {
  const now = 1_700_000_000_000
  return Object.fromEntries(Object.entries(rows).map(([id, v]) => [id, { status: v.status, rtt: v.rtt, since: now, last: now }]))
}

beforeEach(() => {
  renders = 0
  useReplay.setState({ on: false, t: null, devices: {} })
  useMetrics.setState({ devices: undefined })
  const devices = liveOf({
    'ap-ok': { status: 'up', rtt: 4 },
    'ap-slow': { status: 'up', rtt: WARN_LATENCY_MS + 5 },
    'sw-down': { status: 'down', rtt: 2 },
  })
  useLive.setState({ enabled: true, ok: true, source: 'server', devices, stable: devices } as never)
})
afterEach(() => cleanup())

describe('useWarnIds', () => {
  it('marks high-RTT up devices as warn and leaves down devices out of the warn set', () => {
    render(<Probe />)
    expect(screen.getByTestId('warn').textContent).toBe('ap-slow')
  })

  it('does not re-render when a poll only changes RTT without crossing the warn threshold', () => {
    render(<Probe />)
    const afterMount = renders
    const next = liveOf({
      'ap-ok': { status: 'up', rtt: 7 },
      'ap-slow': { status: 'up', rtt: WARN_LATENCY_MS + 9 },
      'sw-down': { status: 'down', rtt: 3 },
    })
    act(() => {
      useLive.setState({ devices: next, at: Date.now() } as never)
    })
    expect(screen.getByTestId('warn').textContent).toBe('ap-slow')
    expect(renders).toBe(afterMount)
  })

  it('updates the warn set when RTT crosses the warn threshold', () => {
    render(<Probe />)
    const crossed = liveOf({
      'ap-ok': { status: 'up', rtt: WARN_LATENCY_MS },
      'ap-slow': { status: 'up', rtt: WARN_LATENCY_MS + 1 },
      'sw-down': { status: 'down', rtt: 3 },
    })
    act(() => {
      useLive.setState({ devices: crossed } as never)
    })
    expect(screen.getByTestId('warn').textContent).toBe('ap-ok,ap-slow')
  })
})

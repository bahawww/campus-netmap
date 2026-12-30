/** @jest-environment @happy-dom/jest-environment */
// Topology canvas must ignore metrics poll writes that do not change rendered
// fields (`at`, identical devices/links, throughput). Real health changes still
// update the tree.
import { stubGlobal } from './helpers/jestCompat'
import { Profiler } from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import type { Building, DeviceProps, Devices, Link } from '../src/types'
import type { DeviceMetric, LinkMetric, Summary } from '../src/metrics/types'

jest.mock('../src/shell/phone', () => ({ usePhone: () => true, useMedia: () => false }))

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/digital-twin', search: '?view=topologi', hash: '' })
stubGlobal('fetch', jest.fn(() => Promise.resolve(new Response(null, { status: 401 }))))

const { useLive } = require('../src/live')
const { useAnalysis } = require('../src/analysis')
const { useMapStore } = require('../src/store')
const { useMetrics, refreshMetrics } = require('../src/metrics/client')
const { default: TopologyTree } = require('../src/components/TopologyTree')

const bld = (id: string, name: string): Building => ({ id, name, floors: [{ level: 0, name: 'Lantai 1' }], outline: [], center: [0, 0], zoom: 18 } as unknown as Building)
const dev = (id: string, name: string, type: DeviceProps['type'], building: string): DeviceProps => ({ id, name, type, building, level: 0, status: 'up', ip: `10.0.0.${id.length}`, room: '' })
const lk = (a: string, b: string, kind: Link['kind'] = 'utp'): Link => ({ id: `${a}-${b}`, a, b, kind })

const devices = [dev('core', 'Router Core', 'router', 'gkt'), dev('sw3', 'Switch 3', 'switch', 'gkt'), dev('ap11', 'AP 11', 'ap', 'gkt')]
const data = {
  buildings: [bld('gkt', 'GKT')],
  rooms: { type: 'FeatureCollection', features: [] },
  devices: { type: 'FeatureCollection', features: devices.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: p })) } as unknown as Devices,
  links: [lk('core', 'sw3', 'fiber'), lk('sw3', 'ap11')],
  doors: { type: 'FeatureCollection', features: [] },
}

const metricDev = (id: string, health: DeviceMetric['health'], latencyMs: number | null = 2): DeviceMetric => ({
  id, name: id, ip: '10.0.0.1', type: 'switch', building: 'gkt', level: 0, health, latencyMs, lossPct: health === 'down' ? 100 : 0, score: health === 'warning' ? 0.9 : null,
})
const metricLink = (id: string, a: string, b: string, utilPct: number): LinkMetric => ({
  id, a, b, name: id, utilPct, capacityGbps: 1, note: 'Normal', backbone: true,
})
const summary = (over: Partial<Summary> = {}): Summary => ({
  source: 'dummy', at: 1, pollSec: 30, online: 3, total: 3, offline: 0, latencyMs: 2, latencyDelta: 0, latencyTarget: 20, anomalies: 0, critical: 0, buildings: [], nodes: 3, links: 2, ...over,
})

const liveUp = () => {
  const st = { status: 'up' as const, since: 0, last: 0 }
  return { core: st, sw3: st, ap11: st }
}

function seedMetrics(health: DeviceMetric['health'] = 'online') {
  const rows = [metricDev('core', 'online'), metricDev('sw3', health, health === 'warning' ? 22 : 2), metricDev('ap11', 'online')]
  useMetrics.setState({
    summary: summary(),
    source: 'dummy',
    devices: rows,
    links: [metricLink('core-sw3', 'core', 'sw3', 20), metricLink('sw3-ap11', 'sw3', 'ap11', 10)],
    events: [],
    anomalies: [],
    throughput: {},
    at: 1_000,
    error: undefined,
  })
}

function renderTopo() {
  let commits = 0
  render(
    <Profiler id="topo" onRender={() => { commits++ }}>
      <TopologyTree data={data as never} />
    </Profiler>,
  )
  return {
    get commits() { return commits },
    node: (name: string) => screen.getByRole('button', { name }),
  }
}

beforeEach(() => {
  const live = liveUp()
  useLive.setState({ enabled: true, ok: true, devices: live, stable: live } as never)
  useAnalysis.setState({ hl: null, sim: false, simDevices: [], simLinks: [] })
  useMapStore.setState({ selectedId: null, view: 'topologi' } as never)
  seedMetrics()
})
afterEach(() => cleanup())

describe('Topology metrics poll', () => {
  it('does not rebuild the canvas when a poll only bumps metrics.at', () => {
    const view = renderTopo()
    expect(view.node('Switch 3, Switch, Normal')).toBeTruthy()
    const afterMount = view.commits
    act(() => { useMetrics.setState({ at: 2_000 }) })
    expect(view.commits).toBe(afterMount)
    expect(view.node('Switch 3, Switch, Normal')).toBeTruthy()
  })

  it('does not rebuild the canvas when devices and links are rewritten with the same values', () => {
    const view = renderTopo()
    const afterMount = view.commits
    act(() => {
      const s = useMetrics.getState()
      useMetrics.setState({
        devices: (s.devices ?? []).map((d: DeviceMetric) => ({ ...d })),
        links: (s.links ?? []).map((l: LinkMetric) => ({ ...l })),
        summary: { ...(s.summary as Summary), at: Date.now() },
        at: Date.now(),
        throughput: { '24h': { range: '24h', times: [1], inbound: [1], outbound: [1], unit: 'Gbps', peak: { value: 1, t: 1 } } },
      })
    })
    expect(view.commits).toBe(afterMount)
    expect(view.node('Switch 3, Switch, Normal')).toBeTruthy()
  })

  it('updates the tree when a device health becomes warning', () => {
    const view = renderTopo()
    expect(view.node('Switch 3, Switch, Normal')).toBeTruthy()
    act(() => { seedMetrics('warning') })
    expect(view.node('Switch 3, Switch, Peringatan')).toBeTruthy()
  })
})

describe('refreshMetrics identity', () => {
  it('keeps devices and links references when the poll payload is unchanged', async () => {
    const devicesPayload = [metricDev('core', 'online'), metricDev('sw3', 'online'), metricDev('ap11', 'online')]
    const linksPayload = [metricLink('core-sw3', 'core', 'sw3', 20)]
    const body = (path: string) => {
      if (path.startsWith('summary')) return summary({ at: Date.now() })
      if (path.startsWith('devices')) return devicesPayload.map((d) => ({ ...d }))
      if (path.startsWith('links')) return linksPayload.map((l) => ({ ...l }))
      if (path.startsWith('events')) return []
      if (path.startsWith('anomalies')) return []
      if (path.startsWith('throughput')) return { range: '24h', times: [1], inbound: [0.4], outbound: [0.2], unit: 'Gbps', peak: { value: 0.4, t: 1 } }
      return {}
    }
    stubGlobal('fetch', jest.fn(async (url: string) => {
      const path = String(url).replace(/^.*\/api\/twin\//, '')
      return { ok: true, status: 200, headers: new Headers(), json: async () => body(path) }
    }))
    await refreshMetrics()
    const first = useMetrics.getState()
    const devicesRef = first.devices
    const linksRef = first.links
    await refreshMetrics()
    const second = useMetrics.getState()
    expect(second.devices).toBe(devicesRef)
    expect(second.links).toBe(linksRef)
    expect(second.at).toBeGreaterThanOrEqual(first.at ?? 0)
  })
})

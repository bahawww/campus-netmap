/** @jest-environment @happy-dom/jest-environment */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { stubGlobal, unstubAllGlobals } from '../helpers/jestCompat'
import type { DeviceDetail as Detail } from '../../src/metrics/types'
import type { DeviceRow } from '../../src/screens/devicesModel'

jest.mock('../../src/components/MapView', () => () => <div data-testid="map-mock" />)
jest.mock('../../src/live', () => ({
  authed: (r: Response) => r,
  fmtAgo: () => '5 mnt',
  history: async () => [],
  useLiveDevices: () => ({ 'sw-down': { status: 'down', since: Date.now() - 300_000, last: Date.now() } }),
}))

const DeviceDetailPane = require('../../src/screens/DeviceDetail').default
const { useMe } = require('../../src/collab')
const { useMetrics } = require('../../src/metrics/client')
const { useDataStore } = require('../../src/dataStore')
const { useAlarms } = require('../../src/alarms')

const DETAIL: Detail = {
  device: {
    id: 'sw-down',
    name: 'SW-Lantai-1',
    ip: '10.0.1.17',
    type: 'switch',
    building: 'b1',
    level: 0,
    health: 'down',
    latencyMs: null,
    lossPct: 100,
    score: null,
    room: 'Ruang Server',
    buildingName: 'Gedung A',
    floorName: 'Lantai 1',
  },
  stats: { cpu: 0, cpuDelta: 0, cpuAvg7d: 12, mem: 0, memDelta: 0, memTotalGb: 4, latency: 0, latencyDelta: 0, baseline: 2, uptimeDays: 0, lastReboot: '-' },
  info: { role: 'Switch distribusi', model: 'CRS328', firmware: '7.14', vlans: '10, 20', uplink: 'R-Core', polling: '30 dtk' },
  anomaly: null,
  ports: { total: 2, rows: [{ name: 'ether1', vlan: '10', status: 'down', utilPct: 0, errors: '0' }] },
  recommendations: [],
}

const DOWN_ROW: DeviceRow = {
  id: 'sw-down',
  name: 'SW-Lantai-1',
  type: 'switch',
  model: 'CRS328',
  ip: '10.0.1.17',
  building: 'b1',
  level: 0,
  buildingName: 'Gedung A',
  floorName: 'Lantai 1',
  room: 'Ruang Server',
  st: 'down',
  tone: 'down',
  since: Date.now() - 300_000,
  cutCount: 2,
  cutAp: true,
  latencyMs: null,
  lossPct: 100,
  score: null,
  warn: false,
  alarm: 'open',
}

const res = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  useMe.setState({ name: 'Admin Test', username: 'admin', role: 'admin' })
  useMetrics.setState({
    at: Date.now(),
    summary: { source: 'dummy', at: Date.now(), pollSec: 30, online: 1, total: 2, offline: 1, latencyMs: 2, latencyDelta: 0, latencyTarget: 15, anomalies: 0, critical: 0, buildings: [], nodes: 2, links: 1 },
  })
  useAlarms.setState({ active: [], ok: true, at: Date.now() })
  useDataStore.setState({
    data: {
      buildings: [{ id: 'b1', name: 'Gedung A', center: [107.6, -6.9], outline: [], zoom: 18, floors: [{ level: 0, name: 'Lantai 1' }] }],
      rooms: { type: 'FeatureCollection', features: [] },
      devices: {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: { id: 'sw-down', name: 'SW-Lantai-1', type: 'switch', building: 'b1', level: 0, ip: '10.0.1.17', status: 'down', room: 'Ruang Server', ports: 24, poeBudgetW: 370 }, geometry: { type: 'Point', coordinates: [107.6, -6.9] } },
          { type: 'Feature', properties: { id: 'ap-1', name: 'AP-Lobby', type: 'ap', building: 'b1', level: 0, ip: '10.0.1.18', status: 'up', room: 'Lobby', poeDrawW: 15 }, geometry: { type: 'Point', coordinates: [107.6001, -6.9] } },
        ],
      },
      links: [{ id: 'l1', a: 'sw-down', b: 'ap-1', kind: 'utp', portA: 'ether1', portB: 'ether1' }],
      doors: { type: 'FeatureCollection', features: [] },
    },
    error: null,
  })
  stubGlobal('fetch', jest.fn(async (url: string) => {
    if (url.includes('/api/twin/devices/')) return res(DETAIL)
    if (url.includes('/api/site')) return res({ librenmsUrlTemplate: 'https://nms.test/dev/{ip}', backupUrlTemplate: 'https://ox.test/node/{name}' })
    return res({})
  }))
})

afterEach(() => {
  cleanup()
  unstubAllGlobals()
})

describe('DeviceDetailPane konsol diagnosis dan panel terpadu', () => {
  it('membuka Konsol diagnosis pada perangkat DOWN, menampilkan copy baru, notice dummy, dan tautan eksternal', async () => {
    const onPage = jest.fn()
    render(<DeviceDetailPane id="sw-down" layout="panel" row={DOWN_ROW} onClose={jest.fn()} onPage={onPage} />)

    const btn = await screen.findByRole('button', { name: 'Konsol' })
    expect((btn as HTMLButtonElement).disabled).toBe(false)
    expect(document.body.textContent).not.toContain('Konsol diagnosis tetap bisa dijalankan')
    expect(document.body.textContent).not.toContain('Konsol SSH')

    fireEvent.click(btn)
    expect(onPage).toHaveBeenCalledWith('konsol')

    expect(screen.getByText('Data telemetri contoh (dummy)')).toBeTruthy()
    expect(screen.getByRole('link', { name: /https:\/\/10\.0\.1\.17/ }).getAttribute('href')).toBe('https://10.0.1.17')
    expect(screen.getByRole('link', { name: /ssh:\/\/10\.0\.1\.17/ }).getAttribute('href')).toBe('ssh://10.0.1.17')
    expect(await screen.findByRole('link', { name: /LibreNMS/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Backup konfigurasi/ })).toBeTruthy()
  })

  it('membuka tab Konsol pada perangkat terputus (CUT) untuk admin', async () => {
    const onPage = jest.fn()
    const cutRow: DeviceRow = { ...DOWN_ROW, tone: 'cut', parentName: 'R-Core' }
    render(<DeviceDetailPane id="sw-down" layout="panel" row={cutRow} onClose={jest.fn()} onPage={onPage} />)

    const btn = await screen.findByRole('button', { name: 'Konsol' })
    expect((btn as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByText('Anggaran daya PoE')).toBeTruthy()
    expect(screen.getByText(/Neighbour \(1\)/)).toBeTruthy()
  })
})

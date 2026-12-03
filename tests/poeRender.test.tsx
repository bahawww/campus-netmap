// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import PortGrid from '../src/components/PortGrid'
import { bomRows } from '../src/report'
import type { Data } from '../src/dataStore'
import type { DeviceProps, Link } from '../src/types'

afterEach(cleanup)

const dev = (id: string, type: DeviceProps['type'], opts: Partial<DeviceProps> = {}): DeviceProps => ({
  id,
  building: 'b1',
  name: id,
  type,
  level: 0,
  ip: '10.0.1.1',
  status: 'up',
  room: 'r1',
  ...opts,
})

describe('PortGrid PoE & BOM laporan', () => {
  it('merender bar PoE di PortGrid dengan default AP 15W, tidak dobel hitung, dan status warn/over', () => {
    const sw = dev('sw1', 'switch', { ports: 8, poeBudgetW: 100 })
    const ap1 = dev('ap1', 'ap') // default 15 W
    const ap2 = dev('ap2', 'ap', { poeDrawW: 75 })
    const links: Link[] = [
      { id: 'l1', a: 'sw1', b: 'ap1', kind: 'utp', portA: 'ether1' },
      { id: 'l2', a: 'sw1', b: 'ap1', kind: 'utp', portA: 'ether2' }, // kabel ganda ke ap1: jangan dobel hitung
      { id: 'l3', a: 'sw1', b: 'ap2', kind: 'fiber', portA: 'sfp1' }, // fiber: tidak memberi daya
    ]
    const names = { sw1: 'Switch 1', ap1: 'AP 1', ap2: 'AP 2' }

    const { rerender } = render(<PortGrid dev={sw} links={links} names={names} devices={[sw, ap1, ap2]} />)
    expect(screen.getByText((_, el) => el?.tagName === 'SMALL' && el.textContent === '15,0 W / 100 W (15 %)')).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: 'Pemakaian PoE' }).getAttribute('aria-valuenow')).toBe('15')

    // Ubah l3 ke utp -> 15 + 75 = 90 W (90%, hampir penuh)
    const linksWarn: Link[] = [links[0], links[1], { ...links[2], kind: 'utp' }]
    rerender(<PortGrid dev={sw} links={linksWarn} names={names} devices={[sw, ap1, ap2]} />)
    expect(screen.getByText(/90,0\sW \/ 100\sW \(90\s%\) · hampir penuh/)).toBeTruthy()

    // Tambah AP 15W -> 105 W (melebihi anggaran)
    const ap3 = dev('ap3', 'ap')
    rerender(<PortGrid dev={sw} links={[...linksWarn, { id: 'l4', a: 'sw1', b: 'ap3', kind: 'utp' }]} names={names} devices={[sw, ap1, ap2, ap3]} />)
    expect(screen.getByText(/105,0\sW \/ 100\sW \(105\s%\) · melebihi anggaran/)).toBeTruthy()
  })

  it('bomRows menghasilkan jumlah dan panjang kabel per jenis untuk laporan', () => {
    const data: Data = {
      buildings: [],
      rooms: { type: 'FeatureCollection', features: [] },
      devices: {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: { type: 'Point', coordinates: [106.8, -6.2] }, properties: dev('d1', 'switch') },
          { type: 'Feature', geometry: { type: 'Point', coordinates: [106.8005, -6.2] }, properties: dev('d2', 'ap') },
        ],
      },
      links: [
        { id: 'l1', a: 'd1', b: 'd2', kind: 'utp' },
        { id: 'l2', a: 'd1', b: 'd2', kind: 'fiber' },
      ],
      doors: { type: 'FeatureCollection', features: [] },
    }
    const rows = bomRows(data)
    expect(rows[0][0]).toBe('UTP')
    expect(rows[0][1]).toBe(1)
    expect(Number(rows[0][2])).toBeGreaterThan(40)
    expect(rows[1][0]).toBe('Fiber')
    expect(rows[1][1]).toBe(1)
    expect(rows[3][0]).toBe('Total Kabel Fisik (UTP + Fiber)')
    expect(rows[3][1]).toBe(2)
    expect(Number(rows[3][2])).toBeCloseTo(Number(rows[0][2]) + Number(rows[1][2]), 0)
  })
})

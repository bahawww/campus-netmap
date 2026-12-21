/** @jest-environment @happy-dom/jest-environment */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import PortGrid from '../../src/components/PortGrid'
import { portUsage } from '../../src/ports'
import type { DeviceProps, Link } from '../../src/types'

afterEach(cleanup)

const dev = (id: string, opts: Partial<DeviceProps> = {}): DeviceProps => ({
  id,
  building: 'b1',
  name: id,
  type: 'switch',
  level: 0,
  ip: '10.0.1.1',
  status: 'up',
  room: 'r1',
  ...opts,
})

describe('PortGrid invariants', () => {
  it('renders 0-indexed ports (eth0, Gi0/0) and opens Port 0 detail', () => {
    const sw = dev('sw0', { ports: 4, portInfo: { '0': { vlan: '10', note: 'mgmt' } } })
    const links: Link[] = [
      { id: 'l0', a: 'sw0', b: 'ap0', kind: 'utp', portA: 'Gi0/0', portB: 'eth0' },
    ]
    render(<PortGrid dev={sw} links={links} names={{ sw0: 'SW0', ap0: 'AP0' }} />)
    const p0 = screen.getByRole('button', { name: /^0/ })
    expect(p0).toBeTruthy()
    fireEvent.click(p0)
    expect(screen.getByText('Port 0')).toBeTruthy()
    expect(screen.getByText(/Gi0\/0 ke AP0/)).toBeTruthy()
    expect(screen.getByText(/VLAN 10, mgmt/)).toBeTruthy()
  })

  it('distinguishes non-conflicting same suffix ports from true duplicates and uses contrast surfaces', () => {
    const sw = dev('sw1', { type: 'switch', ports: 8, poeBudgetW: 100 })
    const ap1 = dev('ap1', { type: 'ap' })
    const ap2 = dev('ap2', { type: 'ap' })
    const links: Link[] = [
      { id: 'l1', a: 'sw1', b: 'ap1', kind: 'utp', portA: 'Gi1/0/1', portB: 'eth0' },
      { id: 'l2', a: 'sw1', b: 'ap2', kind: 'utp', portA: 'Gi2/0/1', portB: 'eth0' },
      { id: 'lw', a: 'sw1', b: 'ap2', kind: 'wireless', portA: 'wlan0' },
    ]
    const { rerender } = render(<PortGrid dev={sw} links={links} names={{ sw1: 'SW1', ap1: 'AP1', ap2: 'AP2' }} devices={[sw, ap1, ap2]} />)

    expect(screen.getByText('2/8 terpakai')).toBeTruthy()
    expect(portUsage(sw, links).used).toBe(2)

    const p1 = screen.getByRole('button', { name: '1' })
    fireEvent.click(p1)
    const detail = screen.getByText('Port 1').closest('div')!.parentElement!
    expect(detail.className).toContain('bg-surface-subtle')
    expect(detail.className).toContain('border-line')
    expect(detail.textContent).toContain('Gi1/0/1 ke AP1')
    expect(detail.textContent).toContain('Gi2/0/1 ke AP2')
    expect(detail.textContent).not.toContain('bentrok')

    const poeTrack = screen.getByRole('progressbar', { name: 'Pemakaian PoE' })
    expect(poeTrack.className).toContain('bg-meter-track')

    // True conflict: identical normalized labels
    const dupLinks: Link[] = [
      { id: 'd1', a: 'sw1', b: 'ap1', kind: 'utp', portA: 'Gi1/0/1', portB: 'eth0' },
      { id: 'd2', a: 'sw1', b: 'ap2', kind: 'utp', portA: ' gi1/0/1 ', portB: 'eth0' },
    ]
    rerender(<PortGrid dev={sw} links={dupLinks} names={{ sw1: 'SW1', ap1: 'AP1', ap2: 'AP2' }} devices={[sw, ap1, ap2]} />)
    expect(detail.textContent).toContain('bentrok')
  })

  it('caps visual tiles at 96 and puts outlier high port numbers into overflow pills', () => {
    const sw = dev('sw-big', { ports: 8 })
    const links: Link[] = [
      { id: 'l1', a: 'sw-big', b: 'ap1', kind: 'utp', portA: 'ether1' },
      { id: 'l9999', a: 'sw-big', b: 'ap2', kind: 'utp', portA: 'ether9999' },
    ]
    const { rerender } = render(<PortGrid dev={sw} links={links} names={{ 'sw-big': 'SW', ap1: 'AP1', ap2: 'AP2' }} />)
    expect(screen.queryByRole('button', { name: '999' })).toBeNull()
    const outlierBtn = screen.getByRole('button', { name: '9999' })
    fireEvent.click(outlierBtn)
    expect(screen.getByText('Port 9999')).toBeTruthy()
    expect(screen.getByText(/ether9999 ke AP2/)).toBeTruthy()

    rerender(<PortGrid dev={dev('sw-huge', { ports: 140 })} links={[]} names={{ 'sw-huge': 'SW Huge' }} />)
    expect(screen.queryByRole('button', { name: '1' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '96' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '97' })).toBeNull()
    expect(screen.getByText('+44 port tersembunyi')).toBeTruthy()
  })

  it('resets selected port when dev.id changes and treats ports <= 0 as unset', () => {
    const a = dev('sw-a', { ports: 4 })
    const b = dev('sw-b', { ports: 0 })
    const links: Link[] = [{ id: 'l1', a: 'sw-b', b: 'ap1', kind: 'utp', portA: 'ether1' }]
    const { rerender } = render(<PortGrid dev={a} links={[]} names={{ 'sw-a': 'A' }} />)
    fireEvent.click(screen.getByRole('button', { name: '2' }))
    expect(screen.getByText('Port 2')).toBeTruthy()

    rerender(<PortGrid dev={b} links={links} names={{ 'sw-b': 'B', ap1: 'AP1' }} />)
    expect(screen.queryByText('Port 2')).toBeNull()
    expect(screen.getByText('1 terpakai, jumlah port belum diisi')).toBeTruthy()
  })
})

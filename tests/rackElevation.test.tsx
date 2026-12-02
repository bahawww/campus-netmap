// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RackElevation from '../src/components/RackElevation'
import type { DeviceProps, Link } from '../src/types'

afterEach(cleanup)

const dev = (over: Partial<DeviceProps> & { id: string; name: string }): DeviceProps => ({
  building: 'b1',
  level: 0,
  type: 'switch',
  ip: '10.0.1.1',
  status: 'up',
  room: 'Ruang server',
  rack: 'MDF-A',
  ...over,
})

describe('RackElevation (happy-dom)', () => {
  it('merender grid 1U–42U, LED live, port terpakai, seleksi, dan pindah sisi depan/belakang', () => {
    const sw1 = dev({ id: 'd1', name: 'SW-Core-1', uPos: 40, uHeight: 2, ports: 24, status: 'up', sim: true })
    const rtr = dev({ id: 'd2', name: 'RTR-Border', type: 'router', uPos: 38, uHeight: 1, ports: 8, status: 'down', sim: true })
    const pdu = dev({ id: 'd3', name: 'SRV-Rear', type: 'server', uPos: 10, uHeight: 2, rackFace: 'rear', status: 'up', sim: true })
    const unplaced = dev({ id: 'd4', name: 'SW-Cadangan', status: 'up', sim: true })
    const links: Link[] = [
      { id: 'l1', a: 'd1', b: 'd2', kind: 'fiber', portA: 'sfp1', portB: 'sfp1' },
      { id: 'l2', a: 'd1', b: 'd3', kind: 'utp', portA: 'ether2', portB: 'eth0' },
    ]
    const onSelect = vi.fn()

    render(
      <RackElevation
        building="b1"
        rack="MDF-A"
        devices={[sw1, rtr, pdu, unplaced]}
        links={links}
        selectedId="d1"
        onSelect={onSelect}
        live={{}}
      />,
    )

    expect(screen.getByText('Rak MDF-A')).toBeTruthy()
    expect(screen.getByText('42U')).toBeTruthy()
    expect(screen.getByText('1U')).toBeTruthy()

    // Perangkat sisi depan tampil, sisi belakang belum
    const btn1 = screen.getByRole('button', { name: /SW-Core-1/ })
    const btn2 = screen.getByRole('button', { name: /RTR-Border/ })
    expect(btn1.getAttribute('aria-current')).toBe('true')
    expect(btn1.textContent).toContain('2/24p')
    expect(btn1.textContent).toContain('40–41U')
    expect(btn1.querySelector('[data-led="up"]')).toBeTruthy()
    expect(btn2.querySelector('[data-led="down"]')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /SRV-Rear/ })).toBeNull()

    // Perangkat tanpa uPos tampil di daftar belum ditempatkan
    expect(screen.getByText(/Belum ditempatkan di U/)).toBeTruthy()
    expect(screen.getByText('SW-Cadangan')).toBeTruthy()

    // Klik perangkat memanggil onSelect
    fireEvent.click(btn2)
    expect(onSelect).toHaveBeenCalledWith(rtr)

    // Pindah ke sisi belakang
    fireEvent.click(screen.getByRole('radio', { name: /Belakang \(1\)/ }))
    const rearBtn = screen.getByRole('button', { name: /SRV-Rear/ })
    expect(rearBtn).toBeTruthy()
    fireEvent.click(rearBtn)
    expect(onSelect).toHaveBeenCalledWith(pdu)
  })

  it('menampilkan peringatan tumpang-tindih U dan kelebihan tinggi 42U, dan kedua perangkat tetap dapat diklik', () => {
    const a = dev({ id: 'a', name: 'SW-A', uPos: 20, uHeight: 2, sim: true })
    const b = dev({ id: 'b', name: 'SW-B', uPos: 21, uHeight: 2, sim: true })
    const hi = dev({ id: 'c', name: 'SRV-Tinggi', type: 'server', uPos: 42, uHeight: 2, sim: true })
    const onSelect = vi.fn()

    render(
      <RackElevation
        building="b1"
        rack="MDF-A"
        devices={[a, b, hi]}
        links={[]}
        onSelect={onSelect}
        live={{}}
      />,
    )

    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('Tumpang-tindih')
    expect(alert.textContent).toContain('21U')
    expect(alert.textContent).toContain('Melebihi 42U')
    expect(alert.textContent).toContain('SRV-Tinggi')

    fireEvent.click(screen.getByRole('button', { name: /SW-A/ }))
    fireEvent.click(screen.getByRole('button', { name: /SW-B/ }))
    expect(onSelect).toHaveBeenCalledWith(a)
    expect(onSelect).toHaveBeenCalledWith(b)
  })
})

/** @jest-environment @happy-dom/jest-environment */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { TwinBreadcrumb } from '../src/components/twin/TwinBreadcrumb'
import { CampusBuildingCard, type CampusBuildingCardProps } from '../src/components/twin/CampusBuildingCard'
import { TwinHint, TwinLegend } from '../src/components/twin/TwinLegend'
import { ToneDot } from '../src/components/twin/ToneDot'
import type { Crumb } from '../src/twinLevel'

afterEach(cleanup)

describe('TwinBreadcrumb', () => {
  const crumbs: Crumb[] = [
    { label: 'Kampus Polines', target: 'kampus', current: false },
    { label: 'LTT', target: 'gedung', current: false },
    { label: 'Lantai 1', target: 'lantai', current: true },
  ]
  it('crumb non-aktif memanggil onNavigate dengan target, crumb aktif bukan tombol', () => {
    const onNavigate = jest.fn()
    render(<TwinBreadcrumb crumbs={crumbs} onNavigate={onNavigate} />)
    const nav = screen.getByRole('navigation', { name: 'Lokasi peta' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Kampus Polines' }))
    fireEvent.click(within(nav).getByRole('button', { name: 'LTT' }))
    expect(onNavigate.mock.calls).toEqual([['kampus'], ['gedung']])
    expect(within(nav).queryByRole('button', { name: 'Lantai 1' })).toBeNull()
    const cur = within(nav).getByText('Lantai 1')
    expect(cur.getAttribute('aria-current')).toBe('location')
    expect(cur.closest('button')).toBeNull()
  })
})

describe('CampusBuildingCard', () => {
  const base = (over: Partial<CampusBuildingCardProps> = {}): CampusBuildingCardProps => ({
    code: 'SB',
    floors: [
      { level: 2, name: 'Lantai 3', text: 'Switch 3 mati', tone: 'down' },
      { level: 1, name: 'Lantai 2', text: '4 AP terputus', tone: 'offline' },
      { level: 0, name: 'Lantai 1', text: 'Normal', tone: 'ok' },
    ],
    devices: 12,
    alarms: 2,
    headline: { tone: 'down', word: 'Mati', text: 'Switch 3 sejak 14.27' },
    stats: [{ label: 'AP terputus', value: '4' }, { label: 'Klien tanpa Wi-Fi', value: '96' }],
    variant: 'panel',
    onEnter: jest.fn(),
    onOpenAlarm: jest.fn(),
    onClose: jest.fn(),
    onFloor: jest.fn(),
    ...over,
  })
  it('menampilkan ringkasan dan memanggil handler', () => {
    const p = base()
    render(<CampusBuildingCard {...p} />)
    const card = screen.getByRole('region', { name: 'Status gedung SB' })
    expect(card.textContent).toContain('3 lantai, 12 perangkat, 2 alarm terbuka')
    expect(card.textContent).toContain('Switch 3 sejak 14.27')
    expect(card.textContent).toContain('Klien tanpa Wi-Fi')
    fireEvent.click(within(card).getByRole('button', { name: 'Masuk gedung' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Tutup' }))
    fireEvent.click(within(card).getByRole('button', { name: /Lantai 2/ }))
    fireEvent.click(within(card).getByRole('button', { name: 'Buka alarm' }))
    expect(p.onEnter).toHaveBeenCalledTimes(1)
    expect(p.onClose).toHaveBeenCalledTimes(1)
    expect(p.onFloor).toHaveBeenCalledWith(1)
    expect(p.onOpenAlarm).toHaveBeenCalledTimes(1)
    expect(card.querySelector('[data-tone="offline"]')).not.toBeNull()
  })
  it('menyembunyikan Buka alarm bila alarm 0 atau tanpa handler', () => {
    const { rerender } = render(<CampusBuildingCard {...base({ alarms: 0 })} />)
    expect(screen.queryByRole('button', { name: 'Buka alarm' })).toBeNull()
    rerender(<CampusBuildingCard {...base({ onOpenAlarm: undefined, variant: 'sheet' })} />)
    expect(screen.queryByRole('button', { name: 'Buka alarm' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Masuk gedung' })).toBeTruthy()
  })
  it('ponsel: lantai jadi satu baris nomor, tanpa petunjuk Esc', () => {
    const p = base({ variant: 'sheet', floors: [{ level: 7, name: 'Lantai 8', text: '6 perangkat mati', tone: 'down', count: 6 }] })
    render(<CampusBuildingCard {...p} />)
    const chip = screen.getByRole('button', { name: 'Lantai 8: 6 perangkat mati' })
    expect(chip.textContent).toBe('86 mati')
    fireEvent.click(chip)
    expect(p.onFloor).toHaveBeenCalledWith(7)
    expect(screen.queryByText('Esc')).toBeNull()
  })
})

describe('TwinLegend dan TwinHint', () => {
  it('Terputus selalu tampil, item klien hanya di gedung', () => {
    const { rerender } = render(<TwinLegend level="kampus" showClients showLinks />)
    const legend = () => screen.getByRole('group', { name: 'Legenda peta' })
    expect(legend().textContent).toContain('Terputus')
    expect(legend().textContent).toContain('Fiber')
    expect(legend().textContent).toContain('Tautan terganggu')
    expect(legend().textContent).not.toContain('klien terhubung')
    rerender(<TwinLegend level="gedung" showClients />)
    expect(legend().textContent).toContain('Terputus')
    expect(legend().textContent).toContain('angka = klien terhubung')
    expect(legend().textContent).not.toContain('Fiber')
    rerender(<TwinLegend level="gedung" showClients={false} />)
    expect(legend().textContent).not.toContain('klien terhubung')
  })
  it('petunjuk per level', () => {
    const { rerender } = render(<TwinHint level="kampus" />)
    expect(screen.getByRole('note').textContent).toContain('klik dua kali untuk masuk')
    rerender(<TwinHint level="gedung" />)
    expect(screen.getByRole('note').textContent).toContain('naik ke Kampus')
    expect(screen.getByRole('img', { name: 'Escape' })).toBeTruthy()
  })
  it('ToneDot offline memakai cincin putus-putus', () => {
    const { container } = render(<ToneDot tone="offline" />)
    expect(container.firstElementChild?.className).toContain('border-dashed')
  })
})

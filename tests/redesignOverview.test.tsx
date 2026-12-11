// @vitest-environment happy-dom
// Redesign 2026-12 Ringkasan: kalimat temuan, insiden Kritis teratas, banner, dan KpiStrip 5 angka.
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
const { findingSentence } = await import('../src/overview')
const { topCritical, countCritical } = await import('../src/incidents')
const { CriticalBanner, OverviewKpis } = await import('../src/pages/Overview')
const { useAlarms } = await import('../src/alarms')
type Alarm = import('../src/alarms').Alarm

const alarm = (over: Partial<Alarm> = {}): Alarm => ({ id: 7, device: 'sw1', name: 'SW-1', kind: 'down', opened: 1_000, state: 'open', ack_by: null, ack_at: null, resolved_at: null, note: null, suppressed: 0, parent: null, escalations: 0, ...over })

afterEach(() => {
  cleanup()
  useAlarms.setState({ active: [], ok: false, at: 0 })
})

describe('findingSentence', () => {
  it('gedung mati disebut lebih dulu, lalu jumlah insiden dan yang kritis', () => {
    const s = findingSentence([{ name: 'A', state: 'warn' }, { name: 'B', state: 'down' }, { name: 'C', state: 'up' }], 8, 1)
    expect(s).toBe('2 gedung bermasalah: B dan A. 8 insiden terbuka, 1 kritis.')
  })
  it('lebih dari tiga gedung diringkas dengan "lainnya"', () => {
    const b = ['A', 'B', 'C', 'D', 'E'].map((name) => ({ name, state: 'down' as const }))
    expect(findingSentence(b, 0, 0)).toMatch(/^5 gedung bermasalah: A, B, C,? dan 2 lainnya\. Tidak ada insiden terbuka\.$/)
  })
  it('semua normal dan peta kosong', () => {
    expect(findingSentence([{ name: 'A', state: 'up' }], 2, 0)).toBe('Semua gedung normal. 2 insiden terbuka.')
    expect(findingSentence([], 0, 0)).toBe('Belum ada gedung di peta. Tidak ada insiden terbuka.')
  })
})

describe('insiden Kritis', () => {
  it('tidak ada insiden Kritis: null dan 0', () => {
    const list = [alarm({ id: 1, kind: 'flap' }), alarm({ id: 2 })]
    expect(topCritical(list)).toBeNull()
    expect(countCritical(list)).toBe(0)
  })
  it('memilih akar dengan perangkat terdampak terbanyak; sisanya dihitung', () => {
    const list = [
      alarm({ id: 1, name: 'Core', opened: 5_000 }), alarm({ id: 11, parent: 1 }), alarm({ id: 12, parent: 1 }),
      alarm({ id: 2, name: 'Dist', opened: 1_000 }), alarm({ id: 21, parent: 2 }),
    ]
    const top = topCritical(list)
    expect(top?.alarm.id).toBe(1)
    expect(top?.impacted).toBe(2)
    expect(top?.more).toBe(1)
    expect(countCritical(list)).toBe(2)
  })
  it('alarm yang sudah diakui tidak memicu banner', () => {
    expect(topCritical([alarm({ id: 1, state: 'ack', escalations: 1 })])).toBeNull()
  })
})

describe('Ringkasan: banner dan KPI', () => {
  it('banner muncul dengan nama, durasi, dan tautan ke detail alarm', () => {
    useAlarms.setState({ active: [alarm({ id: 3, name: 'Core-A', escalations: 1, opened: 0 })], ok: true, at: 25 * 60_000 })
    render(<CriticalBanner />)
    const link = screen.getByRole('link')
    expect(link.getAttribute('href')).toBe('/alarm/3')
    expect(document.body.textContent).toContain('Core-A mati')
  })
  it('banner tidak dirender tanpa insiden Kritis', () => {
    useAlarms.setState({ active: [alarm({ kind: 'flap' })], ok: true, at: 1 })
    const { container } = render(<CriticalBanner />)
    expect(container.textContent).toBe('')
  })
  it('lima KPI sesuai spesifikasi, masing-masing bertautan ke halamannya', () => {
    useAlarms.setState({ active: [alarm({ id: 1, escalations: 1 }), alarm({ id: 2, kind: 'flap' })], ok: true, at: 1 })
    render(<OverviewKpis />)
    for (const l of ['Perangkat terhubung', 'Insiden terbuka', 'Uptime 30 hari', 'Anomali 7 hari', 'Latensi rata-rata']) expect(screen.getAllByText(l).length).toBeGreaterThan(0)
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    for (const h of ['/perangkat', '/alarm', '/laporan', '/anomali', '/pemantauan']) expect(hrefs).toContain(h)
    expect(document.body.textContent).toContain('1 kritis')
  })
})

// @vitest-environment happy-dom
// Redesign 2026-12: komponen bersama (StatusLabel, SeverityBadge, StateTimeline, FilterChips, KpiStrip, IncidentBanner) dan skala keparahan.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StatusLabel, statusKind } from '../src/components/StatusLabel'
import { SeverityBadge } from '../src/components/SeverityBadge'
import { StateTimeline, normalizeSpans } from '../src/components/StateTimeline'
import { FilterChips } from '../src/components/FilterChips'
import { KpiStrip } from '../src/formwork/KpiStrip'
import { IncidentBanner } from '../src/components/IncidentBanner'
import { alarmSeverity, severities, SEVERITY_LABEL } from '../src/severity'

afterEach(cleanup)

describe('StatusLabel', () => {
  it('teks Indonesia dan bentuk titik berbeda per status', () => {
    const { container } = render(<><StatusLabel status="up" /><StatusLabel status="warning" /><StatusLabel status="down" /><StatusLabel status="unknown" /></>)
    expect(container.textContent).toBe('NormalPeringatanMatiTidak diketahui')
    const shapes = [...container.querySelectorAll('[data-status]')].map((el) => el.className)
    expect(new Set(shapes).size).toBe(4)
  })
  it('statusKind menormalkan status mentah', () => {
    expect(statusKind('online')).toBe('up')
    expect(statusKind('down')).toBe('down')
    expect(statusKind('anomaly')).toBe('warning')
    expect(statusKind(undefined)).toBe('unknown')
    expect(statusKind('none')).toBe('unknown')
  })
})

describe('Skala keparahan', () => {
  const base = { id: 1, state: 'open' as const, suppressed: 0, parent: null, escalations: 0 }
  it('mati dengan dampak = Kritis, mati sendiri = Tinggi, naik turun = Sedang, latensi = Rendah', () => {
    expect(alarmSeverity({ ...base, kind: 'down' }, 2)).toBe('krit')
    expect(alarmSeverity({ ...base, kind: 'down', escalations: 1 })).toBe('krit')
    expect(alarmSeverity({ ...base, kind: 'down' })).toBe('tinggi')
    expect(alarmSeverity({ ...base, kind: 'down', parent: 9 }, 3)).toBe('tinggi')
    expect(alarmSeverity({ ...base, kind: 'flap' })).toBe('sedang')
    expect(alarmSeverity({ ...base, kind: 'latency' })).toBe('rendah')
  })
  it('severities memakai jumlah anak dari daftar yang sama', () => {
    const list = [{ ...base, kind: 'down' }, { ...base, id: 2, kind: 'down', parent: 1 }]
    const m = severities(list)
    expect(m.get(1)).toBe('krit')
    expect(m.get(2)).toBe('tinggi')
  })
  it('SeverityBadge: label dan definisi di title', () => {
    render(<SeverityBadge severity="krit" />)
    const el = screen.getByText(SEVERITY_LABEL.krit)
    expect(el.getAttribute('title')).toMatch(/^Kritis: /)
  })
})

describe('StateTimeline', () => {
  it('celah diisi state gap, potongan bertumpuk: yang parah menang, digabung bila sama', () => {
    const out = normalizeSpans([{ state: 'down', start: 10, end: 20 }, { state: 'warning', start: 15, end: 30 }], 0, 40, 'up')
    expect(out).toEqual([
      { state: 'up', start: 0, end: 10 },
      { state: 'down', start: 10, end: 20 },
      { state: 'warning', start: 20, end: 30 },
      { state: 'up', start: 30, end: 40 },
    ])
  })
  it('role img dengan label keadaan sekarang', () => {
    render(<StateTimeline spans={[{ state: 'down', start: 50, end: 100 }]} from={0} to={100} gap="up" />)
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Status 24 jam, sekarang mati')
  })
  it('jendela kosong tidak melempar', () => {
    expect(normalizeSpans([], 10, 10)).toEqual([])
  })
})

describe('FilterChips', () => {
  it('aria-pressed pada chip aktif dan onChange', () => {
    const on = vi.fn()
    render(<FilterChips label="Saring" value="a" onChange={on} options={[{ value: 'a', label: 'Semua', count: 3 }, { value: 'b', label: 'Mati', count: 1 }]} />)
    expect(screen.getByRole('button', { name: 'Semua 3' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Mati 1' }))
    expect(on).toHaveBeenCalledWith('b')
  })
})

describe('KpiStrip', () => {
  it('nilai null = skeleton memuat, bukan 0', () => {
    render(<KpiStrip label="KPI" items={[{ id: 'a', label: 'Insiden terbuka', value: null }, { id: 'b', label: 'Klien', value: '12', href: '/x' }]} />)
    expect(screen.getByRole('status', { name: 'Memuat Insiden terbuka' })).toBeTruthy()
    expect(screen.queryByText('0')).toBeNull()
    expect(screen.getByRole('link').getAttribute('href')).toBe('/x')
  })
})

describe('IncidentBanner', () => {
  it('role alert, kalimat mulai dan dampak, tombol Buka insiden', () => {
    render(<IncidentBanner title="Router inti mati" since="12 menit" impacted={4} href="/alarm/1" />)
    const el = screen.getByRole('alert')
    expect(el.textContent).toContain('Mulai 12 menit lalu. 4 perangkat lain ikut terdampak.')
    expect(screen.getByRole('link', { name: 'Buka insiden' }).getAttribute('href')).toBe('/alarm/1')
  })
})

// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Badge, EmptyState, Notice, Skeleton, StatusDot } from '../../src/ui/index'

afterEach(cleanup)

describe('Badge', () => {
  it('netral bawaan', () => {
    render(<Badge label="Baca saja" />)
    const b = screen.getByText('Baca saja')
    expect(b.className).toContain('bg-badge-neutral-bg')
    expect(b.className).toContain('rounded-pill')
  })
  it.each([
    ['info', 'bg-surface-accent'],
    ['success', 'bg-surface-success'],
    ['warning', 'bg-surface-warning'],
    ['error', 'bg-surface-error'],
  ] as const)('variant %s', (variant, cls) => {
    render(<Badge label="x" variant={variant} />)
    expect(screen.getByText('x').className).toContain(cls)
  })
})

describe('StatusDot', () => {
  it.each([
    ['success', 'bg-status-normal'],
    ['error', 'bg-status-down'],
    ['warning', 'bg-status-warning'],
    ['neutral', 'bg-status-unknown'],
  ] as const)('variant %s', (variant, cls) => {
    render(<StatusDot variant={variant} label={`s-${variant}`} />)
    const d = screen.getByRole('img', { name: `s-${variant}` })
    expect(d.className).toContain(cls)
    expect(d.className).toContain('rounded-pill')
  })
})

describe('Skeleton', () => {
  it('tersembunyi dari pembaca layar; ukuran dan radius dari prop', () => {
    const { container } = render(<Skeleton width="67%" height={16} radius={0} />)
    const s = container.firstElementChild as HTMLElement
    expect(s.getAttribute('aria-hidden')).toBe('true')
    expect(s.style.width).toBe('67%')
    expect(s.style.height).toBe('16px')
    expect(s.style.borderRadius).toBe('0px')
    expect(s.className).toContain('motion-reduce:animate-none')
    expect(s.className).not.toContain('rounded-ctl')
  })
})

describe('EmptyState', () => {
  it('judul, deskripsi, ikon, aksi; compact lebih rapat', () => {
    const { container, rerender } = render(<EmptyState icon={<svg data-testid="i" />} title="Kosong" description="Tidak ada data" actions={<button>Tambah</button>} />)
    expect(screen.getByText('Kosong')).toBeTruthy()
    expect(screen.getByText('Tidak ada data')).toBeTruthy()
    expect(screen.getByTestId('i')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tambah' })).toBeTruthy()
    expect((container.firstElementChild as HTMLElement).className).toContain('py-12')
    rerender(<EmptyState title="Kosong" isCompact />)
    expect((container.firstElementChild as HTMLElement).className).toContain('py-6')
    expect(screen.queryByRole('heading')).toBeNull()
  })
})

describe('Notice', () => {
  it('error = role alert, lainnya = status', () => {
    const { rerender } = render(<Notice status="error" title="Gagal" />)
    expect(screen.getByRole('alert').textContent).toContain('Gagal')
    rerender(<Notice status="info" title="Info" />)
    expect(screen.getByRole('status').textContent).toContain('Info')
  })
  it('isi netral + garis rambut + radius ubin; hanya ikon berwarna status', () => {
    const { container } = render(<Notice status="warning" title="Awas" description="Detail" action={<button>Coba</button>} />)
    const root = container.firstElementChild as HTMLElement
    for (const c of ['bg-fill-tertiary', 'border-hairline', 'rounded-tile']) expect(root.className).toContain(c)
    expect(container.querySelector('svg')!.getAttribute('class')).toContain('text-status-warning')
    expect(screen.getByText('Awas').className).toContain('font-title')
    expect(screen.getByText('Detail').className).toContain('text-muted')
    expect(screen.getByRole('button', { name: 'Coba' })).toBeTruthy()
  })
})

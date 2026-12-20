/** @jest-environment @happy-dom/jest-environment */
import { cleanup, render, screen } from '@testing-library/react'
import { Badge, EmptyState, Kbd, Notice, ProgressBar, Skeleton, StatusDot } from '../../src/ui/index'

afterEach(cleanup)

describe('Badge', () => {
  it('netral bawaan: isian abu, kapsul md 20, title = label', () => {
    render(<Badge label="Baca saja" />)
    const b = screen.getByText('Baca saja').parentElement!
    expect(b.className.split(' ')).toEqual(expect.arrayContaining(['bg-surface-subtle', 'text-fg-muted', 'rounded-pill', 'h-5', 'min-w-5', 'tabular-nums']))
    expect(b.getAttribute('title')).toBe('Baca saja')
  })
  it.each([
    ['crit', 'bg-status-danger-surface', 'text-status-danger'],
    ['warn', 'bg-status-warn-surface', 'text-status-warn'],
    ['ok', 'bg-status-ok-surface', 'text-status-ok'],
    ['ink', 'bg-action', 'text-on-action'],
    ['solid', 'bg-status-danger', 'text-on-danger'],
    ['info', 'bg-surface-selected', 'text-interactive'],
    ['success', 'bg-status-ok-surface', 'text-status-ok'],
    ['warning', 'bg-status-warn-surface', 'text-status-warn'],
    ['error', 'bg-status-danger-surface', 'text-status-danger'],
  ] as const)('variant %s: tint lembut atau isian token B', (variant, bg, fg) => {
    render(<Badge label="x" variant={variant} />)
    const b = screen.getByText('x').parentElement!
    expect(b.className.split(' ')).toEqual(expect.arrayContaining([bg, fg]))
  })
  it('ukuran sm 16; cincin latar saat menempel ikon', () => {
    render(<Badge label="3" variant="solid" size="sm" hasRing />)
    const b = screen.getByText('3').parentElement!
    expect(b.className.split(' ')).toEqual(expect.arrayContaining(['h-4', 'min-w-4', 'text-caption', 'ring-2', 'ring-canvas']))
  })
  it('ikon di kiri label', () => {
    render(<Badge label="Offline" icon={<svg data-testid="i" />} />)
    const b = screen.getByText('Offline').parentElement!
    expect(b.firstElementChild!.querySelector('[data-testid="i"]')).toBeTruthy()
  })
})

describe('StatusDot', () => {
  it.each([
    ['success', 'bg-status-ok-dot'],
    ['error', 'bg-status-danger-dot'],
    ['warning', 'bg-status-warn-dot'],
    ['neutral', 'bg-line-strong'],
    ['info', 'bg-action'],
  ] as const)('variant %s', (variant, cls) => {
    render(<StatusDot variant={variant} label={`s-${variant}`} />)
    const d = screen.getByRole('img', { name: `s-${variant}` })
    expect(d.className).toContain(cls)
    expect(d.className).toContain('rounded-full')
    expect(d.className).toContain('size-2')
  })
  it('disconnected (Terputus): cincin putus-putus abu tanpa isi', () => {
    render(<StatusDot variant="disconnected" label="Terputus" />)
    const d = screen.getByRole('img', { name: 'Terputus' })
    expect(d.className.split(' ')).toEqual(expect.arrayContaining(['size-2', 'rounded-full', 'border', 'border-dashed', 'border-line-strong', 'bg-transparent']))
    expect(d.className).not.toMatch(/\bbg-(?:dot|status)-/)
  })
})

describe('Skeleton', () => {
  it('tersembunyi dari pembaca layar; ukuran dari prop; radius = tangga token (0 none, 2 ctl, bawaan card)', () => {
    const { container, rerender } = render(<Skeleton width="67%" height={16} radius={2} />)
    const s = container.firstElementChild as HTMLElement
    expect(s.getAttribute('aria-hidden')).toBe('true')
    expect(s.style.width).toBe('67%')
    expect(s.style.height).toBe('16px')
    expect(s.className).toContain('rounded-control')
    expect(s.className).toContain('motion-reduce:animate-none')
    rerender(<Skeleton height={8} radius={0} />)
    expect((container.firstElementChild as HTMLElement).className).toContain('rounded-none')
    rerender(<Skeleton height={8} />)
    expect((container.firstElementChild as HTMLElement).className).toContain('rounded-card')
  })
  it('index menunda denyut', () => {
    const { container } = render(<Skeleton height={8} index={2} />)
    expect((container.firstElementChild as HTMLElement).style.animationDelay).toBe('1200ms')
  })
})

describe('Kbd', () => {
  it('satu tombol: cap huruf besar, nama bacaan', () => {
    render(<Kbd keys="j" />)
    expect(screen.getByRole('img', { name: 'J' }).textContent).toBe('J')
  })
  it('kombinasi satu cap (mockup "Ctrl K"); Enter ditulis kata, Esc dinamai Escape', () => {
    const { container, rerender } = render(<Kbd keys="Shift+Enter" />)
    expect(screen.getByRole('img', { name: 'Shift + Enter' })).toBeTruthy()
    expect(Array.from(container.querySelectorAll('kbd')).map((k) => k.textContent)).toEqual(['Shift Enter'])
    rerender(<Kbd keys="Esc" />)
    expect(screen.getByRole('img', { name: 'Escape' })).toBeTruthy()
  })
  it('cap 20, radius 4, garis tegas, teks 11', () => {
    const { container } = render(<Kbd keys="k" />)
    expect(container.querySelector('kbd')!.className.split(' ')).toEqual(expect.arrayContaining(['h-5', 'min-w-5', 'rounded-badge', 'border-line-strong', 'text-caption']))
  })
  it('mod = Ctrl di non-Apple, satu cap "Ctrl K"; "↑↓" tetap satu cap', () => {
    const { container, rerender } = render(<Kbd keys="mod+k" />)
    expect(Array.from(container.querySelectorAll('kbd')).map((k) => k.textContent)).toEqual(['Ctrl K'])
    rerender(<Kbd keys="↑↓" />)
    expect(container.querySelectorAll('kbd')).toHaveLength(1)
  })
  it('tone onInk untuk Tooltip: tinggi 16, tanpa isian', () => {
    const { container } = render(<Kbd keys="k" tone="onInk" />)
    expect(container.querySelector('kbd')!.className.split(' ')).toEqual(expect.arrayContaining(['h-4', 'bg-transparent', 'text-on-action/70']))
  })
})

describe('ProgressBar', () => {
  it('role progressbar, nama dari label, nilai dijepit 0..100', () => {
    const { rerender } = render(<ProgressBar value={60} variant="neutral" label="Utilisasi" isLabelHidden />)
    const p = screen.getByRole('progressbar', { name: 'Utilisasi' })
    expect(p.getAttribute('aria-valuenow')).toBe('60')
    expect(p.getAttribute('aria-valuemin')).toBe('0')
    expect(p.getAttribute('aria-valuemax')).toBe('100')
    expect((p.firstElementChild as HTMLElement).style.transform).toBe('translateX(-40%)')
    rerender(<ProgressBar value={140} label="Utilisasi" />)
    expect(p.getAttribute('aria-valuenow')).toBe('100')
    rerender(<ProgressBar value={-5} label="Utilisasi" />)
    expect(p.getAttribute('aria-valuenow')).toBe('0')
  })
  it.each([
    ['accent', 'bg-action'],
    ['neutral', 'bg-meter-fill'],
    ['warning', 'bg-status-warn'],
    ['error', 'bg-meter-danger'],
  ] as const)('variant %s', (variant, cls) => {
    render(<ProgressBar value={10} variant={variant} label="x" />)
    expect(screen.getByRole('progressbar').firstElementChild!.className).toContain(cls)
  })
})

describe('EmptyState', () => {
  it('judul, deskripsi, ikon, aksi; compact lebih rapat', () => {
    const { container, rerender } = render(<EmptyState icon={<svg data-testid="i" />} title="Kosong" description="Tidak ada data" actions={<button>Tambah</button>} />)
    expect(screen.getByText('Kosong')).toBeTruthy()
    expect(screen.getByText('Tidak ada data')).toBeTruthy()
    expect(screen.getByTestId('i')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tambah' })).toBeTruthy()
    expect((container.firstElementChild as HTMLElement).className).toContain('py-8')
    rerender(<EmptyState title="Kosong" isCompact />)
    expect((container.firstElementChild as HTMLElement).className).toContain('p-4')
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
    for (const c of ['bg-surface-hover', 'border-line', 'rounded-panel']) expect(root.className).toContain(c)
    expect(container.querySelector('svg')!.getAttribute('class')).toContain('text-status-warn')
    expect(screen.getByText('Awas').className).toContain('font-emphasis')
    expect(screen.getByText('Detail').className).toContain('text-fg-muted')
    expect(screen.getByRole('button', { name: 'Coba' })).toBeTruthy()
  })
})

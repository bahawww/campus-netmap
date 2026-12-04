// @vitest-environment happy-dom
// Figur empty state (H2): placeholder berukuran sama tampil dulu, lalu figur lazy menggantikannya; label bahasa Indonesia terbaca sebagai img.
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lucasmarkes/hairline/react', () => {
  const stub = (name: string) => () => <i data-figure={name} />
  return { Router: stub('Router'), Elevator: stub('Elevator'), Query: stub('Query'), Cabinet: stub('Cabinet'), Branches: stub('Branches'), Relay: stub('Relay'), Lockers: stub('Lockers'), Sieve: stub('Sieve'), Hub: stub('Hub'), Plot: stub('Plot') }
})

const { EmptyFigure } = await import('../src/components/EmptyFigure')

afterEach(() => cleanup())

describe('EmptyFigure', () => {
  it.each([
    ['Router', 'Router: antena mengikuti penunjuk'],
    ['Elevator', 'Elevator: lantai ini kosong'],
    ['Query', 'Query: pencarian tanpa hasil'],
    ['Cabinet', 'Cabinet: rak kosong'],
    ['Branches', 'Branches: belum ada versi'],
    ['Relay', 'Relay: pilih alarm'],
    ['Lockers', 'Lockers: pilih pengguna'],
    ['Sieve', 'Sieve: filter tanpa hasil'],
    ['Hub', 'Hub: semua normal'],
    ['Plot', 'Plot: belum ada data'],
  ] as const)('%s tampil sebagai img berlabel setelah lazy dimuat', async (name, label) => {
    const { container } = render(<EmptyFigure name={name} label={label} />)
    expect(screen.getByRole('img', { name: label })).toBeTruthy()
    await waitFor(() => expect(container.querySelector(`[data-figure="${name}"]`)).not.toBeNull())
  })

  it('halaman penuh memakai lebar 200px, panel 160px', () => {
    const { rerender } = render(<EmptyFigure name="Router" label="x" />)
    expect(screen.getByRole('img', { name: 'x' }).className).toContain('w-40')
    rerender(<EmptyFigure name="Router" label="x" page />)
    expect(screen.getByRole('img', { name: 'x' }).className).toContain('w-50')
  })
})

// @vitest-environment happy-dom
// Figur empty state (H2): placeholder berukuran sama tampil dulu, lalu figur lazy menggantikannya; label bahasa Indonesia terbaca sebagai img.
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lucasmarkes/hairline/react', () => {
  const stub = (name: string) => () => <i data-figure={name} />
  return { Router: stub('Router'), Elevator: stub('Elevator'), Query: stub('Query'), Cabinet: stub('Cabinet'), Branches: stub('Branches'), Relay: stub('Relay'), Lockers: stub('Lockers'), Sieve: stub('Sieve'), Hub: stub('Hub'), Plot: stub('Plot'), Drawer: stub('Drawer'), Terrain: stub('Terrain'), Rebuild: stub('Rebuild'), Settle: stub('Settle'), Dish: stub('Dish'), Patch: stub('Patch'), Terminal: stub('Terminal'), Padlock: stub('Padlock'), Plug: stub('Plug'), Phosphor: stub('Phosphor'), Loupe: stub('Loupe') }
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
    ['Drawer', 'Drawer: figur'],
    ['Terrain', 'Terrain: figur'],
    ['Rebuild', 'Rebuild: figur'],
    ['Settle', 'Settle: figur'],
    ['Dish', 'Dish: figur'],
    ['Patch', 'Patch: figur'],
    ['Terminal', 'Terminal: figur'],
    ['Padlock', 'Padlock: figur'],
    ['Plug', 'Plug: figur'],
    ['Phosphor', 'Phosphor: figur'],
    ['Loupe', 'Loupe: figur'],
  ] as const)('%s tampil sebagai img berlabel setelah lazy dimuat', async (name, label) => {
    const { container } = render(<EmptyFigure name={name} label={label} />)
    expect(screen.getByRole('img', { name: label })).toBeTruthy()
    await waitFor(() => expect(container.querySelector(`[data-figure="${name}"]`)).not.toBeNull())
  })

  it('halaman penuh memakai lebar 200px, panel 160px', () => {
    const { rerender } = render(<EmptyFigure name="Router" label="x" />)
    const panel = screen.getByRole('img', { name: 'x' }).className
    rerender(<EmptyFigure name="Router" label="x" page />)
    const page = screen.getByRole('img', { name: 'x' }).className
    expect(page).not.toBe(panel) // lebar berbeda: satu kelas lebar diganti, sisanya sama
    expect(page.split(' ').filter((k) => !panel.split(' ').includes(k))).toHaveLength(1)
  })
})

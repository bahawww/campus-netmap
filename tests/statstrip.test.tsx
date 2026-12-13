// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('recharts', () => ({ Line: () => null, LineChart: () => null, YAxis: () => null }))
const { StatStrip } = await import('../src/formwork/StatStrip')

afterEach(() => cleanup())

// StyleX membuang shorthand border-top/right/bottom: garis tipis harus ditulis longhand, kalau tidak kelasnya hilang diam-diam.
it('StatStrip: garis atas/bawah strip dan garis kanan sel kolom genap benar-benar punya kelas border', () => {
  const items = [0, 1, 2, 3].map((i) => ({ id: String(i), label: `L${i}`, value: String(i) }))
  const { container } = render(<StatStrip items={items} label="Ringkas" />)
  const strip = container.querySelector('section')!
  const cells = [...strip.children].map((e) => e.className.split(' '))
  // strip: grid + 2 kolom + latar + 3 longhand atas + 3 longhand bawah
  expect(strip.className.split(' ').length).toBeGreaterThanOrEqual(10)
  // sel 0 (garis kanan + bawah) punya lebih banyak kelas daripada sel 2 (hanya kanan)
  expect(cells[0].length).toBeGreaterThan(cells[2].length)
  expect(cells[2].length).toBeGreaterThan(cells[3].length)
})

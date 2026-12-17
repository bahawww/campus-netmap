// @vitest-environment happy-dom
// dihapus di Fase 4, pengganti: tidak ada, khusus kompilator StyleX; aturan 7 menjaga src/ui
// Komponen rumah di StyleX: shorthand border* dibuang diam-diam oleh kompilator (garis rambut hilang, tata letak bergeser 1px),
// dan className Tailwind lama tetap jalan di samping xstyle.
import { readFileSync } from 'node:fs'
import { cleanup, render } from '@testing-library/react'
import * as stylex from '@stylexjs/stylex'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lucasmarkes/hairline/react', () => ({ Relay: () => <i data-figure="Relay" /> }))

const { Panel } = await import('../src/components/Panel')
const { TabPanel } = await import('../src/components/TabPanel')
const { ListSkeleton } = await import('../src/components/SplitPane')

afterEach(() => cleanup())

const FILES = ['Row', 'Panel', 'PageHeader', 'SplitPane', 'TabPanel', 'DataState', 'ErrorState', 'ConfirmAction', 'EmptyFigure', 'Skeletons']

describe('komponen rumah: StyleX', () => {
  it.each(FILES)('%s tidak memakai shorthand border/borderTop/Right/Bottom/Left (dibuang kompilator)', (f) => {
    const src = readFileSync(`src/components/${f}.tsx`, 'utf8')
    expect(src).not.toMatch(/^\s*border(Top|Right|Bottom|Left)?:/m)
  })

  it('kompilator memang membuang shorthand, longhand menghasilkan kelas', () => {
    const s = stylex.create({ short: { borderBottom: '1px solid red' }, long: { borderBottomWidth: 1 } })
    expect(stylex.props(s.short).className ?? '').toBe('')
    expect(stylex.props(s.long).className).toMatch(/\bnm/)
  })

  it('baris ListSkeleton membawa kelas garis rambut: lebih banyak kelas daripada pembungkus tanpa garis', () => {
    const { container } = render(<ListSkeleton rows={1} label="Memuat" />)
    const row = container.querySelector('[role=status] > div')!
    expect(row.className.split(' ').length).toBeGreaterThanOrEqual(8) // flex, kolom, gap, padding x2 + lebar/gaya/warna garis
  })

  it('className Tailwind lama tetap dipasang bersama kelas StyleX; xstyle ikut', () => {
    const extra = stylex.create({ pad: { paddingTop: 3 } })
    const { container } = render(<Panel title="T" className="legacy-x" xstyle={extra.pad}><i /></Panel>)
    const root = container.firstElementChild!
    expect(root.className).toContain('legacy-x')
    const plain = render(<Panel title="T"><i /></Panel>).container.firstElementChild!
    expect(root.className.split(' ').length).toBe(plain.className.split(' ').length + 2) // legacy-x + kelas xstyle
  })

  it('TabPanel: className lama dan xstyle dua-duanya jalan', () => {
    const extra = stylex.create({ pad: { paddingTop: 3 } })
    const { container } = render(<TabPanel id="a" value="a" className="legacy-y" xstyle={extra.pad}>x</TabPanel>)
    expect(container.firstElementChild!.className).toContain('legacy-y')
    expect(container.firstElementChild!.className.split(' ').length).toBe(2)
  })
})

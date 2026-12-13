// @vitest-environment happy-dom
import * as stylex from '@stylexjs/stylex'
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { Dock, PropRow, TreeRow } from '../src/components/editor/kit'

const x = stylex.create({ mark: { color: 'red' } })

test('TreeRow: aksi hover memakai penanda milik baris, bukan defaultMarker bersama (fokus di leluhur lain tidak boleh memunculkan aksi)', () => {
  render(<TreeRow level={1} label="Baris" actions={<button>aksi</button>} onSelect={() => {}} />)
  const row = screen.getByRole('treeitem')
  expect(row.className).not.toMatch(/x-default-marker/)
})

test('PropRow dan Dock: className lama tetap jalan, xstyle ikut dipasang', () => {
  render(<><PropRow label="A" className="lama-a" xstyle={x.mark}>1</PropRow><Dock label="D" className="lama-d" xstyle={x.mark}>2</Dock></>)
  for (const el of [screen.getByText('A').parentElement!, screen.getByRole('toolbar')]) {
    expect(el.className).toMatch(/lama-[ad]/)
    expect(el.className).toMatch(/\bnm[0-9a-z]{4,}\b/)
  }
})

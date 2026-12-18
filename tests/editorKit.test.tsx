// @vitest-environment happy-dom
import * as stylex from '@stylexjs/stylex'
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { Dock, PropRow, TreeRow } from '../src/components/editor/kit'

const x = stylex.create({ mark: { color: 'red' } })

test('TreeRow: aksi hover memakai penanda milik baris, bukan defaultMarker bersama (fokus di leluhur lain tidak boleh memunculkan aksi)', () => {
  render(<TreeRow level={1} label="Baris" actions={<button>aksi</button>} onSelect={() => {}} />)
  const row = screen.getByRole('treeitem')
  expect(row.className).toContain('group/row')
  expect(screen.getByText('aksi').parentElement!.className).toContain('group-hover/row:flex')
})

test('PropRow dan Dock: className diteruskan; Dock masih menerima xstyle (transisi Fase 4)', () => {
  render(<><PropRow label="A" className="lama-a">1</PropRow><Dock label="D" className="lama-d" xstyle={x.mark}>2</Dock></>)
  for (const el of [screen.getByText('A').parentElement!, screen.getByRole('toolbar')]) expect(el.className).toMatch(/lama-[ad]/)
  expect(screen.getByRole('toolbar').className).toMatch(/\bnm[0-9a-z]{4,}\b/)
})

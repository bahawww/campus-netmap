// @vitest-environment happy-dom
import * as stylex from '@stylexjs/stylex'
import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import HelpPanel from '../src/components/editor/HelpPanel'
import { t } from '../src/styles/ui'

// Regresi gate S8: judul grup pintasan (h3/h4) kehilangan ukuran text-micro saat Tailwind -> StyleX, panel jadi lebih tinggi
test('HelpPanel: semua h3/h4 memakai skala teks micro', () => {
  const { container } = render(<HelpPanel onClose={() => {}} />)
  const micro = (stylex.props(t.micro).className ?? '').split(' ')
  const heads = [...container.querySelectorAll('h3, h4')]
  expect(heads.length).toBeGreaterThan(3)
  for (const h of heads) for (const cls of micro) expect(h.classList.contains(cls)).toBe(true)
})

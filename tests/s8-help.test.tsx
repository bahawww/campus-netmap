// @vitest-environment happy-dom
import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import HelpPanel from '../src/components/editor/HelpPanel'

// Regresi gate S8: judul grup pintasan (h3/h4) kehilangan ukuran text-micro, panel jadi lebih tinggi
test('HelpPanel: semua h3/h4 memakai skala teks micro', () => {
  const { container } = render(<HelpPanel onClose={() => {}} />)
  const heads = [...container.querySelectorAll('h3, h4')]
  expect(heads.length).toBeGreaterThan(3)
  for (const h of heads) expect(h.classList.contains('text-micro')).toBe(true)
})

// Regresi gate S8: kunci pintasan tetap satu baris (nowrap)
test('HelpPanel: <kbd> memakai whitespace-nowrap', () => {
  const { container } = render(<HelpPanel onClose={() => {}} />)
  expect(container.querySelector('kbd')!.classList.contains('whitespace-nowrap')).toBe(true)
})

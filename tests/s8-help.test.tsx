/** @jest-environment @happy-dom/jest-environment */
import { render } from '@testing-library/react'
import HelpPanel from '../src/components/editor/HelpPanel'

// Regresi gate S8: semua heading bagian memakai skala teks caption (12/16) tanpa label sub-grup h4
test('HelpPanel: semua h3 memakai skala teks caption tanpa sub-label h4', () => {
  const { container } = render(<HelpPanel onClose={() => {}} />)
  const heads = [...container.querySelectorAll('h3')]
  expect(heads.length).toBeGreaterThanOrEqual(2)
  for (const h of heads) expect(h.classList.contains('text-caption')).toBe(true)
  expect(container.querySelectorAll('h4')).toHaveLength(0)
})

// Regresi gate S8: kunci pintasan tetap satu baris (nowrap)
test('HelpPanel: <kbd> memakai whitespace-nowrap', () => {
  const { container } = render(<HelpPanel onClose={() => {}} />)
  expect(container.querySelector('kbd')!.classList.contains('whitespace-nowrap')).toBe(true)
})

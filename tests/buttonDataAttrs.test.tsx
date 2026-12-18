/** @jest-environment @happy-dom/jest-environment */
// Regresi: tokens.css menarik tombol ghost di .nm-panel-foot ke tepi isi kartu lewat [data-variant][data-size].
// Button baru (Tailwind) sempat tidak memberi atribut itu, jadi di ponsel tombol kaki Ringkasan bergeser 12 px.
import { cleanup, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Button } from '../src/ui/Button'

afterEach(cleanup)

test('Button memberi data-variant dan data-size (tombol dan tautan)', () => {
  render(<><Button label="Satu" variant="ghost" size="sm" /><Button label="Dua" variant="secondary" size="md" href="/x" /></>)
  const b = screen.getByRole('button', { name: 'Satu' })
  expect(b.getAttribute('data-variant')).toBe('ghost')
  expect(b.getAttribute('data-size')).toBe('sm')
  const a = screen.getByRole('link', { name: 'Dua' })
  expect(a.getAttribute('data-variant')).toBe('secondary')
  expect(a.getAttribute('data-size')).toBe('md')
})

test('aturan .nm-panel-foot di tokens.css masih memakai atribut yang sama', () => {
  const css = readFileSync(join(__dirname, '../src/formwork/tokens.css'), 'utf8')
  expect(css).toMatch(/\.nm-panel-foot > \[data-variant=ghost\]:is\(\[data-size=sm\]/)
})

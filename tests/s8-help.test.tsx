/** @jest-environment @happy-dom/jest-environment */
import { fireEvent, render, screen } from '@testing-library/react'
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

test('HelpPanel: kategori panduan dan pencarian bekerja tanpa scroll panjang', () => {
  render(<HelpPanel onClose={() => {}} />)

  // Beralih ke tab Panduan dan pilih kategori Jaringan
  fireEvent.click(screen.getByRole('radio', { name: 'Panduan' }))
  fireEvent.click(screen.getByRole('radio', { name: /Jaringan/ }))
  expect(screen.getByText('Coverage WiFi')).toBeTruthy()
  expect(screen.queryByText('Seret presisi')).toBeNull()

  // Pencarian lintas pintasan & fitur + keadaan kosong
  const input = screen.getByRole('searchbox')
  fireEvent.change(input, { target: { value: 'tangga' } })
  expect(screen.getAllByText('Tangga').length).toBeGreaterThanOrEqual(2)

  fireEvent.change(input, { target: { value: 'tidak-ada-sama-sekali' } })
  expect(screen.getByText('Tidak ditemukan')).toBeTruthy()
})

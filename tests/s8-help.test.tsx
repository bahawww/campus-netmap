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

test('HelpPanel: kategori panduan, pencarian, dan Esc menutup panel', () => {
  const onClose = jest.fn()
  render(<HelpPanel onClose={onClose} />)

  // Beralih ke tab Panduan: kategori bawaan Dasar, tidak menampilkan semua 39 item sekaligus
  fireEvent.click(screen.getByRole('radio', { name: 'Panduan' }))
  expect(screen.getByText('Gedung, lantai, dan ruangan')).toBeTruthy()
  expect(screen.queryByText('Seret presisi')).toBeNull()
  expect(screen.getByRole('combobox', { name: 'Kategori panduan' })).toBeTruthy()

  // Pencarian lintas pintasan & fitur + keadaan kosong
  const input = screen.getByRole('searchbox')
  fireEvent.change(input, { target: { value: 'tangga' } })
  expect(screen.getAllByText('Tangga').length).toBeGreaterThanOrEqual(2)

  // Esc dari dalam kotak cari tetap menutup panel bantuan
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(1)

  fireEvent.change(input, { target: { value: 'tidak-ada-sama-sekali' } })
  expect(screen.getByText('Tidak ditemukan')).toBeTruthy()
})

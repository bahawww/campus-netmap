// @vitest-environment happy-dom
// dihapus di Fase 4, pengganti: tidak ada, khusus kompilator StyleX; aturan 7 menjaga src/ui
import { readFileSync } from 'node:fs'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { SettingRow } from '../src/account/SettingRow'
import { DeviceStatus } from '../src/components/DeviceStatus'

afterEach(() => cleanup())

it('SettingRow: className sampai ke akar bersama kelas Tailwind sendiri', () => {
  const { container } = render(<SettingRow title="Sandi" className="mt-4">isi</SettingRow>)
  const root = container.firstElementChild!
  expect(root.className).toContain('mt-4')
  expect(root.className).toContain('@container')
})

it('DeviceStatus: className ikut dan label tetap terbaca', () => {
  const { container } = render(<DeviceStatus tone="down" className="ml-2" />)
  expect(container.firstElementChild!.className).toContain('ml-2')
  expect(container.textContent).toBe('Mati')
})

// Tumpukan Toast Astryx bergeser 7px begitu ada rule StyleX `:last-child` untuk padding-bottom (ditangkap gate visual).
it('SettingRow memakai nth-last-1:, bukan last: (pb-0 pada :last-child)', () => {
  const src = readFileSync('src/account/SettingRow.tsx', 'utf8')
  expect(src).toContain('nth-last-1:pb-0')
  expect(src).not.toMatch(/(?<![\w-])last:pb-0/)
})

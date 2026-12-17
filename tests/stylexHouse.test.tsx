// @vitest-environment happy-dom
// dihapus di Fase 4, pengganti: tidak ada, khusus kompilator StyleX; aturan 7 menjaga src/ui
import { readFileSync } from 'node:fs'
import { cleanup, render } from '@testing-library/react'
import * as stylex from '@stylexjs/stylex'
import { afterEach, expect, it } from 'vitest'
import { SettingRow } from '../src/account/SettingRow'
import { DeviceStatus } from '../src/components/DeviceStatus'

afterEach(() => cleanup())

const x = stylex.create({ extra: { opacity: 0.5 } })

it('SettingRow: xstyle dan className sama-sama sampai ke akar (pemanggil lama masih memakai className Tailwind)', () => {
  const { container } = render(<SettingRow title="Sandi" className="mt-4" xstyle={x.extra}>isi</SettingRow>)
  const root = container.firstElementChild!
  expect(root.className).toContain('mt-4')
  expect(root.className.split(' ').length).toBeGreaterThan(3)
})

it('DeviceStatus: className ikut dan label tetap terbaca', () => {
  const { container } = render(<DeviceStatus tone="down" className="ml-2" />)
  expect(container.firstElementChild!.className).toContain('ml-2')
  expect(container.textContent).toBe('Mati')
})

// Tumpukan Toast Astryx bergeser 7px begitu ada rule StyleX `:last-child` untuk padding-bottom (ditangkap gate visual).
it('tidak ada padding-bottom bersyarat :last-child di StyleX app', () => {
  const src = readFileSync('src/account/SettingRow.tsx', 'utf8')
  expect(src).not.toMatch(/paddingBottom:[^\n]*:last-child/)
})

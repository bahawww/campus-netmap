// @vitest-environment happy-dom
// dihapus di Fase 4, pengganti: tidak ada, khusus kompilator StyleX; aturan 7 menjaga src/ui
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

/** @jest-environment @happy-dom/jest-environment */
// Komponen rumah meneruskan className pemanggil ke akar, berdampingan dengan kelas Tailwind sendiri.
import { cleanup, render } from '@testing-library/react'
jest.mock('@lucasmarkes/hairline/react', () => ({ Relay: () => <i data-figure="Relay" /> }))

const { SettingRow } = require('../src/account/SettingRow')
const { DeviceStatus } = require('../src/components/DeviceStatus')
const { Panel } = require('../src/components/Panel')
const { TabPanel } = require('../src/components/TabPanel')
const { ListSkeleton } = require('../src/components/SplitPane')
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

it('baris ListSkeleton membawa kelas garis rambut bawah', () => {
  const { container } = render(<ListSkeleton rows={1} label="Memuat" />)
  const row = container.querySelector('[role=status] > div')!
  expect(row.className.split(' ')).toContain('rule-b')
})

it('Panel: className pemanggil ditambahkan ke kelas akar sendiri', () => {
  const root = render(<Panel title="T" className="legacy-x"><i /></Panel>).container.firstElementChild!
  const plain = render(<Panel title="T"><i /></Panel>).container.firstElementChild!
  expect(root.className.split(' ')).toContain('legacy-x')
  expect(root.className.split(' ').length).toBe(plain.className.split(' ').length + 1)
})

it('TabPanel: className pemanggil sampai ke akar', () => {
  const { container } = render(<TabPanel id="a" value="a" className="legacy-y">x</TabPanel>)
  expect(container.firstElementChild!.className.split(' ')).toContain('legacy-y')
})

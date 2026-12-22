/** @jest-environment @happy-dom/jest-environment */
// Regresi: saat muat awal belum ada alarm kritis, CriticalAlarm dulu memindah fokus ke lonceng. Base UI Tooltip terbuka
// pada fokus, jadi tooltip "Notifikasi" menutupi judul halaman di setiap muat (desktop dan ponsel). Fokus hanya boleh
// pindah ke lonceng setelah alarm kritis terakhir selesai (transisi ada → tidak ada).
import { act, cleanup, render } from '@testing-library/react'
import { useNotifications, type Notif } from '../src/notifications'
import { useMe } from '../src/collab'
import { CriticalAlarm } from '../src/shell/CriticalAlarm'

const frame = () => act(() => new Promise<void>((r) => requestAnimationFrame(() => r())))
const crit: Notif = { id: 1, t: 0, kind: 'alarm', title: 'Router 1 mati', body: null, device: 'r1', alarm_id: 5, read: false, snoozed: null, state: 'open', critical: true, affected: 3, where: null }

function Page() {
  return <><div data-bell><button type="button">Notifikasi</button></div><CriticalAlarm /></>
}

beforeEach(() => { useMe.setState({ role: 'admin' }); useNotifications.setState({ items: [] }) })
afterEach(cleanup)

test('muat awal tanpa alarm kritis: fokus tidak dipindah ke lonceng', async () => {
  render(<Page />)
  await frame(); await frame()
  expect(document.activeElement).toBe(document.body)
})

test('alarm kritis terakhir selesai saat fokus di toast: fokus pindah ke lonceng', async () => {
  useNotifications.setState({ items: [crit] })
  const { getByText } = render(<Page />)
  await frame()
  act(() => document.querySelector<HTMLElement>('[data-critical] button')!.focus())
  act(() => useNotifications.setState({ items: [{ ...crit, state: 'resolved' }] }))
  await frame(); await frame()
  expect(document.activeElement).toBe(getByText('Notifikasi'))
})

test('alarm kritis selesai di tempat lain (fokus tidak di toast): lonceng tidak mendapat fokus', async () => {
  useNotifications.setState({ items: [crit] })
  render(<Page />)
  await frame()
  act(() => useNotifications.setState({ items: [{ ...crit, state: 'resolved' }] }))
  await frame(); await frame()
  expect(document.activeElement).toBe(document.body)
})

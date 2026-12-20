/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
// Notifikasi token B (mockup 18 Des): popover 440 di desktop, halaman penuh di ponsel, toast alarm kritis.
// Perilaku lama tetap: titik/jumlah belum dibaca, tandai dibaca, tautan Lihat semua alarm, Akui, Tunda, kanal.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { NotificationBell } = require('../src/shell/NotificationBell')
const { CriticalAlarm, useCriticalSlot, useCriticalFloat } = require('../src/shell/CriticalAlarm')
const { shortTime, toastTime, channelSummary, focusBell } = require('../src/shell/notifUtil')
const { useNotifications } = require('../src/notifications')
const { useAlarms } = require('../src/alarms')
const { useMe, provider } = require('../src/collab')
const { useEditRail } = require('../src/shell/editRail')
const { useRoute } = require('../src/router')
type Notif = import('../src/notifications').Notif

const NOW = Date.now()
const notif = (p: Partial<Notif> & Pick<Notif, 'id'>): Notif => ({
  t: NOW - 14 * 60_000, kind: 'alarm', title: 'SW-1 mati', body: null, device: 'sw1', alarm_id: p.id, read: false, snoozed: null,
  state: 'open', critical: true, affected: 4, where: 'LTB, Lantai 1', ...p,
})
const ITEMS: Notif[] = [
  notif({ id: 1 }),
  notif({ id: 2, kind: 'system', title: 'SW-3 pulih', body: 'Mati 2 menit', alarm_id: null, state: null, critical: false, affected: 0, where: null }),
  notif({ id: 3, kind: 'system', title: 'SW-9 pulih', body: 'Mati 5 menit', alarm_id: null, state: null, critical: false, affected: 0, where: null, read: true, t: NOW - 3 * 86_400_000 }),
]
const phoneMQ = (on: boolean) => {
  const real = window.matchMedia.bind(window)
  jest.spyOn(window, 'matchMedia').mockImplementation((q: string) => (q === '(max-width: 1023.98px)' ? { ...real(q), matches: on, media: q, addEventListener: () => {}, removeEventListener: () => {} } as MediaQueryList : real(q)))
}

beforeEach(() => {
  // startNotifications mengambil /api/notifications; tes mengisi store sendiri
  // POST cukup 200; GET (poll) tidak pernah selesai supaya isi store tetap milik tes
  stubGlobal('fetch', jest.fn((_u: string, init?: RequestInit) => (init?.method === 'POST' ? Promise.resolve(new Response('{}', { status: 200 })) : new Promise(() => {}))))
  useNotifications.setState({ items: ITEMS.map((n) => ({ ...n })), channels: { quiet: '22-6' } })
  useAlarms.setState({ active: [{ id: 1, device: 'sw1', name: 'SW-1', kind: 'down', opened: NOW, state: 'open', ack_by: null, ack_at: null, resolved_at: null, parent: null }] })
  useMe.setState({ name: 'Bahar', username: 'bahar', role: 'admin' })
  useEditRail.setState({ on: false, phone: false })
})
afterEach(() => { cleanup(); jest.restoreAllMocks(); useRoute.setState({ path: '/' }) })
afterAll(() => provider.disconnect())

describe('waktu ringkas', () => {
  it('menit di bawah satu jam, jam bertitik hari ini, Kemarin', () => {
    const at = new Date(2026, 11, 18, 15, 5).getTime()
    expect(shortTime(at - 30_000, at)).toBe('baru saja')
    expect(shortTime(at - 14 * 60_000, at)).toBe('14 mnt')
    expect(shortTime(new Date(2026, 11, 18, 13, 20).getTime(), at)).toBe('13.20')
    expect(shortTime(new Date(2026, 11, 17, 9, 0).getTime(), at)).toBe('Kemarin')
    expect(toastTime(new Date(2026, 11, 18, 14, 51).getTime(), at)).toBe('14.51, 14 mnt lalu')
  })
  it('ringkasan kanal: jam tenang atau hanya di aplikasi', () => {
    expect(channelSummary({ quiet: '22-6' })).toBe('Tenang 22.00–06.00')
    expect(channelSummary({ quiet: null })).toBe('Hanya di aplikasi')
  })
})

describe('lonceng desktop: popover', () => {
  it('nama aksesibel memuat jumlah belum dibaca; titik merah tanpa angka', () => {
    phoneMQ(false)
    render(<NotificationBell />)
    const bell = screen.getByRole('button', { name: 'Notifikasi, 2 belum dibaca' })
    expect(bell.closest('[data-bell]')?.querySelector('.bg-status-danger-dot')).not.toBeNull()
  })

  it('popover 440: tab berjumlah, grup Perlu tindakan / Sebelumnya, aksi baris pertama, kaki tautan alarm dan kanal', async () => {
    phoneMQ(false)
    render(<NotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: /^Notifikasi/ }))
    const dlg = await screen.findByRole('dialog', { name: 'Notifikasi' })
    expect(dlg.style.width).toBe('440px')
    expect(document.activeElement?.textContent).toBe('Notifikasi')
    const tabs = within(dlg).getAllByRole('tab').map((t) => t.textContent)
    expect(tabs).toEqual(['SemuaSemua2', 'AlarmAlarm1', 'SistemSistem1'])
    expect(within(dlg).getByRole('region', { name: 'Perlu tindakan' })).toBeTruthy()
    expect(within(dlg).getByRole('region', { name: 'Hari ini' })).toBeTruthy()
    expect(within(dlg).getByRole('region', { name: 'Sebelumnya' })).toBeTruthy()
    expect(within(dlg).getByRole('button', { name: 'Akui' })).toBeTruthy()
    expect(within(dlg).getByRole('button', { name: 'Buka di peta' })).toBeTruthy()
    expect(within(dlg).getByRole('button', { name: 'Tunda 1 jam' })).toBeTruthy()
    expect(within(dlg).getAllByText('14 mnt')[0].tagName).toBe('TIME')
    const link = within(dlg).getByRole('link', { name: /^Lihat semua alarm \(1 terbuka\)/ })
    expect(link.getAttribute('href')).toBe('/alarm')
    const ch = within(dlg).getByRole('button', { name: 'Tenang 22.00–06.00' })
    fireEvent.click(ch)
    expect(ch.getAttribute('aria-expanded')).toBe('true')
    expect(within(dlg).getByText(/NETMAP_QUIET_HOURS/)).toBeTruthy()
  })

  it('tab Sistem hanya notifikasi sistem; Tandai semua dibaca menandai semuanya dan memanggil server', async () => {
    phoneMQ(false)
    render(<NotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: /^Notifikasi/ }))
    const dlg = await screen.findByRole('dialog', { name: 'Notifikasi' })
    fireEvent.click(within(dlg).getByRole('tab', { name: /^Sistem/ }))
    expect(within(dlg).queryByText('SW-1: Mati')).toBeNull()
    expect(within(dlg).getByText('SW-3 pulih')).toBeTruthy()
    fireEvent.click(within(dlg).getByRole('button', { name: 'Tandai semua dibaca' }))
    expect(useNotifications.getState().items.every((n: Notif) => n.read)).toBe(true)
    expect((fetch as jest.Mock).mock.calls.some(([u]) => u === '/api/notifications/read')).toBe(true)
    expect(within(dlg).getByRole('button', { name: 'Tandai semua dibaca' }).hasAttribute('disabled')).toBe(true)
  })

  it('Tunda 1 jam menunda notifikasi; baris pindah dari Perlu tindakan', async () => {
    phoneMQ(false)
    render(<NotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: /^Notifikasi/ }))
    const dlg = await screen.findByRole('dialog', { name: 'Notifikasi' })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Tunda 1 jam' }))
    expect(useNotifications.getState().items[0].snoozed).not.toBeNull()
    expect(within(dlg).queryByRole('heading', { name: 'Perlu tindakan' })).toBeNull()
  })
})

describe('lonceng ponsel: halaman penuh', () => {
  it('ketuk lonceng membuka halaman Notifikasi di atas navbar; Kembali dan Esc menutup', async () => {
    phoneMQ(true)
    render(<NotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: /^Notifikasi/ }))
    const page = screen.getByRole('dialog', { name: 'Notifikasi' })
    expect(page.getAttribute('aria-modal')).toBe('false')
    expect(page.closest('[data-notif-page]')?.className).toContain('bottom-16')
    expect(within(page).getByRole('link', { name: /^Lihat semua alarm/ })).toBeTruthy()
    fireEvent.click(within(page).getByRole('button', { name: 'Kembali' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Notifikasi/ }))
    expect(screen.getByRole('dialog', { name: 'Notifikasi' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('tautan Lihat semua alarm pindah ke /alarm dan menutup halaman', () => {
    phoneMQ(true)
    render(<NotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: /^Notifikasi/ }))
    fireEvent.click(screen.getByRole('link', { name: /^Lihat semua alarm/ }))
    expect(useRoute.getState().path).toBe('/alarm')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('daftar ponsel (mockup notif-list-light-390): tab garis bawah, Akui + Buka di peta tanpa Tunda, gerigi pengaturan', () => {
    phoneMQ(true)
    render(<NotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: /^Notifikasi/ }))
    const page = screen.getByRole('dialog', { name: 'Notifikasi' })
    const sel = within(page).getByRole('tab', { selected: true })
    expect(sel.textContent).toBe('SemuaSemua2')
    expect(sel.querySelector('.bg-action.h-0\\.5')).not.toBeNull()
    expect(within(page).getByRole('button', { name: 'Akui' })).toBeTruthy()
    expect(within(page).getByRole('button', { name: 'Buka di peta' })).toBeTruthy()
    expect(within(page).queryByRole('button', { name: /^Tunda/ })).toBeNull()
    const gear = within(page).getByRole('button', { name: 'Pengaturan notifikasi' })
    fireEvent.click(gear)
    expect(gear.getAttribute('aria-expanded')).toBe('true')
    expect(within(page).getByText(/NETMAP_QUIET_HOURS/)).toBeTruthy()
  })

  it('Kembali: fokus pulang ke lonceng tanpa membuka tooltip "Notifikasi"', async () => {
    phoneMQ(true)
    render(<NotificationBell />)
    fireEvent.click(screen.getByRole('button', { name: /^Notifikasi/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Kembali' }))
    await act(() => new Promise<void>((r) => requestAnimationFrame(() => r())))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Notifikasi/ }))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})

describe('lonceng: tooltip hanya dari interaksi', () => {
  it('fokus terprogram (focusBell) tidak membuka tooltip', () => {
    phoneMQ(false)
    render(<NotificationBell />)
    act(() => focusBell())
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Notifikasi/ }))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})

describe('toast alarm kritis', () => {
  const toast = () => document.querySelector<HTMLElement>('[data-critical]')

  it('alarm kritis terbuka (mockup notif-toast-light-1440): tingkat, judul, lokasi, Akui / Buka di peta / Tunda, kaki Telegram', async () => {
    phoneMQ(false)
    render(<CriticalAlarm />)
    await waitFor(() => expect(toast()).not.toBeNull())
    const t = toast()!
    expect(t.getAttribute('aria-label')).toBe('Alarm kritis: SW-1: Mati')
    expect(t.className).toContain('bottom-6')
    expect(t.className).not.toMatch(/\bbg-surface-error\b/)
    expect(within(t).getByText('Kritis')).toBeTruthy()
    expect(within(t).getByText('LTB, Lantai 1, 4 perangkat ikut terputus')).toBeTruthy()
    expect(t.querySelector('.border-dashed')).not.toBeNull()
    expect(within(t).getByRole('button', { name: 'Akui' }).getAttribute('data-variant')).toBe('primary')
    expect(within(t).getByRole('button', { name: 'Buka di peta' }).getAttribute('data-variant')).toBe('secondary')
    expect(within(t).getByRole('button', { name: 'Tunda 1 jam' })).toBeTruthy()
    expect(within(t).queryByText(/Telegram/)).toBeNull()
    expect(within(t).queryByText('tampil sampai diakui')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Alarm kritis: SW-1: Mati')
  })

  it('menutup sendiri setelah 5 detik dan menjeda timer saat kursor di atasnya', async () => {
    phoneMQ(false)
    jest.useFakeTimers()
    try {
      render(<CriticalAlarm />)
      expect(toast()).not.toBeNull()
      // Hover menjeda auto-hide
      fireEvent.mouseEnter(toast()!)
      act(() => { jest.advanceTimersByTime(6000) })
      expect(toast()).not.toBeNull()
      // Mouse leave memulai ulang timer 5 detik
      fireEvent.mouseLeave(toast()!)
      act(() => { jest.advanceTimersByTime(4999) })
      expect(toast()).not.toBeNull()
      act(() => { jest.advanceTimersByTime(1) })
      expect(toast()).toBeNull()
    } finally {
      jest.useRealTimers()
    }
  })

  it('ponsel (mockup notif-toast-light-390): toast di atas, tepat di bawah header 52, Tunda 1 jam di kaki', async () => {
    phoneMQ(true)
    render(<CriticalAlarm />)
    await waitFor(() => expect(toast()).not.toBeNull())
    const t = toast()!
    expect(t.className).toContain('top-14')
    expect(t.className).not.toMatch(/\bbottom-/)
    expect(within(t).getByRole('button', { name: 'Tunda 1 jam' })).toBeTruthy()
    expect(within(t).queryByText('tampil sampai diakui')).toBeNull()
  })

  it('ponsel dengan slot Shell: toast ikut alur di slot (tidak melayang, tidak menutupi kontrol)', async () => {
    phoneMQ(true)
    const slot = document.createElement('div')
    document.body.append(slot)
    act(() => useCriticalSlot.setState({ el: slot }))
    render(<CriticalAlarm />)
    await waitFor(() => expect(toast()).not.toBeNull())
    const t = toast()!
    expect(slot.contains(t)).toBe(true)
    expect(t.className).not.toMatch(/\bfixed\b/)
    expect(t.className).not.toContain('top-14')
    expect(useCriticalFloat.getState().on).toBe(false)
    act(() => useCriticalSlot.setState({ el: null }))
    slot.remove()
  })
  it('ponsel: halaman Notifikasi terbuka menyembunyikan toast (mockup notif-list-light-390); Kembali memunculkannya lagi', async () => {
    phoneMQ(true)
    render(<><NotificationBell /><CriticalAlarm /></>)
    await waitFor(() => expect(toast()).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: /^Notifikasi/ }))
    await waitFor(() => expect(document.querySelector('[data-notif-page]')).not.toBeNull())
    expect(toast()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Kembali' }))
    await waitFor(() => expect(toast()).not.toBeNull())
  })
  it('desktop: toast melayang menandai useCriticalFloat; Tunda bernama lengkap "Tunda 1 jam"', async () => {
    phoneMQ(false)
    render(<CriticalAlarm />)
    await waitFor(() => expect(toast()).not.toBeNull())
    expect(useCriticalFloat.getState().on).toBe(true)
    expect(within(toast()!).getByRole('button', { name: 'Tunda 1 jam' }).textContent).toContain('Tunda')
  })
  it('desktop: toast disembunyikan selama panel notifikasi terbuka (useNotifPage), muncul lagi setelah ditutup', async () => {
    phoneMQ(false)
    const { useNotifPage } = require('../src/shell/notifUtil')
    render(<CriticalAlarm />)
    await waitFor(() => expect(toast()).not.toBeNull())
    act(() => useNotifPage.setState({ open: true }))
    expect(toast()).toBeNull()
    act(() => useNotifPage.setState({ open: false }))
    await waitFor(() => expect(toast()).not.toBeNull())
  })
  it('Tutup menyembunyikan toast untuk alarm itu; Tunda menghilangkannya', async () => {
    phoneMQ(false)
    const { unmount } = render(<CriticalAlarm />)
    await waitFor(() => expect(toast()).not.toBeNull())
    fireEvent.click(within(toast()!).getByRole('button', { name: 'Tutup' }))
    expect(toast()).toBeNull()
    unmount()
    render(<CriticalAlarm />)
    await waitFor(() => expect(toast()).not.toBeNull())
    act(() => { fireEvent.click(within(toast()!).getByRole('button', { name: 'Tunda 1 jam' })) })
    expect(toast()).toBeNull()
  })

  it('Viewer tidak melihat Akui; tanpa peran atau saat mengedit tidak ada toast', async () => {
    phoneMQ(false)
    useMe.setState({ role: 'viewer' })
    const { unmount } = render(<CriticalAlarm />)
    await waitFor(() => expect(toast()).not.toBeNull())
    expect(within(toast()!).queryByRole('button', { name: 'Akui' })).toBeNull()
    unmount()
    useEditRail.setState({ on: true })
    const r = render(<CriticalAlarm />)
    expect(toast()).toBeNull()
    r.unmount()
    useEditRail.setState({ on: false })
    useMe.setState({ role: null })
    render(<CriticalAlarm />)
    expect(toast()).toBeNull()
  })
})

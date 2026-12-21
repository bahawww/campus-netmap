/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from '../helpers/jestCompat'
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react'

stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { CriticalAlarm } = require('../../src/shell/CriticalAlarm')
const { useNotifications } = require('../../src/notifications')
const { useAlarms } = require('../../src/alarms')
const { useMe, provider } = require('../../src/collab')
const { useEditRail } = require('../../src/shell/editRail')

type Notif = import('../../src/notifications').Notif
type ChannelsWithQuietNow = { quiet: string | null; quietNow?: boolean }

const NOW = Date.now()
const makeNotif = (id: number, title = `SW-${id} mati`): Notif => ({
  id,
  t: NOW - 60_000,
  kind: 'alarm',
  title,
  body: null,
  device: `sw${id}`,
  alarm_id: id,
  read: false,
  snoozed: null,
  state: 'open',
  critical: true,
  affected: 2,
  where: 'LTB, Lantai 1',
})
const makeAlarm = (id: number) => ({
  id,
  device: `sw${id}`,
  name: `SW-${id}`,
  kind: 'down',
  opened: NOW,
  state: 'open',
  ack_by: null,
  ack_at: null,
  resolved_at: null,
  parent: null,
})

const toast = () => document.querySelector<HTMLElement>('[data-critical]')

beforeEach(() => {
  stubGlobal('fetch', jest.fn(() => new Promise(() => {})))
  useMe.setState({ name: 'Bahar', username: 'bahar', role: 'admin' })
  useEditRail.setState({ on: false, phone: false })
  useNotifications.setState({ items: [makeNotif(1)], channels: { quiet: '22-6', quietNow: false } as ChannelsWithQuietNow })
  useAlarms.setState({ active: [makeAlarm(1)] })
})

afterEach(() => { cleanup(); jest.restoreAllMocks() })
afterAll(() => provider.disconnect())

describe('CriticalAlarm edit rail, dismissed set, and quiet hours', () => {
  it('hides toast when useEditRail has phone: true or on: true', async () => {
    useEditRail.setState({ on: false, phone: true })
    const r1 = render(<CriticalAlarm />)
    expect(toast()).toBeNull()
    r1.unmount()

    useEditRail.setState({ on: true, phone: false })
    const r2 = render(<CriticalAlarm />)
    expect(toast()).toBeNull()
    r2.unmount()

    useEditRail.setState({ on: false, phone: false })
    render(<CriticalAlarm />)
    await waitFor(() => expect(toast()).not.toBeNull())
  })

  it('tracks multiple dismissed IDs without re-popping an earlier dismissed alarm', async () => {
    render(<CriticalAlarm />)
    await waitFor(() => expect(toast()?.getAttribute('aria-label')).toBe('Alarm kritis: SW-1: Mati'))
    fireEvent.click(within(toast()!).getByRole('button', { name: 'Tutup' }))
    expect(toast()).toBeNull()

    act(() => {
      useAlarms.setState({ active: [makeAlarm(2), makeAlarm(1)] })
      useNotifications.setState({ items: [makeNotif(2), makeNotif(1)] })
    })
    await waitFor(() => expect(toast()?.getAttribute('aria-label')).toBe('Alarm kritis: SW-2: Mati'))
    fireEvent.click(within(toast()!).getByRole('button', { name: 'Tutup' }))
    expect(toast()).toBeNull()

    // Earlier alarm 1 becomes top again after alarm 2 is removed; it must stay suppressed.
    act(() => {
      useAlarms.setState({ active: [makeAlarm(1)] })
      useNotifications.setState({ items: [makeNotif(1)] })
    })
    expect(toast()).toBeNull()

    // A brand-new unseen critical alarm still shows.
    act(() => {
      useAlarms.setState({ active: [makeAlarm(3), makeAlarm(1)] })
      useNotifications.setState({ items: [makeNotif(3), makeNotif(1)] })
    })
    await waitFor(() => expect(toast()?.getAttribute('aria-label')).toBe('Alarm kritis: SW-3: Mati'))
  })

  it('suppresses floating toast when channels.quietNow is true', async () => {
    useNotifications.setState({
      items: [makeNotif(1)],
      channels: { quiet: '22-6', quietNow: true } as ChannelsWithQuietNow,
    })
    render(<CriticalAlarm />)
    expect(toast()).toBeNull()

    act(() => {
      useNotifications.setState({ channels: { quiet: '22-6', quietNow: false } as ChannelsWithQuietNow })
    })
    await waitFor(() => expect(toast()).not.toBeNull())
  })
})

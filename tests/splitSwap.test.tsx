/** @jest-environment @happy-dom/jest-environment */
// Alarm dan Akses: pindah item memudar tanpa menumpuk, kunjungan ulang tanpa kerangka, dan data tersimpan yang tidak menyesatkan.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { useRef } from 'react'
import { stubGlobal, unstubAllGlobals } from './helpers/jestCompat'

jest.mock('../src/live', () => ({ ...jest.requireActual('../src/live'), authed: (r: Response) => r }))
jest.mock('../src/shell/Shell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PhoneBack: () => null,
}))

const { default: Access, mergeLog } = require('../src/screens/Access')
const { default: Alarms } = require('../src/screens/Alarms')
const { useDetailFade } = require('../src/screens/alarmParts')
const { useMe } = require('../src/collab')
const { syncFromNext } = require('../src/router')

const res = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const goto = (path: string, search = '') => { window.history.replaceState({}, '', path + search); syncFromNext(path, search) }
const skeletons = () => document.querySelectorAll('[data-skeleton]').length

beforeEach(() => { useMe.setState({ name: 'Admin', username: 'admin', role: 'admin' }) })
afterEach(() => { cleanup(); unstubAllGlobals(); goto('/') })

describe('mergeLog', () => {
  const row = (seq: number) => ({ seq, t: seq, user: null, action: 'login', target: null, detail: null })
  const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => row(from - i))
  const seqs = (s: { items: { seq: number }[] }) => s.items.map((x) => x.seq)
  const prev = { status: 'ready', items: rows(1000, 400), at: 1, hari: '30', hasMore: false, loadingMore: false }

  it('bersambung: halaman lama yang sudah dimuat dipertahankan tanpa ganda, hasMore ikut ekornya', () => {
    const next = mergeLog(prev, rows(1003, 200), 2, '30')
    expect(seqs(next)).toEqual(seqs({ items: rows(1003, 403) }))
    expect(next.hasMore).toBe(false)
  })
  it('bercelah, rentang lain, atau halaman pendek: diganti seluruhnya', () => {
    expect(seqs(mergeLog(prev, rows(1500, 200), 2, '30'))).toHaveLength(200)
    expect(mergeLog(prev, rows(1500, 200), 2, '30').hasMore).toBe(true)
    expect(seqs(mergeLog(prev, rows(1003, 200), 2, '90'))).toHaveLength(200)
    expect(seqs(mergeLog(prev, rows(1003, 5), 2, '30'))).toHaveLength(5)
  })
})

describe('Akses: data tersimpan', () => {
  it('kunjungan ulang tampil tanpa kerangka; 403 menutupnya dan tidak meninggalkan data', async () => {
    goto('/akses')
    const user = { id: 1, username: 'admin', name: 'Budi Admin', role: 'admin', disabled: 0, created: 1, last: null }
    stubGlobal('fetch', jest.fn(async (url: string) => (url.startsWith('/api/audit/users') ? res({ users: [user], failed: 2 }) : res([]))))
    const first = render(<Access />)
    expect(skeletons()).toBeGreaterThan(0)
    await screen.findByText('2 percobaan masuk gagal dalam 24 jam terakhir.')
    first.unmount()

    let deny = (_: void) => {}
    const gate = new Promise<void>((r) => { deny = r })
    stubGlobal('fetch', jest.fn(async () => { await gate; return res({}, 403) }))
    const second = render(<Access />)
    expect(skeletons()).toBe(0)
    expect(screen.getAllByText('Budi Admin').length).toBeGreaterThan(0)
    deny()
    await screen.findByText('Akses terbatas untuk admin')
    second.unmount()

    stubGlobal('fetch', jest.fn(() => new Promise(() => {})))
    render(<Access />)
    expect(screen.queryByText('Budi Admin')).toBeNull()
    expect(skeletons()).toBeGreaterThan(0)
  })
})

describe('Alarm: riwayat tersimpan', () => {
  const done = (id: number, name: string) => ({ id, device: `SW-${id}`, name, kind: 'down', opened: 1, state: 'resolved', ack_by: null, ack_at: null, resolved_at: 2, parent: null })
  it('riwayat lama tampil seketika, tetapi alarm yang belum ada di sana menunggu jawaban server sebelum disebut tidak ditemukan', async () => {
    goto('/alarm', '?tab=riwayat')
    stubGlobal('fetch', jest.fn(async (url: string) => res(url.includes('state=resolved') ? [done(1, 'Switch Satu')] : [])))
    const first = render(<Alarms />)
    await waitFor(() => expect(screen.getAllByText(/Switch Satu/).length).toBeGreaterThan(0))
    first.unmount()

    let open = (_: void) => {}
    const gate = new Promise<void>((r) => { open = r })
    stubGlobal('fetch', jest.fn(async (url: string) => {
      if (!url.includes('state=resolved')) return res([])
      await gate
      return res([done(2, 'Switch Dua'), done(1, 'Switch Satu')])
    }))
    goto('/alarm/2', '?tab=riwayat')
    render(<Alarms id="2" />)
    expect(screen.getAllByText(/Switch Satu/).length).toBeGreaterThan(0)
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(screen.queryByText('Alarm tidak ditemukan')).toBeNull()
    open()
    await waitFor(() => expect(screen.getAllByText(/Switch Dua/).length).toBeGreaterThan(1)) // daftar + detail
  })
})

describe('useDetailFade', () => {
  it('berganti item: satu animasi opacity yang tidak mulai dari kosong; J/K cepat tidak menumpuk', () => {
    let now = 1000
    const clock = jest.spyOn(performance, 'now').mockImplementation(() => now)
    const animate = jest.fn((_: { opacity: number[] }) => ({}))
    function Probe({ id }: { id: string | null }) {
      const ref = useRef<HTMLDivElement>(null)
      useDetailFade(ref, id)
      return <div ref={(el) => { if (el) el.animate = animate as never; ref.current = el }} />
    }
    const { rerender } = render(<Probe id={null} />)
    rerender(<Probe id="a" />)
    expect(animate).not.toHaveBeenCalled() // data pertama tiba: serah-terima kerangka yang menganimasikan
    rerender(<Probe id="b" />)
    for (const id of ['c', 'd', 'e', 'f']) { now += 120; rerender(<Probe id={id} />) } // ditahan lebih lama dari satu animasi
    expect(animate).toHaveBeenCalledTimes(1)
    expect(animate.mock.calls[0][0].opacity[0]).toBeGreaterThan(0)
    now += 500
    rerender(<Probe id="g" />)
    expect(animate).toHaveBeenCalledTimes(2)
    clock.mockRestore()
  })
})

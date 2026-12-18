/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal, unstubAllGlobals } from './helpers/jestCompat'
// Konsol perangkat (tab Konsol): daftar perintah baca saja dari /api/console, keluaran di layar gelap, galat muat dengan Coba lagi.
// Server tidak punya akses tulis atau input bebas, jadi UI tidak boleh menawarkan tombol untuk itu.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

jest.mock('../src/live', () => ({ authed: (r: Response) => r }))
const { DeviceConsole } = require('../src/components/DeviceConsole')
const { useMe } = require('../src/collab')

const res = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const INFO = {
  ip: '10.0.1.17',
  commands: [
    { id: 'ping', label: 'Ping perangkat', line: 'ping -c 4 -W 2 10.0.1.17' },
    { id: 'dns', label: 'Nama DNS balik', line: 'nama balik 10.0.1.17' },
  ],
  history: [{ t: Date.UTC(2026, 11, 18, 8, 3), user: 'bahar', detail: 'ping -c 4 -W 2 10.0.1.17' }],
}

beforeEach(() => { useMe.setState({ name: 'Bahar R.', username: 'bahar', role: 'admin' }) })
afterEach(() => { cleanup(); unstubAllGlobals() })

describe('DeviceConsole', () => {
  it('memuat perintah, menjalankan satu, dan menampilkan keluarannya di layar gelap', async () => {
    const calls: [string, RequestInit | undefined][] = []
    stubGlobal('fetch', jest.fn(async (url: string, init?: RequestInit) => {
      calls.push([url, init])
      if (init?.method === 'POST') return res({ ok: true, output: '4 packets transmitted, 4 received', ms: 3100 })
      return res(INFO)
    }))
    render(<DeviceConsole id="SW-2" name="Switch 2" />)
    const diag = await screen.findByRole('region', { name: 'Diagnosis cepat' })
    const ping = await within(diag).findByRole('button', { name: /Ping perangkat/ })
    expect(screen.getByText('Siap')).toBeTruthy()
    expect(screen.getByText('Baca saja')).toBeTruthy()
    expect(screen.getByText('Perintah tadi')).toBeTruthy()
    // Tidak ada tombol akses tulis/putuskan: server belum menyediakannya
    expect(screen.queryByRole('button', { name: /akses tulis|Putuskan/i })).toBeNull()

    fireEvent.click(ping)
    const log = screen.getByRole('log')
    await waitFor(() => expect(log.textContent).toContain('4 packets transmitted, 4 received'))
    const post = calls.find(([, i]) => i?.method === 'POST')!
    expect(post[0]).toBe('/api/console/SW-2')
    expect(JSON.parse(String(post[1]!.body))).toEqual({ command: 'ping' })
    expect(log.className).toContain('dark') // tetap gelap di mode terang
    expect(log.textContent).toContain('netmap$ ping -c 4 -W 2 10.0.1.17')
    expect(log.textContent).toMatch(/selesai dalam/)
    expect(screen.getByText(/1 perintah/)).toBeTruthy()
    expect(screen.getByText(/Sesi milik Bahar R\. \(Admin\)/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Bersihkan' }))
    expect(log.textContent).not.toContain('4 packets transmitted')
  })

  it('perangkat tanpa IP sah: tanpa tombol perintah, status Tanpa IP', async () => {
    stubGlobal('fetch', jest.fn(async () => res({ ip: '', commands: [], history: [] })))
    render(<DeviceConsole id="AP-1" name="AP 1" />)
    await screen.findByText(/belum punya alamat IP yang sah/)
    expect(screen.getByText('Tanpa IP')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Diagnosis cepat' })).queryAllByRole('button')).toHaveLength(0)
  })

  it('galat muat: kartu Konsol tidak bisa dibuka, Coba lagi memuat ulang', async () => {
    let n = 0
    stubGlobal('fetch', jest.fn(async () => (++n === 1 ? res({ error: 'Hanya admin' }, 403) : res(INFO))))
    render(<DeviceConsole id="SW-2" name="Switch 2" />)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Konsol tidak bisa dibuka')
    expect(alert.textContent).toContain('Hanya admin')
    fireEvent.click(within(alert).getByRole('button', { name: 'Coba lagi' }))
    await screen.findByRole('button', { name: /Ping perangkat/ })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Unduh log: berkas teks berisi perintah, keluaran, dan hasilnya', async () => {
    stubGlobal('fetch', jest.fn(async (_url: string, init?: RequestInit) => (init?.method === 'POST' ? res({ ok: false, output: 'tidak ada nama terdaftar', ms: 40 }) : res(INFO))))
    const blobs: Blob[] = []
    stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: (b: Blob) => { blobs.push(b); return 'blob:x' }, revokeObjectURL: () => {} }))
    render(<DeviceConsole id="SW-2" name="Switch 2" />)
    fireEvent.click(await screen.findByRole('button', { name: /Nama DNS balik/ }))
    await waitFor(() => expect(screen.getByRole('log').textContent).toContain('gagal dalam'))
    fireEvent.click(screen.getByRole('button', { name: 'Unduh log' }))
    expect(blobs).toHaveLength(1)
    const text = await blobs[0].text()
    expect(text).toContain('# Konsol Switch 2 (10.0.1.17), baca saja')
    expect(text).toContain('$ nama balik 10.0.1.17\ntidak ada nama terdaftar\n# gagal dalam')
  })

  it('tata letak dipicu lebar wadah (panel detail sempit), riwayat hanya jam, baca saja dinyatakan tanpa tombol palsu', async () => {
    stubGlobal('fetch', jest.fn(async () => res(INFO)))
    const { container } = render(<DeviceConsole id="SW-2" name="Switch 2" />)
    await screen.findByRole('button', { name: /Ping perangkat/ })
    // Wadah @container: kolom ditumpuk bila panel sempit, bukan menurut lebar viewport
    expect((container.firstElementChild as HTMLElement).className).toContain('@container')
    const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/components/DeviceConsole.css'), 'utf8') as string
    expect(css).toMatch(/@container \(width >= 760px\)/)
    expect(css).not.toMatch(/@media[^{]*\{\s*\.nm-console-grid/)
    // Riwayat: perintah + jam; nama pengguna tetap terbaca lewat title
    const row = screen.getByText('Perintah tadi').parentElement!.querySelector('li')!
    expect(row.textContent).not.toContain('bahar')
    expect(row.getAttribute('title')).toContain('bahar')
    expect(screen.getByText('Baca saja').getAttribute('title')).toMatch(/Akses tulis belum tersedia/)
    expect(screen.getByRole('log').textContent).toContain('Perintah yang mengubah konfigurasi tidak tersedia')
  })
})

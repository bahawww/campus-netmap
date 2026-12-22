/** @jest-environment @happy-dom/jest-environment */
import './setup'
import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  BottomSheet, Button, IconButton, CommandPalette, CommandPaletteInput, Dialog, DropdownMenu, LayerProvider, Popover, Tooltip, useCommandPaletteContext, useToast,
  type SearchSource, type SearchableItem, type ToastOptions,
} from '../../src/ui/index'
import { press } from './press'

afterEach(() => { cleanup(); jest.useRealTimers() })
const key = (el: Element, k: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(el, { key: k, ...init })

describe('Popover', () => {
  it('klik membuka dialog berlabel, Esc menutup dan fokus kembali ke pemicu', async () => {
    render(<Popover label="Periksa denah" content={<p>isi</p>}><Button size="sm" variant="ghost" label="Buka" /></Popover>)
    const trigger = screen.getByRole('button', { name: 'Buka' })
    fireEvent.click(trigger)
    const dlg = await screen.findByRole('dialog', { name: 'Periksa denah' })
    expect(dlg.getAttribute('aria-modal')).toBe('true')
    expect(dlg.className).toContain('rounded-card')
    key(dlg, 'Escape')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(trigger)
  })
  it('terkendali: isOpen + onOpenChange; isModal=false dan lebar', async () => {
    const onOpenChange = jest.fn()
    render(<Popover label="Alarm" isOpen onOpenChange={onOpenChange} isModal={false} width={340} hasAutoFocus={false} content={<p>isi</p>}><Button size="sm" variant="ghost" label="Buka" /></Popover>)
    const dlg = await screen.findByRole('dialog', { name: 'Alarm' })
    expect(dlg.getAttribute('aria-modal')).toBe('false')
    expect(dlg.style.width).toBe('340px')
    expect(document.activeElement).not.toBe(dlg)
    key(dlg, 'Escape')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
  it('hasAutoFocus bawaan memindahkan fokus ke dalam', async () => {
    render(<Popover label="P" content={<button type="button">dalam</button>}><Button size="sm" variant="ghost" label="Buka" /></Popover>)
    fireEvent.click(screen.getByRole('button', { name: 'Buka' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'dalam' })))
  })
})

describe('DropdownMenu', () => {
  it('pemicu ikon saja (trigger IconButton): tanpa teks di tombol, panah bawah tetap membuka menu', async () => {
    render(<DropdownMenu button={{ size: 'sm', variant: 'ghost', label: 'Filter status alarm: Semua' }}
      trigger={<IconButton size="sm" variant="ghost" label="Filter status alarm: Semua" icon={<svg aria-hidden="true" />} />}
      items={[{ id: 'a', label: 'Semua', onClick: jest.fn() }]} />)
    const t = screen.getByRole('button', { name: 'Filter status alarm: Semua' })
    expect(t.textContent).toBe('')
    t.focus()
    key(t, 'ArrowDown')
    expect(await screen.findByRole('menu')).toBeTruthy()
    expect(t.getAttribute('aria-expanded')).toBe('true')
  })
  const setup = (onA = jest.fn(), onB = jest.fn()) => {
    render(<DropdownMenu hasChevron alignment="end" button={{ size: 'sm', variant: 'ghost', label: 'Urut: Nama, naik', children: 'Nama' }}
      items={[{ id: 'a', label: 'Nama', onClick: onA }, { id: 'x', label: 'Mati', isDisabled: true, onClick: onB }, { type: 'divider' }, { id: 'b', label: 'Status', endContent: <span>✓</span>, onClick: onB }]} />)
    return { onA, onB }
  }
  it('trigger: label jadi nama aksesibel, children teks yang tampak', () => {
    setup()
    const t = screen.getByRole('button', { name: 'Urut: Nama, naik' })
    expect(t.textContent).toBe('Nama')
  })
  it('panah bawah membuka, panah menyorot (item mati tetap bisa difokus di Base UI, tapi tidak memicu), Enter memilih dan menutup', async () => {
    const { onA, onB } = setup()
    const t = screen.getByRole('button', { name: /Urut/ })
    press(t)
    const menu = await screen.findByRole('menu')
    expect(screen.getAllByRole('menuitem')).toHaveLength(3)
    expect(screen.getByRole('separator')).toBeTruthy()
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Nama'))
    key(document.activeElement!, 'ArrowDown')
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Mati'))
    key(document.activeElement!, 'ArrowDown')
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Status'))
    key(document.activeElement!, 'ArrowUp')
    key(document.activeElement!, 'ArrowUp')
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Nama'))
    key(document.activeElement!, 'Enter')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    expect(onA).toHaveBeenCalledTimes(1)
    expect(onB).not.toHaveBeenCalled()
    expect(menu).toBeTruthy()
  })
  it('Esc menutup dan item mati tidak memicu klik', async () => {
    const { onB } = setup()
    const t = screen.getByRole('button', { name: /Urut/ })
    press(t)
    const mati = await screen.findByRole('menuitem', { name: 'Mati' })
    expect(mati.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(mati)
    expect(onB).not.toHaveBeenCalled()
    key(screen.getByRole('menu'), 'Escape')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  })
})

describe('Toast + LayerProvider', () => {
  function Fire({ opts, out }: { opts: ToastOptions[]; out: { close?: () => void } }) {
    const show = useToast()
    return <button type="button" onClick={() => { opts.forEach((o) => { out.close = show(o) }) }}>tembak</button>
  }
  const fire = (opts: ToastOptions[], toast = { maxVisible: 3 } as { maxVisible?: number; inset?: { bottom?: number } }) => {
    const out: { close?: () => void } = {}
    render(<LayerProvider toast={toast}><Fire opts={opts} out={out} /></LayerProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'tembak' }))
    return out
  }
  it('menampilkan di region Notifikasi dengan tombol tutup berbahasa Indonesia', () => {
    fire([{ body: 'Halo', isAutoHide: false }])
    expect(screen.getByRole('region', { name: 'Notifikasi' }).textContent).toContain('Halo')
    expect(screen.getByRole('button', { name: 'Tutup notifikasi' })).toBeTruthy()
  })
  it('maxVisible: yang paling lama tergusur dan onHide-nya dipanggil', () => {
    const onHide = jest.fn()
    fire([{ body: 'satu', isAutoHide: false, onHide }, { body: 'dua', isAutoHide: false }, { body: 'tiga', isAutoHide: false }, { body: 'empat', isAutoHide: false }])
    expect(screen.queryByText('satu')).toBeNull()
    expect(screen.getByText('empat')).toBeTruthy()
    expect(onHide).toHaveBeenCalledTimes(1)
  })
  it('auto-hide menurut durasi; isAutoHide=false menetap', () => {
    jest.useFakeTimers()
    fire([{ body: 'cepat', autoHideDuration: 1000 }, { body: 'tetap', isAutoHide: false }])
    act(() => { jest.advanceTimersByTime(1100) })
    expect(screen.queryByText('cepat')).toBeNull()
    expect(screen.getByText('tetap')).toBeTruthy()
  })
  it('tombol tutup dan penutup dari show() memanggil onHide sekali', () => {
    const a = jest.fn(); const b = jest.fn()
    const out = fire([{ body: 'A', isAutoHide: false, onHide: a }, { body: 'B', isAutoHide: false, onHide: b }])
    fireEvent.click(screen.getAllByRole('button', { name: 'Tutup notifikasi' })[0])
    expect(a).toHaveBeenCalledTimes(1)
    act(() => { out.close!(); out.close!() })
    expect(b).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('B')).toBeNull()
  })
  it('endContent tampil dan inset.bottom dipasang sebagai margin bawah', () => {
    fire([{ body: 'X', isAutoHide: false, endContent: <button type="button">Urungkan</button> }], { inset: { bottom: 64 } })
    expect(screen.getByRole('button', { name: 'Urungkan' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Notifikasi' }).style.marginBottom).toBe('64px')
  })
  it('useToast di luar LayerProvider melempar galat jelas', () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Fire opts={[]} out={{}} />)).toThrow(/LayerProvider/)
    spy.mockRestore()
  })
})

describe('BottomSheet', () => {
  it('dialog berlabel, tinggi dari prop, Esc menutup', async () => {
    const onOpenChange = jest.fn()
    render(<BottomSheet isOpen onOpenChange={onOpenChange} label="Notifikasi" height="62vh"><p>isi lembar</p></BottomSheet>)
    const dlg = await screen.findByRole('dialog', { name: 'Notifikasi' })
    expect(dlg.getAttribute('style')).toContain("62vh")
    expect(screen.getByText('isi lembar')).toBeTruthy()
    key(dlg, 'Escape')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
  it('tarik pegangan lebih dari 96 px menutup; tarik pendek tidak', async () => {
    const onOpenChange = jest.fn()
    render(<BottomSheet isOpen onOpenChange={onOpenChange} label="S" height="50dvh"><p>x</p></BottomSheet>)
    const handle = (await screen.findByRole('dialog')).querySelector('[aria-hidden="true"]')!
    fireEvent.pointerDown(handle, { clientY: 100, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientY: 140, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientY: 140, pointerId: 1 })
    expect(onOpenChange).not.toHaveBeenCalled()
    fireEvent.pointerDown(handle, { clientY: 100, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientY: 260, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientY: 260, pointerId: 1 })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})

describe('Dialog', () => {
  it('jebakan fokus: Tab tidak keluar dari dialog; Esc menutup', async () => {
    const onOpenChange = jest.fn()
    render(<><button type="button">luar</button><Dialog label="Konfirmasi" isOpen onOpenChange={onOpenChange}><button type="button">a</button><button type="button">b</button></Dialog></>)
    const dlg = await screen.findByRole('dialog', { name: 'Konfirmasi' })
    await waitFor(() => expect(dlg.contains(document.activeElement)).toBe(true))
    const focusable = [...dlg.querySelectorAll('button')]
    focusable[focusable.length - 1].focus()
    key(document.activeElement!, 'Tab')
    await waitFor(() => expect(dlg.contains(document.activeElement)).toBe(true))
    key(dlg, 'Escape')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})

describe('CommandPalette', () => {
  type It = SearchableItem<{ meta: string }>
  const ITEMS: It[] = [{ id: 'a', label: 'AP-Lobi', auxiliaryData: { meta: 'Rektorat' } }, { id: 'b', label: 'Switch Inti' }, { id: 'c', label: 'Alarm aktif' }]
  const source: SearchSource<It> = { bootstrap: () => ITEMS.slice(0, 2), search: (q) => ITEMS.filter((i) => i.label.toLowerCase().includes(q.toLowerCase())) }
  function Harness({ onPick, onClose, footer }: { onPick: (id: string) => void; onClose?: () => void; footer?: React.ReactNode }) {
    const [text, setText] = useState('')
    return (
      <CommandPalette isOpen onOpenChange={(v) => !v && onClose?.()} searchSource={source} label="Pencarian cepat"
        input={<CommandPaletteInput label="Cari" value={text} onValueChange={setText} />}
        footer={footer}
        renderItem={(i, sel) => <span data-sel={sel}>{i.label}</span>}
        emptySearchText={<p>kosong</p>} onValueChange={onPick} />
    )
  }
  it('bootstrap saat kosong; mengetik menyaring; kosong menampilkan emptySearchText', async () => {
    render(<Harness onPick={() => {}} />)
    const input = await screen.findByRole('combobox', { name: 'Cari' })
    expect(screen.getAllByRole('option')).toHaveLength(2)
    fireEvent.change(input, { target: { value: 'alarm' } })
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Alarm aktif'])
    fireEvent.change(input, { target: { value: 'zzz' } })
    expect(screen.getByText('kosong')).toBeTruthy()
  })
  it('panah menyorot (melingkar), aria-activedescendant mengikuti, Enter memilih id', async () => {
    const onPick = jest.fn()
    render(<Harness onPick={onPick} />)
    const input = await screen.findByRole('combobox')
    key(input, 'ArrowDown')
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true')
    expect(input.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[0].id)
    key(input, 'ArrowDown'); key(input, 'ArrowDown')
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true')
    key(input, 'ArrowUp')
    key(input, 'Enter')
    expect(onPick).toHaveBeenCalledWith('b')
  })
  it('klik baris memilih; Esc menutup; footer bawaan berbahasa Indonesia dan fragmen kosong menghilangkannya', async () => {
    const onPick = jest.fn(); const onClose = jest.fn()
    const { unmount } = render(<Harness onPick={onPick} onClose={onClose} />)
    expect(await screen.findByText(/pindah/)).toBeTruthy()
    fireEvent.click(screen.getAllByRole('option')[1])
    expect(onPick).toHaveBeenCalledWith('b')
    key(screen.getByRole('dialog', { name: 'Pencarian cepat' }), 'Escape')
    expect(onClose).toHaveBeenCalled()
    unmount()
    render(<Harness onPick={onPick} footer={<></>} />)
    await screen.findByRole('combobox')
    expect(screen.queryByText(/pindah/)).toBeNull()
  })
  it('useCommandPaletteContext: setSearch dari luar isian menyaring dan menyorot hasil teratas', async () => {
    function Seed() {
      const ctx = useCommandPaletteContext()
      return <button type="button" onClick={() => { ctx?.setSearch('sw'); ctx?.setHighlightedIndex(0) }}>seed</button>
    }
    render(
      <CommandPalette isOpen onOpenChange={() => {}} searchSource={source} label="P" input={<><CommandPaletteInput /><Seed /></>} renderItem={(i) => <span>{i.label}</span>} onValueChange={() => {}} />,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'seed' }))
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.getByRole('option').getAttribute('aria-selected')).toBe('true')
    expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('sw')
  })
  it('di luar palet konteks bernilai null', () => {
    let v: unknown = 'x'
    function P() { v = useCommandPaletteContext(); return null }
    render(<P />)
    expect(v).toBeNull()
  })
})

describe('Tooltip', () => {
  it('content (ReactNode) dan text sama-sama tampil saat fokus', async () => {
    render(<><Tooltip content={<b>Simpan (Ctrl+S)</b>}><button type="button">a</button></Tooltip><Tooltip text="Teks"><button type="button">b</button></Tooltip></>)
    screen.getByRole('button', { name: 'a' }).focus()
    expect((await screen.findAllByText('Simpan (Ctrl+S)')).length).toBeGreaterThan(0)
    screen.getByRole('button', { name: 'b' }).focus()
    expect((await screen.findAllByText('Teks')).length).toBeGreaterThan(0)
  })
})

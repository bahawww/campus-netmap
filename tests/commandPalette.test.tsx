// @vitest-environment happy-dom
// Kontrak keyboard Command Palette (baris M2): buka, ketik, pilih dengan panah, Enter menjalankan, Esc menutup dan fokus kembali ke pemicu.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ navigate: vi.fn() }))

// Store data dipalsukan: palet hanya membaca bentuk datanya, bukan server.
vi.mock('../src/dataStore', () => {
  const data = {
    buildings: [{ id: 'b1', name: 'Gedung Rektorat', floors: [] }],
    devices: {
      features: [
        { properties: { id: 'sw-1', name: 'SW-LANTAI-1', ip: '10.0.0.11', mac: '', model: '', room: 'R101', type: 'switch', building: 'b1' } },
        { properties: { id: 'ap-2', name: 'AP-LOBBY', ip: '10.0.0.22', mac: '', model: '', room: 'Lobi', type: 'ap', building: 'b1' } },
      ],
    },
    rooms: { features: [] },
  }
  return { useDataStore: (sel: (s: { data: unknown }) => unknown) => sel({ data }) }
})
vi.mock('../src/live', () => ({ useLiveDevices: () => ({}), effStatus: () => 'up' }))
vi.mock('../src/alarms', () => ({ useAlarms: (sel: (s: { active: unknown[]; maint: string[] }) => unknown) => sel({ active: [], maint: [] }), isOpen: () => false }))
vi.mock('../src/collab', () => ({ useMe: (sel: (s: { role: string }) => unknown) => sel({ role: 'admin' }) }))
vi.mock('../src/theme', () => ({ useTheme: (sel: (s: { mode: string; cycle: () => void }) => unknown) => sel({ mode: 'light', cycle: () => {} }) }))
vi.mock('../src/router', () => ({ navigate: nav.navigate, devicePath: (id: string) => `/perangkat/${id}` }))

const { default: CommandPalette } = await import('../src/components/CommandPalette')

afterEach(() => {
  cleanup()
  nav.navigate.mockClear()
})

// Pemicu sungguhan: tombol yang fokus sebelum palet dibuka.
function Harness() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Cari</button>
      <CommandPalette open={open} onClose={() => setOpen(false)} initialQuery={() => ''} />
    </>
  )
}

const openPalette = async () => {
  const trigger = screen.getByRole('button', { name: 'Cari' })
  trigger.focus()
  fireEvent.click(trigger)
  const input = await screen.findByRole('combobox')
  return { trigger, input }
}

describe('CommandPalette: kontrak keyboard', () => {
  it('buka, ketik, panah memilih, Enter menjalankan', async () => {
    render(<Harness />)
    const { input } = await openPalette()

    fireEvent.change(input, { target: { value: 'sw' } })
    await waitFor(() => expect(screen.getByRole('option', { name: /SW-LANTAI-1/ })).toBeTruthy())
    expect(screen.queryByRole('option', { name: /AP-LOBBY/ })).toBeNull()

    // Hasil teratas langsung disorot; panah memindahkan sorotan dan aria-activedescendant harus menunjuk ke baris yang benar.
    const sw = screen.getByRole('option', { name: /SW-LANTAI-1/ })
    await waitFor(() => expect(input.getAttribute('aria-activedescendant')).toBe(sw.id))
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    await waitFor(() => expect(input.getAttribute('aria-activedescendant')).not.toBe(sw.id))
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    await waitFor(() => expect(input.getAttribute('aria-activedescendant')).toBe(sw.id))

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(nav.navigate).toHaveBeenCalledWith('/digital-twin?node=sw-1')
  })

  it('Esc menutup dan fokus kembali ke pemicu', async () => {
    render(<Harness />)
    const { trigger, input } = await openPalette()

    fireEvent.keyDown(input, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('pencarian tanpa hasil menampilkan figur Query dan kalimat bantuan', async () => {
    render(<Harness />)
    const { input } = await openPalette()
    fireEvent.change(input, { target: { value: 'zzzz-tidak-ada' } })
    expect(await screen.findByText('Tidak ada hasil')).toBeTruthy()
    expect(screen.getByText('Coba nama perangkat, IP, gedung, atau ruang.')).toBeTruthy()
    // Slot ikon EmptyState ber-aria-hidden, jadi figur dicari dengan hidden: true
    expect(await screen.findByRole('img', { name: 'Query: pencarian tanpa hasil', hidden: true })).toBeTruthy()
  })
})

// @vitest-environment happy-dom
// Grup Editor di palette: ikon dan pintasan diambil dari registry, sama persis dengan baris menu klik-kanan (ActionRow).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Trash } from '../src/icons'

const fake = vi.hoisted(() => ({ id: 'delete', label: 'Hapus', group: 'Ubah', shortcut: 'Ctrl+Shift+V', keywords: '', surfaces: ['menu', 'palette'], enabled: () => true, run: () => {} }))

vi.mock('../src/dataStore', () => {
  const data = { buildings: [], devices: { features: [] }, rooms: { features: [] } }
  return { useDataStore: (sel: (s: { data: unknown }) => unknown) => sel({ data }) }
})
vi.mock('../src/live', () => ({ useLiveDevices: () => ({}), effStatus: () => 'up' }))
vi.mock('../src/alarms', () => ({ useAlarms: (sel: (s: { active: unknown[]; maint: string[] }) => unknown) => sel({ active: [], maint: [] }), isOpen: () => false }))
vi.mock('../src/collab', () => ({ useMe: (sel: (s: { role: string }) => unknown) => sel({ role: 'admin' }) }))
vi.mock('../src/theme', () => ({ useTheme: (sel: (s: { mode: string; cycle: () => void }) => unknown) => sel({ mode: 'light', cycle: () => {} }) }))
vi.mock('../src/editorStore', () => ({ useEditor: { getState: () => ({ editing: true }) } }))
vi.mock('../src/router', () => ({ navigate: vi.fn(), devicePath: (id: string) => `/perangkat/${id}` }))
vi.mock('../src/editorActions', async () => {
  const { Trash: icon } = await import('../src/icons')
  return { editorActions: () => [{ ...fake, icon }] }
})

await import('../src/editorPalette')
const { default: CommandPalette } = await import('../src/components/CommandPalette')
const { ActionRow } = await import('../src/components/editor/kit')
const { actionKbd } = await import('../src/editorKeys')

afterEach(cleanup)

describe('palette grup Editor', () => {
  it('pintasan dan ikon sama dengan baris menu klik-kanan', async () => {
    render(<CommandPalette open onClose={() => {}} initialQuery={() => ''} />)
    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'hapus' } })
    const opt = await waitFor(() => screen.getByRole('option', { name: /Hapus/ }))
    const { container } = render(<ActionRow role="menuitem" icon={Trash} label="Hapus" kbd={actionKbd(fake)} onClick={() => {}} />)
    const kbdOf = (el: Element) => el.querySelector('kbd')?.parentElement?.textContent
    expect(kbdOf(opt)).toBeTruthy()
    expect(kbdOf(opt)).toBe(kbdOf(container))
    const svg = (el: Element) => el.querySelector('svg')?.innerHTML
    expect(svg(opt)).toBe(svg(container))
  })
})

/** @jest-environment @happy-dom/jest-environment */
// Grup Editor di palette: ikon dan pintasan diambil dari registry, sama persis dengan baris menu klik-kanan (ActionRow).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Trash } from '../src/icons'


jest.mock('../src/dataStore', () => {
  const data = { buildings: [], devices: { features: [] }, rooms: { features: [] } }
  return { useDataStore: (sel: (s: { data: unknown }) => unknown) => sel({ data }) }
})
jest.mock('../src/live', () => ({ useLiveDevices: () => ({}), effStatus: () => 'up' }))
jest.mock('../src/alarms', () => ({ useAlarms: (sel: (s: { active: unknown[]; maint: string[] }) => unknown) => sel({ active: [], maint: [] }), isOpen: () => false }))
jest.mock('../src/collab', () => ({ useMe: (sel: (s: { role: string }) => unknown) => sel({ role: 'admin' }) }))
jest.mock('../src/theme', () => ({ useTheme: (sel: (s: { mode: string; cycle: () => void }) => unknown) => sel({ mode: 'light', cycle: () => {} }) }))
jest.mock('../src/editorStore', () => ({ useEditor: { getState: () => ({ editing: true }) } }))
jest.mock('../src/router', () => ({ navigate: jest.fn(), devicePath: (id: string) => `/perangkat/${id}` }))
jest.mock('../src/editorActions', () => {
  const fake = { id: 'delete', label: 'Hapus', group: 'Ubah', shortcut: 'Ctrl+Shift+V', keywords: '', surfaces: ['menu', 'palette'], enabled: () => true, run: () => {} }
  const { Trash: icon } = jest.requireActual('../src/icons')
  return { editorActions: () => [{ ...fake, icon }], __fake: fake }
})

const fake = jest.requireMock('../src/editorActions').__fake
require('../src/editorPalette')
const { default: CommandPalette } = require('../src/components/CommandPalette')
const { ActionRow } = require('../src/components/editor/kit')
const { actionKbd } = require('../src/editorKeys')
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

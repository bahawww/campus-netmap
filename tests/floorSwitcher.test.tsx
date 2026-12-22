/** @jest-environment @happy-dom/jest-environment */
import { cleanup, render } from '@testing-library/react'
import type { Floor } from '../src/types'

const setLevel = jest.fn()
jest.mock('../src/store', () => ({ useMapStore: (sel: (s: { level: number; setLevel: (n: number) => void }) => unknown) => sel({ level: 0, setLevel }) }))
let phone = false
jest.mock('../src/shell/phone', () => ({ usePhone: () => phone }))
const FloorSwitcher = require('../src/components/FloorSwitcher').default

const floors = [{ level: 0, name: 'Lobi' }, { level: 1, name: 'Lab' }, { level: 2, name: 'Atap' }] as unknown as Floor[]
afterEach(() => { cleanup(); phone = false })

describe('FloorSwitcher', () => {
  it.each([false, true])('judul "Lantai" di atas nomor (ponsel=%s), label tombol tetap berawalan "Lantai N: nama"', (isPhone) => {
    phone = isPhone
    const { container } = render(<FloorSwitcher floors={floors} />)
    const heading = container.querySelector('[data-floor-heading]')
    expect(heading?.textContent).toBe('Lantai')
    const btns = [...container.querySelectorAll('button')]
    expect(heading!.compareDocumentPosition(btns[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(container.querySelector('button[aria-label^="Lantai 1:"]')?.getAttribute('aria-label')).toBe('Lantai 1: Lobi')
    expect(container.querySelectorAll('[data-tone]')).toHaveLength(0)
  })
  it('tones: titik status hanya di lantai bermasalah, kata status masuk aria-label', () => {
    const { container } = render(<FloorSwitcher floors={floors} tones={{ 0: 'ok', 1: 'down', 2: 'offline' }} />)
    const dots = [...container.querySelectorAll('[data-tone]')]
    expect(dots.map((d) => d.getAttribute('data-tone')).sort()).toEqual(['down', 'offline'])
    expect(container.querySelector('button[aria-label^="Lantai 2:"]')?.getAttribute('aria-label')).toBe('Lantai 2: Lab, Mati')
    expect(container.querySelector('button[aria-label^="Lantai 1:"]')?.getAttribute('aria-label')).toBe('Lantai 1: Lobi')
    expect(container.querySelector('button[aria-label^="Lantai 3:"]')?.getAttribute('aria-label')).toBe('Lantai 3: Atap, Terputus')
  })
})

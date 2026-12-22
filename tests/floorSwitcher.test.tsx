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
  it.each([false, true])('rail polos: hanya angka lantai, tanpa judul "Lantai" dan tanpa titik status (ponsel=%s)', (isPhone) => {
    phone = isPhone
    const { container } = render(<FloorSwitcher floors={floors} />)
    expect(container.querySelector('[data-floor-heading]')).toBeNull()
    expect(container.querySelectorAll('[data-tone]')).toHaveLength(0)
    const btns = [...container.querySelectorAll('button')]
    expect(btns.map((b) => b.textContent)).toEqual(['3', '2', '1'])
    expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual(['Lantai 3: Atap', 'Lantai 2: Lab', 'Lantai 1: Lobi'])
  })
})

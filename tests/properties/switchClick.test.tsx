/** @jest-environment @happy-dom/jest-environment */
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Switch } from '../../src/ui/Switch'

afterEach(() => cleanup())

function Harness({ initial = false }: { initial?: boolean }) {
  const [on, setOn] = useState(initial)
  return <Switch label="Mode aktif" value={on} onChange={setOn} />
}

describe('Switch click layering and toggling', () => {
  it('places input[role=switch] above the track with z-1 and disables pointer events on the track', () => {
    render(<Harness initial />)
    const input = screen.getByRole('switch', { name: 'Mode aktif' })
    expect(input.className.split(/\s+/)).toContain('z-1')
    const track = input.nextElementSibling as HTMLElement | null
    expect(track).not.toBeNull()
    expect(track?.getAttribute('aria-hidden')).toBe('true')
    expect(track?.className.split(/\s+/)).toContain('pointer-events-none')
  })

  it('toggles between OFF and ON when clicked', () => {
    render(<Harness />)
    const input = screen.getByRole('switch', { name: 'Mode aktif' }) as HTMLInputElement
    expect(input.checked).toBe(false)
    fireEvent.click(input)
    expect(input.checked).toBe(true)
    fireEvent.click(input)
    expect(input.checked).toBe(false)
  })
})

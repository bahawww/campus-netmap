// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Twin3dControls } from '../src/components/twin3dControls'

describe('Twin3dControls tombol Ukur 3D', () => {
  it('merender tombol Ukur 3D dengan status aria-pressed dan memanggil onRuler saat diklik', () => {
    const onRuler = vi.fn()
    const { rerender } = render(
      <Twin3dControls
        mode="terurai"
        onMode={() => {}}
        explode={1}
        onExplode={() => {}}
        bookmarks={[]}
        onSave={() => {}}
        onGo={() => {}}
        onRemove={() => {}}
        orbiting={false}
        onOrbit={() => {}}
        rulerActive={false}
        onRuler={onRuler}
      />,
    )
    const btn = screen.getByRole('button', { name: 'Ukur 3D' })
    expect(btn.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(btn)
    expect(onRuler).toHaveBeenCalledTimes(1)

    rerender(
      <Twin3dControls
        mode="terurai"
        onMode={() => {}}
        explode={1}
        onExplode={() => {}}
        bookmarks={[]}
        onSave={() => {}}
        onGo={() => {}}
        onRemove={() => {}}
        orbiting={false}
        onOrbit={() => {}}
        rulerActive={true}
        onRuler={onRuler}
      />,
    )
    expect(screen.getByRole('button', { name: 'Ukur 3D' }).getAttribute('aria-pressed')).toBe('true')
  })
})

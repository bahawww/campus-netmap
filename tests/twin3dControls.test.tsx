// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Twin3dControls } from '../src/components/twin3dControls'
import { DEFAULT_SECTION } from '../src/components/twin3dSection'

describe('Twin3dControls bidang potong 3D', () => {
  const baseProps = {
    mode: 'terurai' as const,
    onMode: vi.fn(),
    explode: 1,
    onExplode: vi.fn(),
    bookmarks: [],
    onSave: vi.fn(),
    onGo: vi.fn(),
    onRemove: vi.fn(),
    orbiting: false,
    onOrbit: vi.fn(),
  }

  it('menampilkan tombol Bidang potong dan memicu perubahan state saat diklik', () => {
    const onSection = vi.fn()
    render(<Twin3dControls {...baseProps} section={DEFAULT_SECTION} onSection={onSection} />)
    const btn = screen.getByRole('button', { name: 'Bidang potong' })
    expect(btn.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(btn)
    expect(onSection).toHaveBeenCalledWith({ ...DEFAULT_SECTION, active: true })
    cleanup()
  })

  it('saat aktif, menampilkan kontrol Kotak, Reset, dan slider sumbu X/Y/Z', () => {
    const onSection = vi.fn()
    const onReset = vi.fn()
    render(
      <Twin3dControls
        {...baseProps}
        section={{ ...DEFAULT_SECTION, active: true, box: true }}
        onSection={onSection}
        onResetSection={onReset}
      />,
    )
    expect(screen.getByRole('group', { name: 'Bidang potong 3D' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Kotak' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Potong sumbu Z' }))
    expect(onSection).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(onReset).toHaveBeenCalledTimes(1)
    cleanup()
  })
})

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
    cleanup()
  })
})

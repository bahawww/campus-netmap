// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Twin3dControls } from '../src/components/twin3dControls'
import { DEFAULT_SECTION } from '../src/components/twin3dSection'

afterEach(cleanup)

const props = { mode: 'terurai' as const, onMode: vi.fn(), explode: 1, onExplode: vi.fn(), bookmarks: [], onSave: vi.fn(), onGo: vi.fn(), onRemove: vi.fn(), orbiting: false, onOrbit: vi.fn() }

// Panel memakai permukaan padat (tanpa kaca/blur); className pemanggil sampai ke akar
it('Twin3dControls: akar memakai permukaan padat, className pemanggil tetap diterapkan, tombol aksi tanpa kelas lama', () => {
  render(<Twin3dControls {...props} defaultOpen className="top-26 right-16" section={DEFAULT_SECTION} onSection={vi.fn()} />)
  const root = screen.getByRole('group', { name: 'Kontrol 3D' })
  expect(root.className).not.toContain('nm-map-float')
  for (const cls of ['bg-surface', 'border-hairline', 'rounded-card', 'shadow-2']) expect(root.className).toContain(cls)
  expect(root.className).toContain('top-26')
  for (const b of screen.getAllByRole('button')) expect(b.className).not.toMatch(/\b(?:h-7|rounded-ctl|px-2|text-micro)\b/)
})

// @vitest-environment happy-dom
// dihapus di Fase 4, pengganti: tidak ada, khusus kompilator StyleX
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import * as stylex from '@stylexjs/stylex'
import { Twin3dControls } from '../src/components/twin3dControls'
import { DEFAULT_SECTION } from '../src/components/twin3dSection'
import { mf } from '../src/components/mapFloat'

afterEach(cleanup)

const props = { mode: 'terurai' as const, onMode: vi.fn(), explode: 1, onExplode: vi.fn(), bookmarks: [], onSave: vi.fn(), onGo: vi.fn(), onRemove: vi.fn(), orbiting: false, onOrbit: vi.fn() }
const s = stylex.create({ x: { zIndex: 99 } })

// Panel memakai permukaan padat mf.float (tanpa kaca/blur); className lama dan xstyle tetap sampai ke akar
it('Twin3dControls: akar memakai permukaan padat mf.float, className lama dan xstyle tetap diterapkan, tanpa sisa kelas Tailwind', () => {
  render(<Twin3dControls {...props} defaultOpen className="top-26 right-16" xstyle={s.x} section={DEFAULT_SECTION} onSection={vi.fn()} />)
  const root = screen.getByRole('group', { name: 'Kontrol 3D' })
  expect(root.className).not.toContain('nm-map-float')
  for (const cls of stylex.props(mf.float).className!.split(' ')) expect(root.className).toContain(cls)
  expect(root.className).toContain('top-26')
  expect(root.className).toContain(stylex.props(s.x).className!)
  for (const b of screen.getAllByRole('button')) expect(b.className).not.toMatch(/\b(?:h-7|rounded-ctl|px-2|text-micro)\b/)
})

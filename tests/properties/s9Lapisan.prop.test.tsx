// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { afterEach, expect, test } from 'vitest'
import { Tree } from '../../src/components/editor/lapisan/Tree'
import type { TNode } from '../../src/components/editor/lapisan/model'

afterEach(cleanup)

// Gate S9: xstyle dengan `default: null` menghapus min-width bawaan Astryx (0px -> auto) pada tombol mata/gembok Lapisan
test('tombol mata Lapisan tetap memakai semua kelas gaya bawaan ToggleButton Astryx', () => {
  const node: TNode = { key: 'k', level: 1, kind: 'cat', label: 'Dinding', cat: 'walls' as never }
  render(<>
    <ToggleButton size="sm" isIconOnly isPressed label="Polos" icon={<i />} onPressedChange={() => {}} />
    <Tree label="t" nodes={[node]} selected={new Set()} onActivate={() => {}} onToggle={() => {}} onEye={() => {}} onLock={() => {}} />
  </>)
  const bare = new Set(screen.getByRole('button', { name: 'Polos' }).className.split(/\s+/).filter(Boolean))
  const inTree = new Set(screen.getByRole('button', { name: 'Tampilkan Dinding' }).className.split(/\s+/).filter(Boolean))
  const lost = [...bare].filter((c) => !inTree.has(c))
  expect(lost).toEqual([])
})

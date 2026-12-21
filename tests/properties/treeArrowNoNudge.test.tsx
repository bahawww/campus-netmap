/** @jest-environment @happy-dom/jest-environment */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Tree } from '../../src/components/editor/lapisan/Tree'
import type { TNode } from '../../src/components/editor/lapisan/model'

afterEach(cleanup)

const NODES: TNode[] = [
  { key: 'g-room', kind: 'group', group: 'room', level: 1, label: 'Ruangan', expanded: true },
  { key: 'r-1', kind: 'room', id: 'r1', level: 2, label: 'Lab 1' },
  { key: 'g-dev', kind: 'group', group: 'device', level: 1, label: 'Perangkat', expanded: false },
]

describe('Tree arrow navigation does not bubble to map nudge', () => {
  it('stops propagation on ArrowDown, ArrowUp, ArrowRight, and ArrowLeft', () => {
    const onToggle = jest.fn()
    const onWindowKey = jest.fn()
    window.addEventListener('keydown', onWindowKey)
    try {
      render(
        <Tree
          label="Lapisan"
          nodes={NODES}
          selected={new Set(['r1'])}
          onActivate={jest.fn()}
          onToggle={onToggle}
        />,
      )
      const items = screen.getAllByRole('treeitem')
      act(() => { items[0].focus() })

      fireEvent.keyDown(items[0], { key: 'ArrowDown' })
      fireEvent.keyDown(items[1], { key: 'ArrowRight' })
      fireEvent.keyDown(items[2], { key: 'ArrowRight' })
      fireEvent.keyDown(items[1], { key: 'ArrowLeft' })
      fireEvent.keyDown(items[0], { key: 'ArrowUp' })

      expect(onToggle).toHaveBeenCalledWith(NODES[2])
      expect(onWindowKey).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('keydown', onWindowKey)
    }
  })
})

import { describe, expect, it } from 'vitest'
import { MAX_VISIBLE, useToastStore } from '../src/components/ui/Toast'

describe('toast stack', () => {
  it('shows at most MAX_VISIBLE toasts and drops the oldest', () => {
    useToastStore.setState({ items: [] })
    for (let i = 1; i <= 5; i++) useToastStore.getState().push('info', `m${i}`, 0)
    const items = useToastStore.getState().items
    expect(MAX_VISIBLE).toBe(3)
    expect(items).toHaveLength(3)
    expect(items.map((t) => t.message)).toEqual(['m3', 'm4', 'm5'])
  })
})

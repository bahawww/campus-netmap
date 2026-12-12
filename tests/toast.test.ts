import { describe, expect, it } from 'vitest'
import { MAX_VISIBLE, useToastStore } from '../src/toast'

describe('toast stack', () => {
  it('keeps a sticky toast when ordinary toasts push past the limit', () => {
    useToastStore.setState({ items: [] })
    const sticky = useToastStore.getState().push('error', 'SW-1 mati', { durationMs: 0 })
    for (let i = 0; i < 5; i++) useToastStore.getState().push('info', `t${i}`)
    expect(useToastStore.getState().items.map((t) => t.id)).toContain(sticky)
    expect(useToastStore.getState().items).toHaveLength(MAX_VISIBLE)
    useToastStore.setState({ items: [] })
  })
  it('shows at most MAX_VISIBLE toasts and drops the oldest', () => {
    useToastStore.setState({ items: [] })
    for (let i = 1; i <= 5; i++) useToastStore.getState().push('info', `m${i}`, 0)
    const items = useToastStore.getState().items
    expect(MAX_VISIBLE).toBe(3)
    expect(items).toHaveLength(3)
    expect(items.map((t) => t.message)).toEqual(['m3', 'm4', 'm5'])
  })
})

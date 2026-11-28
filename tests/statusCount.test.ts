import { describe, expect, it } from 'vitest'
import { buildingHealth, countStatus, type LiveState } from '../src/live'

const L = (status: 'up' | 'down'): LiveState => ({ status, since: 0, last: 0 })
const dev = (id: string, sim = false, status: 'up' | 'down' = 'up') => ({ id, status, sim })

describe('countStatus', () => {
  it('memisahkan up, down, dan tanpa data; monitored = up + down', () => {
    const c = countStatus([dev('a'), dev('b'), dev('c'), dev('s', true, 'down')], { a: L('up'), b: L('down') })
    expect(c).toEqual({ up: 1, down: 2, none: 1, total: 4, monitored: 3 })
  })
  it('daftar kosong menghasilkan semua nol', () => {
    const c = countStatus([], {})
    expect(c).toEqual({ up: 0, down: 0, none: 0, total: 0, monitored: 0 })
    expect(buildingHealth(c)).toBe('unknown')
  })
  it('kesehatan gedung', () => {
    expect(buildingHealth(countStatus([dev('a')], {}))).toBe('unknown')
    expect(buildingHealth(countStatus([dev('a')], { a: L('down') }))).toBe('down')
    expect(buildingHealth(countStatus([dev('a'), dev('b')], { a: L('down') }))).toBe('down')
    expect(buildingHealth(countStatus([dev('a'), dev('b')], { a: L('down'), b: L('up') }))).toBe('warning')
    expect(buildingHealth(countStatus([dev('a')], { a: L('up') }))).toBe('online')
    expect(buildingHealth(countStatus([dev('a'), dev('b')], { a: L('up') }))).toBe('online')
  })
})

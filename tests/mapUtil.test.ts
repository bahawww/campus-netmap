import { describe, expect, it } from 'vitest'
import { utilBucket } from '../src/mapPalette'

describe('utilBucket', () => {
  it('memetakan persentase utilisasi ke tingkat visual peta', () => {
    expect(utilBucket(0)).toBe('normal')
    expect(utilBucket(59.9)).toBe('normal')
    expect(utilBucket(60)).toBe('warn')
    expect(utilBucket(85)).toBe('warn')
    expect(utilBucket(85.1)).toBe('crit')
    expect(utilBucket(100)).toBe('crit')
  })

  it('mengembalikan none bila nilai hilang atau tidak valid', () => {
    expect(utilBucket(undefined)).toBe('none')
    expect(utilBucket(null)).toBe('none')
    expect(utilBucket(Number.NaN)).toBe('none')
    expect(utilBucket(Number.POSITIVE_INFINITY)).toBe('none')
    expect(utilBucket(-5)).toBe('none')
  })
})

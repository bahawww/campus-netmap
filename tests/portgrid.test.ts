import { describe, expect, it } from 'vitest'
import { portConflict, portKey } from '../src/links'

describe('label port', () => {
  it('menormalkan trim, huruf kecil, dan spasi', () => {
    expect(portKey('  Gi1/0/1 ')).toBe('gi1/0/1')
    expect(portKey('Ether   1')).toBe('ether 1')
    expect(portKey(undefined)).toBe('')
  })
  it('modul berbeda dengan nomor akhir sama tidak bentrok', () => {
    expect(portConflict(['Gi1/0/1', 'Gi2/0/1'])).toBe(false)
  })
  it('label sama persis bentrok', () => {
    expect(portConflict(['Gi1/0/1', ' gi1/0/1'])).toBe(true)
  })
})

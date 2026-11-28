import { describe, expect, it } from 'vitest'
import { readQueryParam, writeQueryParam } from '../src/router'

describe('query string helpers (useQueryState)', () => {
  it('readQueryParam membaca nilai valid dan mengembalikan default saat kosong atau tidak valid', () => {
    expect(readQueryParam('', 'hari', '7', ['7', '30'] as const)).toBe('7')
    expect(readQueryParam('?hari=30', 'hari', '7', ['7', '30'] as const)).toBe('30')
    expect(readQueryParam('?hari=90', 'hari', '7', ['7', '30'] as const)).toBe('7')
    expect(readQueryParam('?hari=', 'hari', '7', ['7', '30'] as const)).toBe('7')
    expect(readQueryParam('?view=topologi&node=sw-1', 'view', 'peta', ['peta', 'topologi'] as const)).toBe('topologi')
    expect(readQueryParam('?q=core', 'q', '')).toBe('core')
  })

  it('writeQueryParam menulis param non-default dan menghapus param saat kembali ke default', () => {
    expect(writeQueryParam('', 'hari', '30', '7')).toBe('?hari=30')
    expect(writeQueryParam('?hari=30', 'hari', '7', '7')).toBe('')
    expect(writeQueryParam('?hari=30', 'hari', '', '7')).toBe('')
  })

  it('writeQueryParam mempertahankan parameter URL lain (mis. ?node= saat ganti ?view=)', () => {
    expect(writeQueryParam('?node=sw-1&b=gd-a', 'view', 'topologi', 'peta')).toBe('?node=sw-1&b=gd-a&view=topologi')
    expect(writeQueryParam('?node=sw-1&view=topologi&b=gd-a', 'view', 'peta', 'peta')).toBe('?node=sw-1&b=gd-a')
    expect(writeQueryParam('?view=topologi', 'view', 'peta', 'peta')).toBe('')
  })
})

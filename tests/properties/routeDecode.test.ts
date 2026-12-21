import { resolveRoute } from '../../src/routes/table'

describe('resolveRoute malformed URI handling', () => {
  it.each([
    '/perangkat/%zz',
    '/alarm/%zz',
    '/akses/%zz',
    '/laporan/%zz',
  ])('returns null without throwing for %s', (path) => {
    expect(() => resolveRoute(path)).not.toThrow()
    expect(resolveRoute(path)).toBeNull()
  })

  it('still decodes valid percent-encoded detail segments', () => {
    expect(resolveRoute('/perangkat/sw%201')).toEqual({ name: 'devices', id: 'sw 1' })
  })
})

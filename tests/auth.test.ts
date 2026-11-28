import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

// clientIp & safeReturnTo murni: db.ts ikut terimpor, jadi arahkan ke direktori sementara dulu
let clientIp: typeof import('../server/auth.ts').clientIp
let safeReturnTo: typeof import('../server/auth.ts').safeReturnTo
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-auth-'))
  ;({ clientIp, safeReturnTo } = await import('../server/auth.ts'))
})
afterEach(() => { delete process.env.NETMAP_TRUST_PROXY })

const req = (peer: string, xff?: string) => ({ headers: xff ? { 'x-forwarded-for': xff } : {}, socket: { remoteAddress: peer } }) as never

describe('safeReturnTo', () => {
  it('menerima path relatif lokal beserta query string', () => {
    expect(safeReturnTo('/digital-twin?node=sw-1&view=topologi')).toBe('/digital-twin?node=sw-1&view=topologi')
    expect(safeReturnTo('/laporan?hari=30')).toBe('/laporan?hari=30')
    expect(safeReturnTo('/perangkat/sw-core')).toBe('/perangkat/sw-core')
  })

  it('menolak URL eksternal, protocol-relative, backslash, CRLF, dan loop login/logout', () => {
    for (const bad of [
      '',
      null,
      undefined,
      'https://evil.example/x',
      'http://evil.example',
      '//evil.example/x',
      '/.//evil.example',
      '/..//evil.example',
      '/a/../..//evil.example',
      '/\\evil.example',
      '/login',
      '/login/',
      '/login?returnTo=/alarm',
      '/logout',
      '/logout/',
      '/alarm\r\nSet-Cookie: a=1',
      '/alarm\tfoo',
      'javascript:alert(1)',
    ]) {
      expect(safeReturnTo(bad)).toBe('/')
    }
  })
})

describe('clientIp', () => {
  it('peer privat/loopback: x-forwarded-for dipercaya', () => {
    for (const p of ['127.0.0.1', '::1', '10.1.2.3', '172.16.0.9', '172.31.255.1', '192.168.1.5', 'fd12:3456::1', '::ffff:10.80.1.251', '::ffff:127.0.0.1'])
      expect(clientIp(req(p, '203.0.113.7, 10.0.0.1'))).toBe('203.0.113.7')
  })
  it('peer publik: x-forwarded-for diabaikan (tak bisa dipalsukan)', () => {
    for (const p of ['203.0.113.9', '172.32.0.1', '172.15.0.1', '2001:db8::1', '::ffff:8.8.8.8'])
      expect(clientIp(req(p, '1.2.3.4'))).toBe(p)
  })
  it('tanpa header: alamat peer', () => expect(clientIp(req('10.0.0.2'))).toBe('10.0.0.2'))
  it('NETMAP_TRUST_PROXY=1 selalu percaya, =0 tidak pernah', () => {
    process.env.NETMAP_TRUST_PROXY = '1'
    expect(clientIp(req('203.0.113.9', '1.2.3.4'))).toBe('1.2.3.4')
    process.env.NETMAP_TRUST_PROXY = '0'
    expect(clientIp(req('127.0.0.1', '1.2.3.4'))).toBe('127.0.0.1')
  })
})

import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

// clientIp & safeReturnTo murni: db.ts ikut terimpor, jadi arahkan ke direktori sementara dulu
let auth: typeof import('../server/auth.ts').auth
let clientIp: typeof import('../server/auth.ts').clientIp
let safeReturnTo: typeof import('../server/auth.ts').safeReturnTo
let loginPage: typeof import('../server/auth.ts').loginPage
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-auth-'))
  ;({ auth, clientIp, safeReturnTo, loginPage } = await import('../server/auth.ts'))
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

describe('halaman server (login)', () => {
  it('loginPage: split 2 kolom, SVG inline denah + 3 titik status, logo di atas judul, responsif & reduced-motion', () => {
    const html = loginPage('User atau password salah', '/alarm?state=open')
    expect(html).toContain('sinkron dengan tokens.css')
    expect(html).toContain('class="login-split"')
    expect(html).toContain('class="login-pane"')
    expect(html).toContain('class="login-art"')
    expect(html).toContain('<svg class="campus-svg"')
    expect(html).toContain('pulse-ring pulse-ok')
    expect(html).toContain('pulse-ring pulse-warn')
    expect(html).toContain('pulse-ring pulse-err')
    expect(html).toMatch(/src="\/favicon\.svg"[^>]*>\s*<h1>NetTwin Kampus<\/h1>/)
    expect(html).toContain('border-radius:18px')
    expect(html).toContain('--field:#F5F5F7')
    expect(html).toContain('--cta:#0071E3')
    expect(html).toContain('border-radius:980px')
    expect(html).toContain('@media(prefers-color-scheme:dark)')
    expect(html).toContain('@media(max-width:719.98px)')
    expect(html).toContain('.login-art{display:none}')
    expect(html).toContain('@media(prefers-reduced-motion:reduce)')
    expect(html).toContain('animation:none!important')
    expect(html).not.toContain('backdrop-filter')
    // Atribut form & alert wajib tetap persis
    expect(html).toContain('toolname="login"')
    expect(html).toContain('tooldescription="Sign in to NetTwin Kampus with username and password."')
    expect(html).toContain('name="user" autocomplete="username" autofocus required')
    expect(html).toContain('name="pass" type="password" autocomplete="current-password" required')
    expect(html).toContain('role="alert"')
    expect(html).toContain('name="returnTo" value="/alarm?state=open"')
  })

  it('semua hex CSS di halaman server sinkron dengan src/formwork/tokens.css', () => {
    const tokens = readFileSync(new URL('../src/formwork/tokens.css', import.meta.url), 'utf8')
    const tokenHexes = new Set([...tokens.matchAll(/#[0-9a-fA-F]{6}\b/g)].map((m) => m[0].toUpperCase()))
    const html = loginPage('')
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? ''
    const used = [...style.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0].toUpperCase())
    expect(used.length).toBeGreaterThan(0)
    const stray = used.filter((h) => !tokenHexes.has(h))
    expect(stray).toEqual([])
  })
})

describe('/healthz', () => {
  const runHealthz = (checkDb?: () => unknown) => {
    let mw: ((req: unknown, res: unknown, next: () => void) => unknown) | undefined
    auth({ NETMAP_USER: 'admin', NETMAP_PASS: 'sandi-tes-123' }, checkDb).install({
      middlewares: { use: (a: unknown, b?: unknown) => { if (typeof a === 'function') mw = a as typeof mw; else if (typeof b === 'function') mw = b as typeof mw } },
      httpServer: null,
      config: { root: '.', publicDir: '.', build: { outDir: 'dist' }, logger: { info: () => undefined, warn: () => undefined, error: () => undefined } },
    })
    let status = 0, body = ''
    mw!({ url: '/healthz', method: 'GET', headers: {} }, { writeHead: (code: number) => { status = code }, end: (s = '') => { body = String(s) } }, () => undefined)
    return { status, body }
  }

  it('mengembalikan 200 ok saat DB sehat', () => {
    expect(runHealthz()).toEqual({ status: 200, body: 'ok' })
  })

  it('mengembalikan 503 saat query DB gagal', () => {
    expect(runHealthz(() => { throw new Error('db rusak') })).toEqual({ status: 503, body: 'db error' })
  })
})

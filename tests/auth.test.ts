import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

// clientIp & safeReturnTo murni: db.ts ikut terimpor, jadi arahkan ke direktori sementara dulu
let clientIp: typeof import('../server/auth.ts').clientIp
let safeReturnTo: typeof import('../server/auth.ts').safeReturnTo
let loginPage: typeof import('../server/auth.ts').loginPage
let accountPage: typeof import('../server/auth.ts').accountPage
let adminPage: typeof import('../server/auth.ts').adminPage
let users: typeof import('../server/auth.ts').users
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-auth-'))
  ;({ clientIp, safeReturnTo, loginPage, accountPage, adminPage, users } = await import('../server/auth.ts'))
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

describe('halaman server (login, akun, admin)', () => {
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

  it('accountPage dan adminPage mempertahankan struktur form, atribut WebMCP, dan kontrak tabel', () => {
    const id = users.add('budi', 'Budi Santoso', 'admin', 'password123')
    const me = { id, username: 'budi', name: 'Budi Santoso', role: 'admin' as const }

    const acc = accountPage(me, 'Kata sandi sekarang salah', false)
    expect(acc).toContain('toolname="change_password"')
    expect(acc).toContain('tooldescription="Change the current user&#39;s password."'.replace('&#39;', "'"))
    expect(acc).toContain('name="old" type="password"')
    expect(acc).toContain('autocomplete="current-password" required')
    expect(acc).toContain('name="pass" type="password"')
    expect(acc).toContain('autocomplete="new-password" required')
    expect(acc).toContain('role="alert"')

    const adm = adminPage(me, 'Pengguna budi ditambahkan', true)
    for (const tool of [
      'admin_add_user',
      'admin_set_user_role',
      'admin_reset_user_password',
      'admin_toggle_user_status',
      'admin_delete_user',
    ]) {
      expect(adm).toContain(`toolname="${tool}"`)
    }
    expect(adm).toContain('<thead>')
    expect(adm).toContain('<tbody>')
    expect(adm).toMatch(new RegExp(`class="w">budi</span>[\\s\\S]*?name="id" value="${id}"`))
  })
})

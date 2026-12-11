import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

// clientIp & safeReturnTo murni: db.ts ikut terimpor, jadi arahkan ke direktori sementara dulu
let clientIp: typeof import('../server/auth.ts').clientIp
let safeReturnTo: typeof import('../server/auth.ts').safeReturnTo
let loginPage: typeof import('../server/auth.ts').loginPage
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-auth-'))
  ;({ clientIp, safeReturnTo, loginPage } = await import('../server/auth.ts'))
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
  it('loginPage: satu kolom tengah, logo di kiri judul, error terkait lewat aria-describedby, responsif & reduced-motion', () => {
    const html = loginPage('Nama pengguna atau kata sandi salah', '/alarm?state=open')
    expect(html).toContain('sinkron dengan tokens.css')
    expect(html).toContain('class="login"')
    expect(html).not.toContain('login-art')
    // Opsi F: satu-satunya SVG adalah deretan gedung isometrik (hiasan) di dasar halaman, di luar form
    expect(html.match(/<svg/g)?.length).toBe(1)
    expect(html).toMatch(/<\/form><svg class="skyline" viewBox="0 0 1200 200" aria-hidden="true" focusable="false">/)
    expect(html).not.toContain('class="eye"')
    expect(html).not.toContain('topo-img')
    expect(html).toMatch(/<div class="brand"><img class="brand-logo" src="\/favicon\.svg"[^>]*><h1>NetTwin Kampus<\/h1>/)
    expect(html).toContain('border-radius:16px')
    expect(html).toContain('--field:#F5F6F8')
    expect(html).toContain('--cta:#4962D1')
    expect(html).toContain('border-radius:980px')
    expect(html).toContain('@media(prefers-color-scheme:dark)')
    expect(html).toContain('@media(max-width:719.98px)')
    expect(html).toContain('@media(prefers-reduced-motion:reduce)')
    expect(html).toContain('animation:none!important')
    expect(html).not.toContain('backdrop-filter')
    // Atribut form & alert wajib tetap persis
    expect(html).toContain('toolname="login"')
    expect(html).toContain('tooldescription="Sign in to NetTwin Kampus with username and password."')
    expect(html).toContain('name="user" autocomplete="username" autofocus required')
    expect(html).toContain('name="pass" type="password" autocomplete="current-password" required')
    // P16: lihat kata sandi, bantuan, badge Alpha, kartu di atas dan 48px di mobile
    expect(html).toContain('aria-label="Tampilkan kata sandi" aria-pressed="false"')
    expect(html).toMatch(/<button type="button" class="reveal" aria-controls="login-pass"[^>]*>Tampilkan<\/button>/)
    // Tidak ada alur reset mandiri: "Lupa kata sandi?" membuka petunjuk untuk menghubungi admin jaringan
    expect(html).toMatch(/<div class="pw-head"><label for="login-pass">Kata sandi<\/label><button type="button" class="forgot" aria-expanded="false" aria-controls="login-forgot"[^>]*>Lupa kata sandi\?<\/button><\/div>/)
    expect(html).toContain('<p id="login-forgot" class="hint" hidden>Kata sandi dan akun diatur oleh admin jaringan. Hubungi admin untuk mengatur ulang kata sandi.</p>')
    expect(html).not.toMatch(/href="[^"]*(reset|lupa|forgot)/i)
    expect(html).toContain('<span class="stage" id="stage" hidden>Alpha</span>')
    expect(html).toContain('>Nama pengguna<input')
    expect(html).toContain('@media(max-width:639.98px){main.login{place-items:start center;padding:48px 16px calc(var(--sky)/6 + 24px)}}')
    expect(html).toContain('main.login{--sky:clamp(720px,100vw,1440px);padding-bottom:calc(var(--sky)/6 + 24px)}')
    expect(html).toContain('form.box input,form.box button[type=submit]{min-height:48px}')
    expect(html).toContain('<button type="submit">Masuk</button>')
    expect(html).toContain('role="alert"')
    expect(html).toContain('id="login-err"')
    expect(html).toContain('aria-describedby="login-err"')
    expect(html).toContain("onsubmit=\"var b=this.querySelector('button[type=submit]');b.disabled=true")
    expect(html).toContain('name="returnTo" value="/alarm?state=open"')
  })

  it('opsi F: gedung isometrik dengan AP di atap dan tautan nirkabel putus-putus, warna ikut aksen', () => {
    const html = loginPage('')
    const svg = /<svg class="skyline"[\s\S]*?<\/svg>/.exec(html)?.[0] ?? ''
    expect(svg.match(/class="ap"/g)?.length).toBe(8)
    expect(svg.match(/class="link"/g)?.length).toBe(7)
    expect(svg.match(/class="t"/g)?.length).toBe(8)
    // Tanpa warna bawaan di dalam SVG: semua lewat currentColor = var(--acc2)
    expect(svg).not.toMatch(/fill="#|stroke="#|style=/)
    expect(html).toContain('stroke-dasharray:4 6')
    expect(html).toContain('color:var(--acc2);pointer-events:none')
    // Semua koordinat tetap di dalam viewBox
    for (const [, x, y] of svg.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) {
      expect(+x).toBeGreaterThanOrEqual(0); expect(+x).toBeLessThanOrEqual(1200)
      expect(+y).toBeGreaterThanOrEqual(0); expect(+y).toBeLessThanOrEqual(200)
    }
    expect(svg.length).toBeLessThan(20000)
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

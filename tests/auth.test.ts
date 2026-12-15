import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

// clientIp & safeReturnTo murni: db.ts ikut terimpor, jadi arahkan ke direktori sementara dulu
let clientIp: typeof import('../server/auth.ts').clientIp
let safeReturnTo: typeof import('../server/auth.ts').safeReturnTo
let loginPage: typeof import('../server/auth.ts').loginPage
let ICON_V: string
let pruneFails: typeof import('../server/auth.ts').pruneFails
let noteFail: typeof import('../server/auth.ts').noteFail
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-auth-'))
  ;({ clientIp, safeReturnTo, loginPage, ICON_V, pruneFails, noteFail } = await import('../server/auth.ts'))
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
    // Opsi F: dua SVG saja, logo Cermin Kembar di judul dan deretan gedung isometrik (hiasan) di dasar halaman
    expect(html.match(/<svg/g)?.length).toBe(2)
    expect(html).toMatch(/<\/form><svg class="skyline" viewBox="0 0 1200 200" aria-hidden="true" focusable="false">/)
    expect(html).not.toContain('class="eye"')
    expect(html).not.toContain('topo-img')
    // Logo ditanam langsung (bukan /favicon.svg) supaya cache browser tidak menampilkan logo kubus lama
    expect(html).toMatch(/<div class="brand"><svg class="brand-logo" viewBox="0 0 64 64" width="40" height="40" aria-hidden="true" focusable="false">[^]*?<\/svg><h1>NetTwin Kampus<\/h1>/)
    expect(html).toContain('M29.6 5.4L29.6 58.6L7.75 46L7.75 18Z')
    expect(html).toContain('M34.4 5.4L56.25 18L56.25 46L34.4 58.6ZM39.86 45.3L50.79 39L50.79 25L39.86 18.7Z')
    expect(html).not.toContain('<img class="brand-logo"')
    expect(html).toContain('.brand-logo{width:40px;height:40px;display:block;flex:none;fill:var(--acc)}')
    // Ikon tab memakai ?v= agar browser mengambil logo baru, bukan salinan lama di cache
    expect(html).toContain(`href="/favicon.svg?v=${ICON_V}"`)
    expect(html).toContain(`href="/favicon.ico?v=${ICON_V}"`)
    expect(html).toContain(`href="/apple-touch-icon.png?v=${ICON_V}"`)
    expect(html).toContain('border-radius:18px')
    expect(html).toContain('--field:#FFFFFF')
    expect(html).toContain('--cta:#0071E3')
    expect(html).toContain('border-radius:980px')
    expect(html).toContain('@media(prefers-color-scheme:dark)')
    expect(html).toContain('@media(max-width:719.98px)')
    expect(html).toContain('@media(prefers-reduced-motion:reduce)')
    expect(html).toContain('animation:none!important')
    expect(html).not.toContain('backdrop-filter')
    // Atribut form & alert wajib tetap persis
    expect(html).toContain('toolname="login"')
    expect(html).toContain('tooldescription="Sign in to NetTwin Kampus with username and password."')
    // Setelah galat: nama tetap terisi, fokus di kata sandi
    expect(html).toContain('name="user" autocomplete="username" required placeholder="mis. budi" value=""')
    expect(html).toContain('name="pass" type="password" autocomplete="current-password" autofocus required')
    expect(loginPage('salah', '/', 'budi"<')).toContain('value="budi&#34;&#60;"')
    expect(loginPage('')).toContain('name="user" autocomplete="username" autofocus required')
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

  it('satu biru: tombol halaman server = isi tombol utama tema netmap (#0071E3), aksen = --color-accent tema (#0066CC)', () => {
    const theme = readFileSync(new URL('../src/themes/netmap/netmap.css', import.meta.url), 'utf8')
    const accent = /--color-accent: light-dark\((#[0-9a-fA-F]{6})/.exec(theme)![1].toUpperCase()
    const cta = /\.astryx-button\[data-variant="primary"\]\):where\(:scope\[data-theme="light"\] \*\):where\(:not\(:scope \[data-astryx-media\] \*\)\) \{\s*background-color: (#[0-9a-fA-F]{6});/.exec(theme)![1].toUpperCase()
    const style = /<style>([\s\S]*?)<\/style>/.exec(loginPage(''))?.[1] ?? ''
    expect(style).toContain(`--cta:${cta}`)
    expect(style).toContain(`--acc:${accent}`)
    expect(style).not.toContain('#4962D1')
  })
})

describe('hitungan login gagal', () => {
  it('entri yang jendelanya lewat dibersihkan, yang masih berjalan tetap', () => {
    const base = pruneFails(Number.MAX_SAFE_INTEGER) // kosongkan sisa test lain
    expect(base).toBe(0)
    for (let i = 0; i < 50; i++) noteFail(`u:uji-${i}`)
    expect(pruneFails()).toBe(50) // jendela 15 menit masih berjalan
    expect(pruneFails(Date.now() + 15 * 60_000 + 1)).toBe(0)
  })

  it('map tidak tumbuh tanpa batas: entri kedaluwarsa disapu saat lewat 10.000', () => {
    const real = Date.now
    try {
      Date.now = () => 0
      for (let i = 0; i < 10_000; i++) noteFail(`ip:lama-${i}`)
      Date.now = () => 16 * 60_000 // semua entri di atas sudah kedaluwarsa
      noteFail('ip:baru-1') // entri ke-10.001 memicu pembersihan
      expect(pruneFails(0)).toBe(1) // pruneFails(0) tidak menghapus apa pun di sini, hanya membaca ukuran
    } finally { Date.now = real }
    pruneFails(Number.MAX_SAFE_INTEGER)
  })
})

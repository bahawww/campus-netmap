import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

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
  it('loginPage L3 "Cermin": kartu tengah, error terkait lewat aria-describedby, responsif & reduced-motion', () => {
    const html = loginPage('Nama pengguna atau kata sandi salah', '/alarm?state=open')
    expect(html).toContain('sinkron dengan token semantik di app/globals.css')
    expect(html).toContain('<main class="login">')
    expect(html).not.toContain('login-art')
    // Dua SVG saja: garis logo besar di belakang kartu (hiasan) dan tanda logo di baris merek
    expect(html.match(/<svg/g)?.length).toBe(2)
    expect(html).toMatch(/<main class="login"><svg class="mirror" viewBox="0 0 64 64" aria-hidden="true" focusable="false">[^]*?<\/svg><form class="box"/)
    expect(html).not.toContain('skyline')
    expect(html).not.toContain('class="eye"')
    expect(html).not.toContain('topo-img')
    // Baris merek: logo Cermin Kembar (path sama dengan public/favicon.svg), nama app, judul halaman "Masuk"
    expect(html).toMatch(/<div class="brand"><svg class="brand-logo" viewBox="0 0 64 64" width="28" height="28" aria-hidden="true" focusable="false">[^]*?<\/svg><span class="brand-name">Campus NetMap<\/span>/)
    expect(html).toContain('M29.6 5.4L29.6 58.6L7.75 46L7.75 18Z')
    expect(html).toContain('M34.4 5.4L56.25 18L56.25 46L34.4 58.6ZM39.86 45.3L50.79 39L50.79 25L39.86 18.7Z')
    expect(html).not.toContain('<img class="brand-logo"')
    expect(html).toContain('.brand-logo{width:28px;height:28px;display:block;flex:none;fill:var(--color-brand)}')
    expect(html).toContain('<h1>Masuk</h1><p class="sub">Pantau jaringan kampus dalam satu peta.</p>')
    // Ikon & font pakai query versi supaya cache lama tidak tertahan
    expect(html).toContain(`href="/favicon.svg?v=${ICON_V}"`)
    expect(html).toContain(`href="/favicon.ico?v=${ICON_V}"`)
    expect(html).toContain(`href="/apple-touch-icon.png?v=${ICON_V}"`)
    // Kartu: 420, latar halaman, garis 1px, radius 16, padding 40, tanpa bayangan
    expect(html).toContain('form.box{width:min(420px,100%);margin:0;padding:40px;background:var(--color-canvas);border:1px solid var(--color-line);border-radius:16px}')
    expect(html).not.toMatch(/box-shadow:(?!0 0 0 3px var\(--color-focus-ring\))/)
    expect(html).not.toContain('--elev')
    // Isian 48 kapsul garis field-border, fokus aksen + ring 3px; tombol Masuk 48 kapsul tinta
    expect(html).toContain('form.box input{width:100%;height:48px;margin:0;padding:0 16px;border:1px solid var(--color-line-input);border-radius:980px;background:var(--color-canvas)}')
    // Fokus memakai selektor form.box input:focus supaya mengalahkan garis field-border (dulu garis aksen kalah spesifisitas)
    expect(html).toContain('form.box input:focus{outline:none;border-color:var(--color-interactive);box-shadow:0 0 0 3px var(--color-focus-ring)}')
    expect(html).not.toMatch(/(^|[}\n])input:focus\{/)
    // Mockup L3: nama app 15/20 jarak 10 dari logo; titik sandi berjarak 2px; Tampilkan 16px dari tepi isian; jarak ke tombol Masuk = jarak antar isian (20)
    expect(html).toContain('form.box .brand{display:flex;align-items:center;gap:12px}')
    expect(html).toContain('form.box .brand-name{font-size:14px;line-height:20px;font-weight:500')
    expect(html).toContain('form.box .pw input[type=password]{letter-spacing:2px}')
    expect(html).toContain('form.box .pw .reveal{position:absolute;top:8px;right:4px;height:32px;padding:0 12px;')
    expect(html).toContain('form.box button[type=submit]{height:48px;padding:0 20px;border:0;border-radius:980px;background:var(--color-action);color:var(--color-on-action)')
    // Inter 400/500 saja, tanpa gradien/kaca
    expect(html).not.toMatch(/font-weight:\s*[6-9]00/)
    expect(html).not.toMatch(/gradient|backdrop-filter/)
    expect(html).toContain('@media(prefers-color-scheme:dark)')
    expect(html).toContain('@media(max-width:767.98px){main.login{align-items:flex-start;padding:64px 24px 24px}form.box{padding:0;border:0;background:none}form.box h1{margin-top:24px}')
    expect(html).toContain('footer.lfoot{flex-direction:column;align-items:center;gap:4px;padding:16px 24px 28px}')
    expect(html).toContain('@media(prefers-reduced-motion:reduce)')
    expect(html).toContain('animation:none!important')
    // Form login terdaftar sebagai tool deklaratif (atribut toolname/tooldescription)
    expect(html).toContain('toolname="login"')
    expect(html).toContain('tooldescription="Sign in to Campus NetMap with username and password."')
    // Galat: nama pengguna tetap terisi, fokus ke kata sandi; tanpa galat: fokus ke nama pengguna
    expect(html).toContain('<label for="login-user">Nama pengguna</label><input id="login-user" name="user" autocomplete="username" required placeholder="mis. budi" value=""')
    expect(html).toContain('name="pass" type="password" autocomplete="current-password" autofocus required')
    expect(loginPage('salah', '/', 'budi"<')).toContain('value="budi&#34;&#60;"')
    expect(loginPage('')).toContain('name="user" autocomplete="username" autofocus required')
    // Tombol teks Tampilkan/Sembunyikan di dalam isian kata sandi
    expect(html).toContain('aria-label="Tampilkan kata sandi" aria-pressed="false"')
    expect(html).toMatch(/<span class="pw"><input id="login-pass"[^>]*><button type="button" class="reveal" aria-controls="login-pass"[^>]*>Tampilkan<\/button><\/span>/)
    // "Lupa kata sandi?" di kanan label: tidak ada alur reset mandiri, jadi tombol membuka petunjuk jujur ke admin (tanpa tautan palsu)
    expect(html).toMatch(/<div class="pw-head"><label for="login-pass">Kata sandi<\/label><button type="button" class="forgot" aria-expanded="false" aria-controls="login-forgot"[^>]*>Lupa kata sandi\?<\/button><\/div>/)
    expect(html).toContain('<p id="login-forgot" class="hint" hidden>Kata sandi dan akun diatur oleh admin jaringan. Hubungi admin untuk mengatur ulang kata sandi.</p>')
    expect(html).not.toMatch(/href="[^"]*(reset|lupa|forgot)/i)
    expect(html).not.toMatch(/<a\s/)
    expect(html).toContain('<span class="stage" id="stage" hidden>Alpha</span>')
    // Kaki halaman
    expect(html).toContain('</main><footer class="lfoot"><span>Politeknik Negeri Semarang</span><span>Butuh akses? Hubungi admin jaringan</span></footer>')
    expect(html).toContain('<button type="submit">Masuk</button>')
    expect(html).toContain('role="alert"')
    expect(html).toContain('id="login-err"')
    expect(html).toContain('aria-describedby="login-err"')
    expect(html).toContain("onsubmit=\"var b=this.querySelector('button[type=submit]');b.disabled=true")
    expect(html).toContain('name="returnTo" value="/alarm?state=open"')
    // Keluar/ganti akun mendarat di /login: hapus cache peran dan dokumen Yjs IndexedDB supaya peta tidak menyeberang
    expect(html).toContain("localStorage.removeItem('fw.me.role')")
    expect(html).toContain("indexedDB.deleteDatabase('netmap-offline')")
  })

  it('L3 "Cermin": garis luar logo di belakang kartu, stroke warna garis 0.18, tinggi 132%, pindah ke bawah tombol di HP', () => {
    const html = loginPage('')
    const svg = /<svg class="mirror"[\s\S]*?<\/svg>/.exec(html)?.[0] ?? ''
    const favicon = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8')
    const num = (d: string) => d.match(/-?[\d.]+/g)!.map(Number)
    const paths = (s: string) => [...s.matchAll(/ d="([^"]+)"/g)].map((m) => num(m[1]))
    expect(paths(svg)).toEqual(paths(favicon))
    expect(svg).toContain('viewBox="0 0 64 64"')
    // Tanpa warna bawaan di dalam SVG: garis lewat CSS (stroke var(--line))
    expect(svg).not.toMatch(/fill="|stroke="|style=/)
    expect(html).toContain('main.login .mirror{position:absolute;left:50%;top:50%;z-index:-1;display:block;width:auto;height:132%;aspect-ratio:1;transform:translate(-50%,-50%);fill:none;stroke:var(--color-line);stroke-width:.18;pointer-events:none}')
    expect(html).toContain('main.login .mirror{top:auto;bottom:10%;height:30%;transform:translateX(-50%)}')
  })

  it('variabel CSS halaman server = token B di app/globals.css (terang dan gelap); tombol utama = tinta, gelap = putih teks hitam', () => {
    const globals = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8')
    const pair = (name: string) => {
      const m = new RegExp(`--${name}: light-dark\\((#[0-9A-Fa-f]{6}|rgb\\([^)]*\\)), (#[0-9A-Fa-f]{6}|rgb\\([^)]*\\))\\)`).exec(globals)
      if (!m) throw new Error(`token ${name} tidak ditemukan`)
      return [m[1], m[2]]
    }
    const tokens = [
      'color-canvas', 'color-surface-subtle', 'color-surface-hover', 'color-fg', 'color-fg-muted',
      'color-fg-subtle', 'color-fg-disabled', 'color-line', 'color-line-input', 'color-interactive',
      'color-focus-ring', 'color-action', 'color-on-action', 'color-brand', 'color-status-warn', 'color-status-warn-surface', 'color-status-danger',
    ]
    const style = /<style>([\s\S]*?)<\/style>/.exec(loginPage(''))?.[1] ?? ''
    const vars = (block: string) => Object.fromEntries([...block.matchAll(/--([a-z-]+):([^;}]+)/g)].map((m) => [m[1], m[2]]))
    const light = vars(/:root\{([^}]*)\}/.exec(style)![1])
    const dark = vars(/\.dark\{([^}]*)\}/.exec(style)![1])
    expect(Object.keys(light).sort()).toEqual([...tokens].sort())
    expect(Object.keys(dark).sort()).toEqual([...tokens].sort())
    for (const token of tokens) {
      const [l, d] = pair(token)
      expect([token, light[token]]).toEqual([token, l])
      expect([token, dark[token]]).toEqual([token, d])
    }
    expect(light['color-action']).toBe('#171717')
    expect(dark['color-action']).toBe('#FAFAFA')
    expect(dark['color-on-action']).toBe('#0A0A0A')
    expect(dark['color-line']).toBe('#262626')
    expect(style).not.toContain('#2B4FD6')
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

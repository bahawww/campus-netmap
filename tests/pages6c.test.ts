import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
const PAGES = [
  ['src/screens/Laporan.tsx', readFileSync(new URL('../src/screens/Laporan.tsx', import.meta.url), 'utf8')],
  ['src/screens/Access.tsx', readFileSync(new URL('../src/screens/Access.tsx', import.meta.url), 'utf8')],
] as const

const stripComments = (src: string) => src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')

describe('Fase 6c: pagar kebersihan token & anti-slop', () => {
  const FORBIDDEN: ReadonlyArray<[string, RegExp]> = [
    ['kelas palet Tailwind mentah', /\b(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|primary)-\d{2,3}\b/],
    ['kelas warna bernama white/black', /\b(?:bg|text|border|ring|backdrop:bg)-(?:white|black)(?:\/\d+)?\b/],
    ['warna literal hex/rgb/hsl', /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsl\(/],
    ['token lama var(--status-*)', /var\(--status-/],
    ['token lama dash-*', /\bdash-/],
    ['kelas slop (backdrop-blur/rounded-2xl/shadow-xs/shadow-2xl/transition-all)', /\b(?:backdrop-blur|rounded-2xl|shadow-xs|shadow-2xl|transition-all)\b/],
    ['emoji atau glif panah/segitiga Unicode', /[⚠👁▾▸↗]/],
  ]

  it('Laporan.tsx dan Access.tsx bersih dari warna mentah dan slop', () => {
    const hits: string[] = []
    for (const [file, src] of PAGES) {
      const code = stripComments(src)
      for (const [label, re] of FORBIDDEN) {
        const m = re.exec(code)
        if (m) hits.push(`${file}: ${label} (${m[0]})`)
      }
    }
    expect(hits).toEqual([])
  })

  it('setiap halaman Fase 6c memiliki satu <h1> yang jelas', () => {
    for (const [file, src] of PAGES) {
      // PageHeader as="h2" = judul detail di panel terbelah; h1 dipegang daftar/kop halaman
      const h1s = [...stripComments(src).matchAll(/<h1\b|<Heading\s+level=\{1\}|<PageHeader\b(?!\s+as="h2")/g)]
      expect(h1s.length, `${file} wajib memiliki tepat 1 <h1>`).toBe(1)
    }
  })
})

describe('W6: pengguna & akun di dalam SPA', () => {
  const shellSrc = readFileSync(new URL('../src/shell/Shell.tsx', import.meta.url), 'utf8')
  const accountSrc = readFileSync(new URL('../src/screens/Account.tsx', import.meta.url), 'utf8')
  const routesSrc = readFileSync(new URL('../src/routes/routes.tsx', import.meta.url), 'utf8')
  const akunPage = readFileSync(new URL('../app/(shell)/akun/page.tsx', import.meta.url), 'utf8')
  const accessSrc = PAGES[1][1]

  it('tool WebMCP dari halaman server lama pindah ke form SPA dengan nama & deskripsi yang sama, masing-masing sekali', () => {
    expect(accountSrc).toContain(`webmcpFormProps({ name: 'change_password', description: "Change the current user's password." })`)
    for (const [name, desc] of [
      ['admin_add_user', 'Create a new user account with username, display name, role, and password.'],
      ['admin_set_user_role', "Change a user's role (viewer, editor, admin)."],
      ['admin_reset_user_password', "Reset a user's password."],
      ['admin_toggle_user_status', 'Enable or disable a user account.'],
      ['admin_delete_user', 'Permanently delete a user account.'],
    ]) {
      expect(accessSrc).toMatch(new RegExp(`webmcpFormProps\\(\\{ name: '${name}', description: ["']${desc.replace(/[()]/g, '\\$&')}["'] \\}\\)`))
      expect(accessSrc.match(new RegExp(`name: '${name}'`, 'g'))).toHaveLength(1)
    }
  })

  it('Akun saya = rute /akun di dalam Shell: ganti sandi lewat /api/account/password, satu-satunya /logout', () => {
    expect(akunPage).toContain('<AccountRoute />')
    expect(routesSrc).toContain("useMatch('account')")
    expect(routesSrc).toContain('<Account />')
    expect(accountSrc).toContain('<Shell')
    expect(accountSrc).toContain("'/api/account/password'")
    expect(stripComments(accountSrc).match(/href="\/logout"/g)).toHaveLength(1)
  })

  it('H26: menu avatar berisi Profil saya (/akun, sistem desain) dan satu Keluar (/logout); tanpa form, tanpa /account', () => {
    const code = stripComments(shellSrc)
    expect(code).toContain("link('/akun', 'Profil saya'")
    expect(code).not.toContain("href=\"/account\"")
    expect(code).not.toContain("'/account'")
    expect(code.match(/href="\/logout"/g)).toHaveLength(1)
    expect(code).not.toContain('<form')
  })

  it('semua Card di Akses polos', () => {
    const cards = [...stripComments(accessSrc).matchAll(/<Card\b[^>]*>/g)].map((m) => m[0])
    // Panel lokal Akses tidak lagi memakai Card (overflow:clip memotong huruf kop); bila ada Card lagi, harus polos
    for (const c of cards) expect(c).toContain('variant="transparent"')
  })

  it('daftar pengguna = listbox dua kolom (/akses/:username), detail kelola dirender sekali (di panel detail)', () => {
    const code = stripComments(accessSrc)
    expect(code).toContain('role="listbox" aria-label="Daftar pengguna"')
    // Baris = tautan berperan option (hi-fi pengguna-d: isi nav + batang tinta), kolom daftar = region "Daftar pengguna" (e2e regresiGeser)
    expect(code).toContain('role="option"')
    expect(code).toContain('<section aria-label="Daftar pengguna"')
    expect(code).toContain('aria-label="Detail pengguna"')
    expect(code).not.toContain('useWide')
    expect(code.match(/<UserManage\b/g)).toHaveLength(1)
    // peran dipilih lewat kartu radio name="role", tetap terbaca FormData
    expect(readFileSync(new URL('../src/account/RolePicker.tsx', import.meta.url), 'utf8')).toContain('name="role"')
  })
})

describe('Fase 6c: kontrak halaman Laporan dan Access', () => {
  const laporanSrc = PAGES[0][1]
  const accessSrc = PAGES[1][1]

  it('Laporan.tsx mempertahankan Pusat ekspor Fase 5, ?hari=7|30, kerangka tabel saat memuat, dan ErrorState onRetry', () => {
    // Hi-fi 18 Des: periode bawaan 30 hari (kotak hari = 30 hari)
    expect(laporanSrc).toContain("useQueryState<Days>('hari', '30', DAY_OPTS)")
    for (const key of ['sla-csv', 'print', 'xlsx', 'pdf']) {
      expect(laporanSrc).toContain(`'${key}'`)
    }
    expect(laporanSrc).toContain('<SlaRowsSkeleton')
    expect(laporanSrc).not.toContain('title="Memuat laporan"')
    // Galat memuat lewat DataState (batas waktu + Coba lagi terbatas), bukan Banner sendiri
    expect(laporanSrc).toContain('<DataState')
    expect(laporanSrc).toContain('onRetry={retry}')
    expect(laporanSrc).toContain('@4xl:hidden') // daftar: display none dari @container kartu (width >= 56rem); daftar saat kartu sempit (bebas gulir horizontal di 390px)
    expect(laporanSrc).toContain('hrefOf={(r) => hrefOf(keyOf(r))}') // baris gedung = tautan /laporan/:gedung (hi-fi: halaman penuh, bukan panel terbelah)
  })

  it('Access.tsx memisahkan fetch pengguna dan log audit, menyinkronkan filter ke URL, dan punya ekspor CSV', () => {
    // Tidak lagi menggabungkan fetch users + audit dalam satu Promise.all
    expect(accessSrc).not.toContain('Promise.all')
    expect(accessSrc).toContain("'/api/audit/users'")
    expect(accessSrc).toContain('/api/audit?limit=')
    // Filter log audit tersinkron ke URL via useQueryState
    expect(accessSrc).toContain("useQueryState<string>('aksi', 'semua')")
    expect(accessSrc).toContain("useQueryState<string>('aktor', '')")
    expect(accessSrc).toContain("useQueryState<string>('cari', '')")
    // Ekspor CSV log audit memakai csvCell + toast
    expect(accessSrc).toContain('csvCell')
    expect(accessSrc).toContain('label="Ekspor CSV"')
    expect(accessSrc).toContain('toast.success')
    expect(accessSrc).toContain('toast.error')
    // ErrorState lokal untuk masing-masing sumber + TableSkeleton + CTA Admin + EmptyState non-admin
    expect(accessSrc).toContain('onRetry={retryUsers}')
    expect(accessSrc).toContain('onRetry={retryLog}')
    expect(accessSrc).toContain('<TableSkeleton')
    // Kelola pengguna di dalam app (tab ?tab=pengguna|log), bukan lagi tautan ke halaman server /admin
    expect(accessSrc).not.toContain('href="/admin"')
    expect(accessSrc).toContain("useQueryState<AccessTab>('tab', 'pengguna', TABS)")
    expect(accessSrc).toContain("'/api/users'")
    expect(accessSrc).toContain('<EmptyState')
    expect(accessSrc).not.toContain('opacity-60')
  })

  it('render SSR Laporan & Access menghasilkan landmark <h1> dan state awal tanpa error', async () => {
    // Minimal shim untuk modul browser-only saat SSR di Node
    const g = globalThis as Record<string, unknown>
    if (typeof g.location === 'undefined') {
      g.location = { pathname: '/laporan', search: '', hash: '', protocol: 'http:', host: '127.0.0.1', origin: 'http://127.0.0.1' }
    }
    if (typeof g.document === 'undefined') {
      g.document = {
        hidden: false,
        fullscreenElement: null,
        documentElement: { classList: { toggle() {}, add() {}, remove() {} } },
        addEventListener() {},
        removeEventListener() {},
      }
    }
    if (typeof g.requestAnimationFrame === 'undefined') {
      g.requestAnimationFrame = () => 0 // dipakai primitif UI saat modul dimuat
    }
    if (typeof g.window === 'undefined') {
      g.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} }
    }

    const { default: Laporan } = await import('../src/screens/Laporan')
    const laporanHtml = renderToStaticMarkup(createElement(Laporan))
    expect(laporanHtml).toContain('<h1')
    expect(laporanHtml).toContain('Laporan')
    expect(laporanHtml).toContain('Memuat tabel laporan SLA')
    expect(laporanHtml).toContain('Pusat ekspor')
    expect(laporanHtml).toContain('SLA per gedung')
    expect(laporanHtml).toContain('Denah lantai')
    expect(laporanHtml).not.toContain('Label QR perangkat')
    expect(laporanHtml).not.toContain('Kirim terjadwal')

    const { default: Access } = await import('../src/screens/Access')
    const accessHtml = renderToStaticMarkup(createElement(Access))
    expect(accessHtml).toContain('<h1')
    expect(accessHtml).toContain('Akses')
    expect(accessHtml).toContain('Memuat daftar pengguna')
    // Tab bawaan = Pengguna; log aktivitas baru dirender saat tabnya dipilih
    expect(accessHtml).toContain('role="tablist"')
    expect(accessHtml).toContain('Log aktivitas')
    expect(accessHtml).not.toContain('Memuat tabel log audit')
  }, 30_000) // render halaman memuat seluruh pohon modul layar dan src/ui: ~4,5 dtk sendirian, lebih di bawah beban paralel
})

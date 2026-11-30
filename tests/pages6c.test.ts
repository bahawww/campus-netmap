import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

const PAGES = [
  ['src/pages/Laporan.tsx', readFileSync(new URL('../src/pages/Laporan.tsx', import.meta.url), 'utf8')],
  ['src/pages/Access.tsx', readFileSync(new URL('../src/pages/Access.tsx', import.meta.url), 'utf8')],
  ['src/pages/Kiosk.tsx', readFileSync(new URL('../src/pages/Kiosk.tsx', import.meta.url), 'utf8')],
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

  it('Laporan.tsx, Access.tsx, dan Kiosk.tsx bersih dari warna mentah dan slop', () => {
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
      const h1s = [...stripComments(src).matchAll(/<h1\b/g)]
      expect(h1s.length, `${file} wajib memiliki tepat 1 <h1>`).toBe(1)
    }
  })
})

describe('Fase 6c: kontrak halaman Laporan, Access, dan Kiosk', () => {
  const laporanSrc = PAGES[0][1]
  const accessSrc = PAGES[1][1]
  const kioskSrc = PAGES[2][1]

  it('Laporan.tsx mempertahankan Pusat ekspor Fase 5, ?hari=7|30, TableSkeleton loading, dan ErrorState onRetry', () => {
    expect(laporanSrc).toContain("useQueryState<Days>('hari', '7', DAY_OPTS)")
    for (const key of ['sla-csv', 'print', 'xlsx', 'pdf', 'labels']) {
      expect(laporanSrc).toContain(`'${key}'`)
    }
    expect(laporanSrc).toContain('<TableSkeleton')
    expect(laporanSrc).not.toContain('title="Memuat laporan"')
    expect(laporanSrc).toContain('<ErrorState')
    expect(laporanSrc).toContain('onRetry={retry}')
    expect(laporanSrc).toContain('md:hidden')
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
    expect(accessSrc).toContain('Ekspor CSV log audit')
    expect(accessSrc).toContain('toast.success')
    expect(accessSrc).toContain('toast.error')
    // ErrorState lokal untuk masing-masing sumber + TableSkeleton + CTA Admin + EmptyState non-admin
    expect(accessSrc).toContain('onRetry={retryUsers}')
    expect(accessSrc).toContain('onRetry={retryLog}')
    expect(accessSrc).toContain('<TableSkeleton')
    expect(accessSrc).toContain('href="/admin"')
    expect(accessSrc).toContain('Kelola akun di Admin')
    expect(accessSrc).toContain('<EmptyState')
    expect(accessSrc).not.toContain('opacity-60')
  })

  it('Kiosk.tsx memakai 2 zona tetap, kontrol Jeda/Lanjut, indikator slide klik, sentence case Data basi, dan reduced-motion', () => {
    expect(kioskSrc).toContain('Alarm aktif')
    expect(kioskSrc).toContain('Status gedung')
    expect(kioskSrc).toContain('Ringkasan jaringan')
    expect(kioskSrc).toContain('Perangkat bermasalah')
    expect(kioskSrc).toContain("'Jeda'")
    expect(kioskSrc).toContain("'Lanjut'")
    expect(kioskSrc).toContain('role="tablist"')
    expect(kioskSrc).toContain('role="tab"')
    expect(kioskSrc).toContain('Data basi')
    expect(kioskSrc).not.toContain('DATA BASI')
    expect(kioskSrc).toContain('motion-reduce:animate-none')
    expect(kioskSrc).not.toContain('minmax(22rem')
    // Kiosk ikut tema sistem (keputusan owner 2026-11-30, PLAN showcase §8 Q2)
    expect(kioskSrc).not.toContain("document.documentElement.classList.add('dark')")
  })

  it('render SSR Laporan & Kiosk menghasilkan landmark <h1> dan state awal tanpa error', async () => {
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
    if (typeof g.window === 'undefined') {
      g.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} }
    }

    const { default: Laporan } = await import('../src/pages/Laporan')
    const laporanHtml = renderToStaticMarkup(createElement(Laporan))
    expect(laporanHtml).toContain('<h1')
    expect(laporanHtml).toContain('Laporan')
    expect(laporanHtml).toContain('Memuat tabel laporan SLA')
    expect(laporanHtml).toContain('Pusat ekspor')
    expect(laporanHtml).toContain('SLA CSV')
    expect(laporanHtml).toContain('Label QR perangkat (.pdf)')

    const { default: Access } = await import('../src/pages/Access')
    const accessHtml = renderToStaticMarkup(createElement(Access))
    expect(accessHtml).toContain('<h1')
    expect(accessHtml).toContain('Akses')
    expect(accessHtml).toContain('Memuat daftar pengguna')
    expect(accessHtml).toContain('Memuat tabel log audit')
    expect(accessHtml).toContain('Ekspor CSV log audit')

    const { default: Kiosk } = await import('../src/pages/Kiosk')
    const kioskHtml = renderToStaticMarkup(createElement(Kiosk))
    expect(kioskHtml).toContain('<h1')
    expect(kioskHtml).toContain('Layar dinding NetTwin')
    expect(kioskHtml).toContain('Alarm aktif')
    expect(kioskHtml).toContain('Status gedung')
    expect(kioskHtml).toContain('Ringkasan jaringan')
    expect(kioskHtml).toContain('Perangkat bermasalah')
    expect(kioskHtml).toContain('Data basi')
    expect(kioskHtml).not.toContain('DATA BASI')
  })
})

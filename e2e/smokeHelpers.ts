// Helper untuk e2e/smoke.spec.ts: penjaga konsol, cek luap horizontal, tangkapan layar, dan cek navbar bawah ponsel.
import type { ConsoleMessage, Page, TestInfo } from '@playwright/test'
import { expect } from './fixtures'

/**
 * Daftar izin galat konsol. Hanya galat yang berasal dari host di bawah ini yang boleh lewat.
 * Alasan: sandbox tes memblokir host tile peta pihak ketiga (proxy menjawab 403 atau koneksi ditolak).
 * Aplikasi sudah punya cadangan (src/basemap.ts: style OpenFreeMap gagal -> raster OSM -> latar polos),
 * jadi galat jaringan ke host ini bukan bug aplikasi. Galat lain apa pun (termasuk dari origin aplikasi sendiri) membuat tes gagal.
 */
export const SMOKE_ALLOWED_HOSTS = [
  'tiles.openfreemap.org', // basemap vektor (style, tile, glyph, sprite) OpenFreeMap
  'tile.openstreetmap.org', // basemap raster cadangan OpenStreetMap
] as const

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}
const allowedHost = (h: string) => SMOKE_ALLOWED_HOSTS.some((a) => h === a || h.endsWith(`.${a}`))

/**
 * Galat konsol boleh lewat hanya bila sumbernya host di daftar izin: lokasi pesan (mis. "Failed to load resource" dari tile),
 * atau semua URL di baris pertama teks (mis. MapLibre "AJAXError: Failed to fetch (0): https://tile.openstreetmap.org/...").
 * Baris berikutnya (stack trace ke chunk aplikasi) tidak dihitung; teks tanpa URL tidak pernah lolos.
 */
export function smokeAllowed(text: string, url: string) {
  if (url && allowedHost(hostOf(url))) return true
  const urls = text.split('\n')[0].match(/https?:\/\/[^\s"')]+/g) ?? []
  return urls.length > 0 && urls.every((u) => allowedHost(hostOf(u)))
}

export interface SmokeIssue { kind: 'console' | 'pageerror' | 'crash' | 'http5xx'; text: string; url: string }

/** Pasang penjaga sebelum page.goto. Mengumpulkan galat konsol, pageerror (exception tak tertangkap), crash, dan respons 5xx dari origin aplikasi. */
export function smokeWatch(page: Page, baseURL: string) {
  const issues: SmokeIssue[] = []
  const allowed: SmokeIssue[] = []
  const origin = new URL(baseURL).origin
  page.on('console', (m: ConsoleMessage) => {
    if (m.type() !== 'error') return
    const issue: SmokeIssue = { kind: 'console', text: m.text(), url: m.location().url ?? '' }
    ;(smokeAllowed(issue.text, issue.url) ? allowed : issues).push(issue)
  })
  page.on('pageerror', (e) => issues.push({ kind: 'pageerror', text: `${e.name}: ${e.message}\n${e.stack ?? ''}`.trim(), url: page.url() }))
  page.on('crash', () => issues.push({ kind: 'crash', text: 'halaman crash', url: page.url() }))
  page.on('response', (r) => {
    if (r.status() >= 500 && r.url().startsWith(origin)) issues.push({ kind: 'http5xx', text: `${r.status()} ${r.request().method()} ${r.url()}`, url: r.url() })
  })
  return { issues, allowed }
}

/** Tidak ada elemen yang membuat dokumen lebih lebar dari viewport. Soft assertion: tes jalan terus dan melaporkan semua masalah. */
export async function smokeNoOverflowX(page: Page) {
  const r = await page.evaluate(() => ({ sw: document.scrollingElement!.scrollWidth, vw: innerWidth }))
  expect.soft(r.sw, `dokumen meluap horizontal: scrollWidth ${r.sw} > innerWidth ${r.vw}`).toBeLessThanOrEqual(r.vw)
}

/** Tangkapan layar viewport ke folder output tes (test-results/...), dilampirkan ke laporan. Bukan perbandingan snapshot. */
export async function smokeShot(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`)
  await page.screenshot({ path, animations: 'disabled' })
  await testInfo.attach(name, { path, contentType: 'image/png' })
}

/** Navbar bawah ponsel terlihat, 4 tautan, semua di dalam lebar layar, label utuh, dan tidak ada dua item yang beririsan (soft assertion).
 *  Tepi bawah dicek terpisah (smokeBottomNavBottom), karena saat ini gagal di semua halaman (lihat test.fixme di smoke.spec.ts). */
export async function smokeBottomNav(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Navigasi utama ponsel' })
  await expect.soft(nav).toBeVisible()
  await expect.soft(nav.getByRole('link')).toHaveCount(4)
  if (!(await nav.count())) return
  const r = await nav.evaluate((el) => {
    const boxes = [...el.querySelectorAll('a')].map((a) => { const b = a.getBoundingClientRect(); return { t: (a.textContent ?? '').trim(), l: b.left, r: b.right, top: b.top, bottom: b.bottom } })
    const label = [...el.querySelectorAll('a > span:last-child')].map((s) => ({ t: (s.textContent ?? '').trim(), cut: s.scrollWidth > s.clientWidth + 1 }))
    const bad: string[] = []
    for (const b of boxes) if (b.l < -0.5 || b.r > innerWidth + 0.5 || b.top >= innerHeight || b.r - b.l < 1) bad.push(`${b.t} di luar layar (${Math.round(b.l)}..${Math.round(b.r)}, atas ${Math.round(b.top)})`)
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      const ix = Math.min(a.r, b.r) - Math.max(a.l, b.l), iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (ix > 0.5 && iy > 0.5) bad.push(`${a.t} beririsan dengan ${b.t} (${ix.toFixed(1)}x${iy.toFixed(1)}px)`)
    }
    for (const s of label) if (s.cut) bad.push(`label ${s.t} terpotong`)
    return bad
  })
  expect.soft(r, 'item navbar bawah bermasalah').toEqual([])
}

/** Item navbar bawah tidak melewati tepi bawah navbar/layar dan dokumen tidak bisa digulir vertikal karenanya. */
export async function smokeBottomNavBottom(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Navigasi utama ponsel' })
  await expect(nav).toBeVisible()
  const r = await nav.evaluate((el) => {
    const n = el.getBoundingClientRect()
    const links = [...el.querySelectorAll('a')].map((a) => a.getBoundingClientRect().bottom)
    return { navBottom: n.bottom, linkBottom: Math.max(...links), vh: innerHeight, scrollH: document.scrollingElement!.scrollHeight }
  })
  expect(r.linkBottom, `item navbar berakhir di ${r.linkBottom}px, navbar ${r.navBottom}px, layar ${r.vh}px`).toBeLessThanOrEqual(Math.min(r.navBottom, r.vh) + 0.5)
  expect(r.scrollH, `dokumen bisa digulir vertikal: scrollHeight ${r.scrollH} > tinggi layar ${r.vh}`).toBeLessThanOrEqual(r.vh)
}

/** Ringkasan galat untuk pesan expect: satu baris per galat. */
export const smokeFormat = (issues: SmokeIssue[]) => issues.map((i) => `[${i.kind}] ${i.text.split('\n').slice(0, 4).join(' | ')}${i.url ? ` @ ${i.url}` : ''}`).join('\n')

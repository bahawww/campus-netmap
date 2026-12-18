// Audit ponsel: semua rute x lebar 320..414 x terang/gelap. Mencatat temuan ke test-results/mobile-audit/<fase>/report.json.
//   AUDIT_PHASE=baseline|after npx playwright test e2e/mobileAudit.spec.ts --project=mobile
// baseline: hanya merekam. after: setiap kombinasi harus nol temuan (peringatan gap-warn tidak dihitung).
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, waitMap, type Page } from './fixtures'

interface Finding { route: string; width: number; theme: string; kind: string; selector: string; detail: string; value: string | number }
type Raw = Omit<Finding, 'route' | 'width' | 'theme'>
interface Result { findings: Raw[]; warnings: Raw[] }

const PHASE = process.env.AUDIT_PHASE === 'after' ? 'after' : 'baseline'
const DIR = join('test-results', 'mobile-audit', PHASE)
const COMBOS = join(DIR, 'combos')
const WIDTHS = [320, 360, 375, 390, 414]
const THEMES = ['light', 'dark'] as const
// Rute puncak di Shell (src/routes/table.ts) + detail yang ditemukan dari tautan pertama di halaman daftar (data seed)
const STATIC = ['/', '/pemantauan', '/laporan', '/digital-twin', '/alarm', '/perangkat', '/akses', '/akun']
const DETAIL = { '/perangkat/:id': ['/perangkat', 'a[href^="/perangkat/"]'], '/laporan/:id': ['/laporan', 'a[href^="/laporan/"]'], '/alarm/:id': ['/alarm', 'a[href^="/alarm/"]'], '/akses/:user': ['/akses', 'a[href^="/akses/"]'] } as const
const resolved: Record<string, string | null> = {}

const slug = (r: string) => (r === '/' ? 'ringkasan' : r.slice(1).replace(/[^\w-]+/g, '_'))

// Dijalankan di browser. Mengembalikan temuan mentah; tanpa akses ke Node.
function audit(): Result {
  const findings: Raw[] = [], warnings: Raw[] = []
  const add = (list: Raw[], kind: string, el: Element | string, detail: string, value: string | number) =>
    list.push({ kind, selector: typeof el === 'string' ? el : desc(el), detail, value })
  const desc = (el: Element) => {
    const lab = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.getAttribute('href') || '').trim().replace(/\s+/g, ' ').slice(0, 30)
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + [...el.classList].slice(0, 2).map((c) => '.' + c).join('') + (lab ? ` "${lab}"` : '')
  }
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && !el.closest('[aria-hidden="true"], [inert]')
  }
  const hscroller = (el: Element) => {
    for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') return true }
    return false
  }
  const vw = innerWidth

  if (document.scrollingElement!.scrollWidth > vw) add(findings, 'overflow-x', 'document', 'scrollWidth > innerWidth', document.scrollingElement!.scrollWidth - vw)

  const sel = 'a, button, input, select, textarea, summary, [role=button], [role=tab], [role=link], [role=switch], [role=checkbox], [role=menuitem], [tabindex]:not([tabindex="-1"])'
  const items = [...document.querySelectorAll(sel)].filter((el) => {
    if (!visible(el) || el.matches('canvas.maplibregl-canvas')) return false // kanvas peta bertabindex tapi bukan tombol; kontrolnya diaudit sendiri
    const r = el.getBoundingClientRect()
    // di luar layar secara horizontal dan bukan di area geser = panel tersembunyi (laci), bukan temuan
    return !((r.right <= 0 || r.left >= vw) && !hscroller(el))
  })
  const rects = items.map((el) => el.getBoundingClientRect())

  // clipped: target di luar layar kiri/kanan; teks terpotong tanpa elipsis
  items.forEach((el, i) => {
    const r = rects[i]
    if ((r.left < -0.5 || r.right > vw + 0.5) && !hscroller(el)) add(findings, 'clipped', el, 'target di luar layar horizontal', `${Math.round(r.left)}..${Math.round(r.right)}`)
  })
  for (const el of document.querySelectorAll('body *')) {
    if (/^(INPUT|TEXTAREA|SELECT|SCRIPT|STYLE|SVG)$/i.test(el.tagName) || !visible(el)) continue
    const br = el.getBoundingClientRect()
    if (br.width <= 2 || br.height <= 2) continue // sr-only (kotak 1px)
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue!.trim())) continue
    const cs = getComputedStyle(el)
    if (el.scrollWidth > el.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip') && cs.textOverflow !== 'ellipsis')
      add(findings, 'clipped', el, 'teks terpotong tanpa elipsis', `${el.scrollWidth}>${el.clientWidth}`)
  }

  // font
  const seen = new Set<Element>()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const p = n.parentElement
    if (!p || seen.has(p) || !n.nodeValue!.trim() || /^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/.test(p.tagName) || !visible(p)) continue
    seen.add(p)
    const fs = parseFloat(getComputedStyle(p).fontSize)
    if (fs < 11) add(findings, 'font', p, 'teks < 11px', fs)
  }
  for (const el of items) {
    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || /^(checkbox|radio|range|hidden|file|button|submit|reset|image|color)$/.test((el as HTMLInputElement).type)) continue
    const fs = parseFloat(getComputedStyle(el).fontSize)
    if (fs < 16) add(findings, 'font', el, 'isian < 16px (zoom iOS)', fs)
  }

  const pinned = (el: Element) => { for (let p: Element | null = el; p; p = p.parentElement) if (/^(fixed|sticky)$/.test(getComputedStyle(p).position)) return p; return null }
  // overlap + gap-warn (kotak visual); bersarang/label-kontrol tidak dihitung
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j]
    if (a.contains(b) || b.contains(a)) continue
    if ((a instanceof HTMLLabelElement && a.control === b) || (b instanceof HTMLLabelElement && b.control === a)) continue
    // isi yang tergulir di bawah bilah tetap/lengket (navbar, header) bukan tumpang tindih sungguhan; penutupan nyata ditangkap hit-area
    // tombol tertanam di dalam kotak isian (mis. tampilkan kata sandi) memang berada di atas isiannya: kotak tombol seluruhnya di dalam kotak isian
    const emb = (x: Element, y: Element) => /^(INPUT|TEXTAREA)$/.test(x.tagName) && y.tagName === 'BUTTON' && (() => { const rx = x.getBoundingClientRect(), ry = y.getBoundingClientRect(); return ry.left >= rx.left - 1 && ry.right <= rx.right + 1 && ry.top >= rx.top - 1 && ry.bottom <= rx.bottom + 1 })()
    if (emb(a, b) || emb(b, a)) continue
    if (pinned(a) !== pinned(b) || a.closest('nav, header') !== b.closest('nav, header')) continue
    const ra = rects[i], rb = rects[j]
    const ix = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), iy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
    const pair = `${desc(a)} <> ${desc(b)}`
    if (ix > 0 && iy > 0) { if (ix * iy > 1) add(findings, 'overlap', pair, 'kotak target beririsan', Math.round(ix * iy)) }
    else if (iy > 0 && -ix < 8 && ix <= 0) add(warnings, 'gap-warn', pair, 'jarak horizontal < 8px', Math.round(-ix))
    else if (ix > 0 && -iy < 8 && iy <= 0) add(warnings, 'gap-warn', pair, 'jarak vertikal < 8px', Math.round(-iy))
  }

  // hit-area: probe elementFromPoint di garis horizontal + vertikal lewat pusat (langkah 1px, radius 30px; langkah 2px membulatkan kotak 44px jadi 42)
  const hits = (p: Element | null, el: Element) => !!p && (el.contains(p) || (() => { const l = p.closest('label'); return !!l && (l === el || l.control === el) })())
  const extent = (el: Element, cx: number, cy: number, dx: number, dy: number) => {
    let n = 0
    for (let s = 1; s <= 30; s++) {
      const x = cx + dx * s, y = cy + dy * s
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight || !hits(document.elementFromPoint(x, y), el)) break
      n = s
    }
    return n
  }
  for (const el of items) {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    const r = el.getBoundingClientRect()
    const cx = (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2, cy = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2
    let w = 0, h = 0
    if (r.width > 0 && r.height > 0 && cx >= 0 && cy >= 0 && cx < innerWidth && cy < innerHeight && hits(document.elementFromPoint(cx, cy), el)) {
      w = extent(el, cx, cy, -1, 0) + extent(el, cx, cy, 1, 0) + 1
      h = extent(el, cx, cy, 0, -1) + extent(el, cx, cy, 0, 1) + 1
    }
    if (w < 44 || h < 44) add(findings, 'hit-area', el, `area sentuh efektif ${w}x${h}px (< 44)`, `${w}x${h}`)
  }

  // navbar: isi terakhir harus berakhir di atas navbar bawah saat digulir ke dasar
  const nav = document.querySelector('nav[aria-label="Navigasi utama ponsel"]')
  const nr = nav?.getBoundingClientRect()
  if (nav && nr && nr.height > 0) {
    const range = (e: Element) => e.scrollHeight - e.clientHeight
    const cands = [document.scrollingElement!, ...[...document.querySelectorAll('body *')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && range(e) > 1)]
    const sc = cands.reduce((a, b) => (range(b) > range(a) ? b : a))
    sc.scrollTop = sc.scrollHeight
    let last = 0, lastEl: Element | null = null
    for (const e of document.querySelectorAll('body *')) {
      if (nav.contains(e) || e.children.length || !visible(e)) continue
      { const cr = e.getBoundingClientRect(); if (cr.width <= 1 || cr.height <= 1 || getComputedStyle(e).clipPath !== 'none') continue } // sr-only: tak terlihat, bukan isi
      const r = e.getBoundingClientRect()
      if (r.top >= innerHeight || /^(fixed|sticky)$/.test(getComputedStyle(e).position) || e.closest('[data-vt-bottomnav]')) continue
      if (r.bottom > last) { last = r.bottom; lastEl = e }
    }
    if (lastEl && last > nr.top + 0.5) add(findings, 'navbar-cover', lastEl, `isi terakhir berakhir di ${Math.round(last)}px, navbar mulai ${Math.round(nr.top)}px (gulir ${Math.round(range(sc))}px)`, Math.round(last - nr.top))
  }
  window.scrollTo(0, 0)
  for (const e of document.querySelectorAll('*')) if (e.scrollTop || e.scrollLeft) { e.scrollTop = 0; e.scrollLeft = 0 }
  return { findings, warnings }
}

async function settle(page: Page, route: string) {
  await page.goto(route)
  await page.waitForLoadState('networkidle')
  if (route.startsWith('/digital-twin')) await waitMap(page).catch(() => undefined)
  await page.waitForTimeout(150)
}

test.describe.configure({ mode: 'serial' })
test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 3 })

test.beforeAll(() => {
  rmSync(COMBOS, { recursive: true, force: true })
  mkdirSync(COMBOS, { recursive: true })
})

test('temukan rute detail dari data seed', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile', 'khusus ponsel')
  await page.setViewportSize({ width: 390, height: 740 })
  for (const [name, [list, a]] of Object.entries(DETAIL)) {
    await settle(page, list)
    if (name === '/alarm/:id') {
      // baris alarm bukan tautan <a>; id diambil dari API (alarm seed muncul setelah monitor berjalan, jadi polling)
      const id = await expect.poll(async () => ((await (await page.request.get('/api/alarms')).json()) as { id: number }[])[0]?.id, { timeout: 20_000 }).toBeTruthy().then(
        async () => ((await (await page.request.get('/api/alarms')).json()) as { id: number }[])[0].id, () => null)
      resolved[name] = id === null ? null : `/alarm/${id}`
      continue
    }
    resolved[name] = await page.locator(a).first().getAttribute('href', { timeout: 15_000 }).catch(() => null)
  }
})

const routes = [...STATIC, ...Object.keys(DETAIL)]
for (const theme of THEMES) for (const pattern of routes) {
  test(`audit ${pattern} ${theme}`, async ({ page }) => {
    test.skip(test.info().project.name !== 'mobile', 'khusus ponsel')
    test.setTimeout(240_000)
    const route = pattern in DETAIL ? resolved[pattern] : pattern
    test.skip(!route, `tidak ada data untuk ${pattern}`)
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 740 })
      await settle(page, route!)
      const name = `${slug(pattern.replace(/:\w+/, 'detail'))}-${width}-${theme}`
      await page.screenshot({ path: join(DIR, `${name}.png`), fullPage: true, scale: 'css' })
      const res = await page.evaluate(audit)
      const tag = (f: Raw): Finding => ({ route: route!, width, theme, ...f })
      writeFileSync(join(COMBOS, `${name}.json`), JSON.stringify({ findings: res.findings.map(tag), warnings: res.warnings.map(tag) }))
    }
  })
}

// after: satu penegasan akhir (serial: satu temuan tidak boleh menghentikan sisa kombinasi, jadi tiap kombinasi hanya merekam)
test('after: nol temuan di semua lebar x tema x rute', () => {
  test.skip(PHASE !== 'after', 'hanya fase after')
  const n = readdirSync(COMBOS).map((f) => (JSON.parse(readFileSync(join(COMBOS, f), 'utf8')) as { findings: Finding[] }).findings.length)
  expect(n.reduce((a, b) => a + b, 0), `temuan per kombinasi: ${n.filter(Boolean).length} kombinasi gagal; lihat ${DIR}/report.json`).toBe(0)
})

test.afterAll(() => {
  const all = readdirSync(COMBOS).map((f) => JSON.parse(readFileSync(join(COMBOS, f), 'utf8')) as { findings: Finding[]; warnings: Finding[] })
  const findings = all.flatMap((c) => c.findings), warnings = all.flatMap((c) => c.warnings)
  const byKind: Record<string, number> = {}
  for (const f of findings) byKind[f.kind] = (byKind[f.kind] ?? 0) + 1
  writeFileSync(join(DIR, 'report.json'), JSON.stringify({ summary: { byKind, total: findings.length, warnings: warnings.length }, findings, warnings }, null, 2))
})

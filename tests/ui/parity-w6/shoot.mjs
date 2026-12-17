// Pengukur paritas F2-W6 (bukan tes vitest). Jalan di image Playwright, dari akar worktree, setelah `next build`:
//   docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -v $PWD:/w -w /w mcr.microsoft.com/playwright:v1.66.0-noble node tests/ui/parity-w6/shoot.mjs [outDir]
// Menjalankan server produksi sementara (NETMAP_DEV_PAGES=1), login, memotret tiap pasangan [data-case] astryx vs ui
// (terang/gelap x desktop 1280 / ponsel 390), lalu mencetak beda piksel dan ukuran kotak per kasus.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'

const out = process.argv[2] ?? join(tmpdir(), 'parity-w6')
mkdirSync(out, { recursive: true })
const port = 5231
const user = 'parity', pass = 'parity-pass-123'
const server = spawn(process.execPath, ['server/index.ts'], {
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), NETMAP_DATA: mkdtempSync(join(tmpdir(), 'nmdata-')), NETMAP_USER: user, NETMAP_PASS: pass, NETMAP_DEV_PAGES: '1', NODE_OPTIONS: '--disable-warning=ExperimentalWarning' },
})
const base = `http://127.0.0.1:${port}`
for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/login')).status < 500) break } catch { /* belum siap */ } await new Promise((r) => setTimeout(r, 300)) }

const browser = await chromium.launch()
const rows = []
try {
  for (const [vp, size] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    for (const theme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: size, baseURL: base, deviceScaleFactor: 1, colorScheme: theme, hasTouch: vp === 'phone', isMobile: vp === 'phone', reducedMotion: 'reduce' })
      const res = await ctx.request.post('/login', { form: { user, pass }, maxRedirects: 0 })
      if (res.status() !== 303) throw new Error('login ' + res.status())
      const page = await ctx.newPage()
      await page.addInitScript((t) => localStorage.setItem('netmap-theme', t), theme)
      await page.goto('/dev/parity-w6')
      await page.waitForSelector('[data-ready="1"]')
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(400)
      if (process.env.PROBE && vp === (process.env.PROBE_VP ?? 'desktop') && theme === (process.env.PROBE_THEME ?? 'light')) {
        const dump = await page.evaluate(() => {
          const P = ['display', 'padding', 'margin', 'gap', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'color', 'backgroundColor', 'borderTop', 'borderBottom', 'borderRadius', 'textAlign', 'justifyContent', 'alignItems', 'position', 'overflow', 'maskImage', 'fontVariantNumeric', 'flexDirection', 'minHeight', 'boxShadow', 'textTransform', 'cursor']
          const D = {}
          for (const root of document.querySelectorAll('[data-case][data-side="astryx"]')) {
            const lines = []
            const walk = (el, d) => {
              if (d > 9) return
              const cs = getComputedStyle(el); const r = el.getBoundingClientRect()
              const st = P.map((k) => `${k}=${cs[k]}`).filter((x) => !/=(none|normal|0px|auto|rgba\(0, 0, 0, 0\)|0px 0px 0px 0px|visible|static|start)$/.test(x) && !/^(border\w+)=0px/.test(x)).join('; ')
              const at = ['role', 'aria-sort', 'aria-selected', 'tabindex', 'data-slot', 'type'].map((k) => el.getAttribute(k) != null ? `${k}=${el.getAttribute(k)}` : '').filter(Boolean).join(' ')
              lines.push(`${'  '.repeat(d)}<${el.tagName.toLowerCase()} ${at}> [${Math.round(r.width * 10) / 10}x${Math.round(r.height * 10) / 10}] ${st}${el.children.length === 0 ? ' "' + (el.textContent || '').slice(0, 20) + '"' : ''}`)
              for (const c of el.children) walk(c, d + 1)
            }
            walk(root, 0)
            D[root.getAttribute('data-case')] = lines.join('\n')
          }
          return D
        })
        writeFileSync(join(out, 'probe.json'), JSON.stringify(dump, null, 1))
      }
      const cases = await page.$$eval('[data-case][data-side="astryx"]', (els) => els.map((e) => e.getAttribute('data-case')))
      for (const c of cases) {
        const sel = (s) => page.locator(`[data-case="${c}"][data-side="${s}"]`)
        const key = `${vp}-${theme}-${c}`
        const a = sel('astryx'); const u = sel('ui')
        const boxA = await a.boundingBox()
        await a.screenshot({ path: join(out, `${key}.astryx.png`), animations: 'disabled' })
        if (!(await u.count())) { rows.push({ key, note: 'tanpa sisi ui', boxA }); continue }
        const boxU = await u.boundingBox()
        await u.screenshot({ path: join(out, `${key}.ui.png`), animations: 'disabled' })
        const w = Math.max(Math.ceil(boxA.width), Math.ceil(boxU.width)), h = Math.max(Math.ceil(boxA.height), Math.ceil(boxU.height))
        const norm = async (f) => sharp(f).extend({ right: Math.max(0, w - (await sharp(f).metadata()).width), bottom: Math.max(0, h - (await sharp(f).metadata()).height), background: { r: 255, g: 0, b: 255, alpha: 1 } }).ensureAlpha().raw().toBuffer()
        const [ba, bu] = [await norm(join(out, `${key}.astryx.png`)), await norm(join(out, `${key}.ui.png`))]
        let diff = 0
        for (let i = 0; i < ba.length; i += 4) {
          if (Math.abs(ba[i] - bu[i]) + Math.abs(ba[i + 1] - bu[i + 1]) + Math.abs(ba[i + 2] - bu[i + 2]) > 24) diff++
        }
        const [txA, txU] = [await a.innerText(), await u.innerText()]
        if (txA !== txU) { const la = txA.split('\n'), lu = txU.split('\n'); writeFileSync(join(out, `${key}.textdiff.txt`), la.map((l, i) => (l === lu[i] ? '  ' : '!!') + l + '   ||   ' + (lu[i] ?? '')).join('\n')) }
        rows.push({ key, textSame: txA === txU, size: `${boxA.width}x${boxA.height}`, sizeUi: `${boxU.width}x${boxU.height}`, same: boxA.width === boxU.width && boxA.height === boxU.height, diffPct: +((diff / (w * h)) * 100).toFixed(3) })
      }
      if (vp === 'desktop' && theme === 'light') {
        // Papan ketik: urutan header dan tab, sisi astryx vs ui harus identik
        const seq = async (side) => {
          const log = []
          const aria = () => page.evaluate((sd) => [...document.querySelectorAll(`[data-case="table-sort"][data-side="${sd}"] th`)].map((t) => t.getAttribute('aria-sort') ?? '-').join(','), side)
          const tabs = () => page.evaluate((sd) => [...document.querySelectorAll(`[data-case="tabs-alarm"][data-side="${sd}"] [role=tab]`)].map((t) => `${t.getAttribute('aria-selected')[0]}${t.tabIndex}${document.activeElement === t ? '*' : ''}`).join(' '), side)
          const ths = page.locator(`[data-case="table-sort"][data-side="${side}"] th button`)
          log.push('sort0 ' + (await aria()))
          await ths.nth(1).focus(); await page.keyboard.press('Enter'); log.push('uptime Enter ' + (await aria()))
          await page.keyboard.press('Space'); log.push('uptime Space ' + (await aria()))
          await ths.nth(2).focus(); await page.keyboard.press('Enter'); log.push('rtt Enter ' + (await aria()))
          await ths.nth(0).focus(); await page.keyboard.press('Enter'); log.push('gedung Enter ' + (await aria()))
          await page.keyboard.press('Enter'); log.push('gedung Enter2 ' + (await aria()))
          const t0 = page.locator(`[data-case="tabs-alarm"][data-side="${side}"] [role=tab]`)
          await t0.nth(0).focus(); log.push('tabs0 ' + (await tabs()))
          for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'End', 'Home', 'ArrowLeft']) { await page.keyboard.press(k); log.push(k + ' ' + (await tabs())) }
          return log
        }
        const [la, lu] = [await seq('astryx'), await seq('ui')]
        const kb = la.map((l, i) => (l === lu[i] ? '  ' : '!!') + l + '   ||   ' + lu[i])
        writeFileSync(join(out, 'keyboard.txt'), kb.join('\n'))
        rows.push({ key: 'keyboard', same: kb.every((l) => l.startsWith('  ')) })
      }
      await ctx.close()
    }
  }
} finally {
  await browser.close()
  server.kill('SIGTERM')
}
writeFileSync(join(out, 'report.json'), JSON.stringify(rows, null, 1))
console.table(rows)

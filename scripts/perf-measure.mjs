// Ukur kecepatan UI terhadap server produksi (.next/ harus sudah dibangun: npm run build).
//   PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node scripts/perf-measure.mjs [--runs=3] [--port=5495] [--latency=0] [--json=out.json] [--list]
// Menjalankan e2e/serve.ts (data seed di folder tmp), login lewat POST /login, lalu untuk login, /, /digital-twin, /perangkat:
// - firstKB: skrip yang dirujuk HTML pertama (byte terkirim, gzip) + HTML itu sendiri
// - totalKB: semua skrip yang terunduh sampai load + 2 s (dan sampai 6 s)
// - contentMs: performance.now() saat h1 halaman muncul (digital twin: kanvas peta)
// - longMsBeforeContent: jumlah tugas panjang (> 50 ms) sebelum konten; idleCommits3s: commit React selama 3 s diam (render berulang)
// - switch: klik navigasi samping dari / ke /perangkat dan ke /digital-twin, ms sampai h1 halaman baru tampil (di halaman, tanpa
//   jeda Playwright); "Again" = kunjungan kedua; jNextDevice: tombol J di daftar Perangkat sampai judul detail berganti.
// --latency=80 menambah RTT per permintaan (CDP) supaya round trip ke server terlihat seperti di VPS sungguhan.
// Hasil: median dari --runs percobaan, konteks peramban baru tiap percobaan (cache dingin).
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium, request } from '@playwright/test'

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d
const RUNS = Number(arg('runs', 3))
const LATENCY = Number(arg('latency', 0)) // ms RTT tambahan per permintaan (CDP), meniru jarak ke VPS
const LIST = process.argv.includes('--list') // daftar skrip per halaman (waktu selesai, ukuran)
const PORT = Number(arg('port', 5495))
const BASE = `http://127.0.0.1:${PORT}`
const USER = 'perf-admin', PASS = randomBytes(12).toString('hex')
const root = resolve(import.meta.dirname, '..')

const server = spawn(process.execPath, ['e2e/serve.ts'], { cwd: root, env: { ...process.env, E2E_PORT: String(PORT), E2E_USER: USER, E2E_PASS: PASS }, stdio: ['ignore', 'ignore', 'inherit'] })
const stopServer = () => new Promise((res) => { if (server.exitCode !== null) return res(); server.once('exit', res); server.kill('SIGTERM') })
process.on('SIGINT', () => { void stopServer().then(() => process.exit(130)) })

async function waitHealthy() {
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${BASE}/healthz`)).ok) return } catch { /* belum siap */ }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('server tidak sehat dalam 60 s')
}

const median = (xs) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN }
const kb = (b) => Math.round(b / 102.4) / 10

// Dicatat di halaman: waktu h1 (atau kanvas peta) pertama kali muncul, relatif ke awal navigasi
const MARK = `(() => {
  const seen = {};
  const check = () => {
    const h = document.querySelector('h1');
    if (h && h.textContent.trim() && !seen.h1) seen.h1 = performance.now();
    if (document.querySelector('.maplibregl-canvas') && !seen.map) seen.map = performance.now();
  };
  new MutationObserver(check).observe(document, { subtree: true, childList: true });
  // Tugas panjang (> 50 ms) dan jumlah commit React (lewat kait devtools) untuk mencari render berulang
  seen.long = []; seen.commits = 0;
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) seen.long.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true }) } catch {}
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject() { return 1 }, onCommitFiberRoot() { seen.commits++ }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, checkDCE() {} };
  window.__perf = seen;
})()`

async function slow(page) {
  if (!LATENCY) return
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: LATENCY, downloadThroughput: -1, uploadThroughput: -1 })
}

async function login() {
  const ctx = await request.newContext({ baseURL: BASE })
  const res = await ctx.post('/login', { form: { user: USER, pass: PASS }, maxRedirects: 0 })
  if (res.status() !== 303) throw new Error(`login gagal: ${res.status()}`)
  const state = await ctx.storageState()
  await ctx.dispose()
  return state
}

async function loadPage(browser, state, path, { mapReady = false } = {}) {
  const ctx = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'id-ID', timezoneId: 'Asia/Jakarta' })
  const page = await ctx.newPage()
  await slow(page)
  await page.addInitScript(MARK)
  const scripts = new Map()
  const t0 = Date.now()
  page.on('requestfinished', async (req) => {
    if (req.resourceType() !== 'script') return
    const at = Date.now() - t0
    try { const s = await req.sizes(); scripts.set(req.url(), { bytes: s.responseBodySize, at }) } catch { /* halaman ditutup */ }
  })
  const res = await page.goto(BASE + path, { waitUntil: 'load' })
  const html = await res.text()
  const htmlBytes = (await res.request().sizes()).responseBodySize
  const loadAt = Date.now() - t0
  const srcs = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => new URL(m[1].replace(/&amp;/g, '&'), BASE).href)
  // Konten: h1 halaman (digital twin: kanvas peta)
  const sel = mapReady ? '.maplibregl-canvas' : 'h1'
  await page.locator(sel).first().waitFor({ state: 'attached', timeout: 30_000 }).catch(() => undefined)
  const marks = await page.evaluate(() => ({ ...window.__perf }))
  await page.waitForTimeout(Math.max(0, loadAt + 2000 - (Date.now() - t0)))
  const sum = (limit) => [...scripts.values()].filter((s) => s.at <= limit).reduce((a, s) => a + s.bytes, 0)
  const total2 = sum(loadAt + 2000)
  await page.waitForTimeout(Math.max(0, 6000 - (Date.now() - t0)))
  const total6 = sum(6000)
  // Commit React dan tugas panjang selama 3 s diam (data sudah termuat, preload selesai)
  const before = await page.evaluate(() => ({ c: window.__perf.commits, n: window.__perf.long.length }))
  await page.waitForTimeout(3000)
  const after = await page.evaluate(() => ({ c: window.__perf.commits, long: window.__perf.long }))
  const idleCommits = after.c - before.c
  const longBefore = (marks?.long ?? []).filter(([t]) => t <= (marks?.h1 ?? 0)).reduce((a, [, d]) => a + d, 0)
  const first = srcs.reduce((a, u) => a + (scripts.get(u)?.bytes ?? 0), 0)
  if (LIST) {
    console.log(`\n${path}: konten ${Math.round(mapReady ? marks?.map : marks?.h1)} ms, load ${loadAt} ms`)
    for (const [u, v] of [...scripts].sort((a, b) => a[1].at - b[1].at)) console.log(`  ${String(v.at).padStart(5)} ms ${kb(v.bytes).toFixed(1).padStart(7)} KB ${srcs.includes(u) ? 'html' : '    '} ${u.replace(BASE, '')}`)
  }
  await ctx.close()
  return { scriptsInHtml: srcs.length, firstKB: kb(first), htmlKB: kb(htmlBytes), total2KB: kb(total2), total6KB: kb(total6), contentMs: Math.round(mapReady ? marks?.map : marks?.h1), longMsBeforeContent: longBefore, idleCommits3s: idleCommits }
}

// Klik tautan navigasi samping di halaman, ukur sampai h1 halaman tujuan tampil (dan kanvas peta untuk digital twin)
async function switchTime(page, label, h1Text, map) {
  return page.evaluate(async ({ label, h1Text, map }) => {
    const a = [...document.querySelectorAll('nav[aria-label="Navigasi samping"] a')].find((el) => el.textContent.trim().startsWith(label))
    if (!a) return { err: `tautan ${label} tidak ada` }
    const oldCanvas = document.querySelector('.maplibregl-canvas') // peta mini Ringkasan: bukan peta digital twin
    const t = performance.now()
    a.click()
    const out = {}
    await new Promise((res) => {
      const stop = performance.now() + 15000
      const tick = () => {
        const h = [...document.querySelectorAll('h1')].find((el) => el.textContent.includes(h1Text))
        if (h && out.h1 === undefined) out.h1 = Math.round(performance.now() - t)
        if (map && [...document.querySelectorAll('.maplibregl-canvas')].some((c) => c !== oldCanvas && c.isConnected) && out.map === undefined) out.map = Math.round(performance.now() - t)
        if ((out.h1 !== undefined && (!map || out.map !== undefined)) || performance.now() > stop) return res()
        requestAnimationFrame(tick)
      }
      tick()
    })
    return out
  }, { label, h1Text, map })
}

async function switches(browser, state) {
  const ctx = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'id-ID', timezoneId: 'Asia/Jakarta' })
  const page = await ctx.newPage()
  await slow(page)
  await page.goto(BASE + '/', { waitUntil: 'load' })
  await page.locator('h1').first().waitFor()
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(3000) // preload idle (chunk halaman, prefetch rute) selesai, seperti pengguna yang sudah sebentar di Ringkasan
  const home = async () => { await switchTime(page, 'Ringkasan', 'Ringkasan', false); await page.waitForTimeout(1000) } // peta mini Ringkasan selesai dibuat
  const r = {}
  r.toDevices = (await switchTime(page, 'Perangkat', 'Perangkat', false)).h1
  await page.waitForTimeout(400); await home()
  const tw = await switchTime(page, 'Digital twin', 'Digital twin', true)
  r.toTwin = tw.h1; r.toTwinMap = tw.map
  await page.waitForTimeout(800); await home()
  r.toDevicesAgain = (await switchTime(page, 'Perangkat', 'Perangkat', false)).h1
  await page.waitForTimeout(400); await home()
  r.toTwinAgain = (await switchTime(page, 'Digital twin', 'Digital twin', true)).h1
  // J di daftar Perangkat: dari keydown sampai opsi terpilih berganti dan judul detail menampilkan perangkat berikutnya
  await page.waitForTimeout(400)
  await switchTime(page, 'Perangkat', 'Perangkat', false)
  await page.locator('[role="listbox"] [role="option"]').first().click()
  await page.waitForTimeout(1000)
  const js = []
  for (let i = 0; i < 4; i++) {
    js.push(await page.evaluate(() => new Promise((res) => {
      const sel = () => document.querySelector('[role="listbox"] [role="option"][aria-selected="true"]')
      // Saat detail terbuka, satu-satunya h1 = judul detail (nama perangkat)
      const title = () => document.querySelector('h1')?.textContent ?? ''
      const before = sel(), was = title()
      const t = performance.now()
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', code: 'KeyJ', bubbles: true, cancelable: true }))
      const stop = t + 5000
      const tick = () => {
        const cur = sel()
        if ((cur && cur !== before && title() !== was) || performance.now() > stop) return res(Math.round(performance.now() - t))
        requestAnimationFrame(tick)
      }
      tick()
    })))
    await page.waitForTimeout(300)
  }
  r.jNextDevice = median(js)
  await ctx.close()
  return r
}

try {
  await waitHealthy()
  const state = await login()
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] })
  const pages = [['login', '/login', {}, false], ['/', '/', {}, true], ['/digital-twin', '/digital-twin', { mapReady: true }, true], ['/perangkat', '/perangkat', {}, true]]
  const out = {}
  for (const [name, path, opts, authed] of pages) {
    const runs = []
    for (let i = 0; i < RUNS; i++) runs.push(await loadPage(browser, authed ? state : undefined, path, opts))
    out[name] = Object.fromEntries(Object.keys(runs[0]).map((k) => [k, median(runs.map((r) => r[k]))]))
  }
  const sw = []
  for (let i = 0; i < RUNS; i++) sw.push(await switches(browser, state))
  out.switch = Object.fromEntries(Object.keys(sw[0]).map((k) => [k, median(sw.map((r) => r[k]))]))
  await browser.close()
  console.table(Object.fromEntries(Object.entries(out).filter(([k]) => k !== 'switch')))
  console.table(out.switch)
  const json = arg('json')
  if (json) writeFileSync(json, JSON.stringify(out, null, 2))
} finally {
  await stopServer()
}

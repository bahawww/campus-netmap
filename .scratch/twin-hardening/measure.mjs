// Pengukuran baseline 3D (F0): frame saat diam, draw call per frame (kabel tampil/sembunyi/jejak),
// jumlah link/perangkat, dan waktu handler mousemove / pick kabel di 3D.
// Dijalankan di container Playwright sekali pakai (tanpa mengubah kode produk).
//
// Env: BASE_URL, GATE_USER + GATE_PASS (atau GATE_CRED_FILE). Opsional: OUT_JSON.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'

const BASE_URL = process.env.BASE_URL
if (!BASE_URL) throw new Error('BASE_URL wajib')

let GATE_USER = process.env.GATE_USER
let GATE_PASS = process.env.GATE_PASS
if ((!GATE_USER || !GATE_PASS) && process.env.GATE_CRED_FILE) {
  const lines = readFileSync(process.env.GATE_CRED_FILE, 'utf8').split(/\r?\n/)
  GATE_USER = lines[0]?.trim()
  GATE_PASS = lines[1]?.trim()
}
if (!GATE_USER || !GATE_PASS) throw new Error('GATE_USER + GATE_PASS atau GATE_CRED_FILE wajib')

const VIEWPORT = { width: 1440, height: 900 }

const stats = (arr) => {
  if (!arr.length) return { count: 0, min: 0, p50: 0, p95: 0, max: 0, mean: 0 }
  const s = [...arr].sort((a, b) => a - b)
  const sum = s.reduce((a, b) => a + b, 0)
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]
  return {
    count: s.length,
    min: +s[0].toFixed(3),
    p50: +q(0.5).toFixed(3),
    p95: +q(0.95).toFixed(3),
    max: +s[s.length - 1].toFixed(3),
    mean: +(sum / s.length).toFixed(3),
  }
}

const initScript = () => {
  const state = {
    startedAt: performance.now(),
    inRaf: false,
    cur: null,
    rafCount: 0,
    frames: [],
    outsideRafDraws: [],
    recordMouse: false,
    mouseListeners: [],
    webglInfo: null,
  }
  const emptyCounts = () => ({ total: 0, arrays: 0, elements: 0, arraysInstanced: 0, elementsInstanced: 0, rangeElements: 0 })
  const countDraw = (kind) => {
    if (state.inRaf && state.cur) {
      state.cur.total++
      state.cur[kind]++
    } else {
      state.outsideRafDraws.push({ t: +(performance.now() - state.startedAt).toFixed(2), kind })
    }
  }
  const wrapDraw = (proto, prop, kind) => {
    if (!proto || typeof proto[prop] !== 'function') return
    const orig = proto[prop]
    proto[prop] = function (...args) {
      if (!state.webglInfo) {
        try {
          const dbg = this.getExtension('WEBGL_debug_renderer_info')
          state.webglInfo = {
            version: this.getParameter(this.VERSION),
            vendor: this.getParameter(this.VENDOR),
            renderer: this.getParameter(this.RENDERER),
            unmaskedVendor: dbg ? this.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null,
            unmaskedRenderer: dbg ? this.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
          }
        } catch { /* abaikan */ }
      }
      countDraw(kind)
      return orig.apply(this, args)
    }
  }
  for (const Ctx of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!Ctx?.prototype) continue
    wrapDraw(Ctx.prototype, 'drawArrays', 'arrays')
    wrapDraw(Ctx.prototype, 'drawElements', 'elements')
    wrapDraw(Ctx.prototype, 'drawArraysInstanced', 'arraysInstanced')
    wrapDraw(Ctx.prototype, 'drawElementsInstanced', 'elementsInstanced')
    wrapDraw(Ctx.prototype, 'drawRangeElements', 'rangeElements')
    const origGetExt = Ctx.prototype.getExtension
    Ctx.prototype.getExtension = function (name) {
      const ext = origGetExt.call(this, name)
      if (ext && name === 'ANGLE_instanced_arrays' && !ext.__f0Wrapped) {
        ext.__f0Wrapped = true
        wrapDraw(ext, 'drawArraysInstancedANGLE', 'arraysInstanced')
        wrapDraw(ext, 'drawElementsInstancedANGLE', 'elementsInstanced')
      }
      return ext
    }
  }

  const origRaf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) => {
    return origRaf((ts) => {
      state.rafCount++
      const prevIn = state.inRaf
      const prevCur = state.cur
      const c = emptyCounts()
      state.inRaf = true
      state.cur = c
      const t0 = performance.now()
      try {
        cb(ts)
      } finally {
        const dt = performance.now() - t0
        state.inRaf = prevIn
        state.cur = prevCur
        if (c.total > 0) {
          state.frames.push({
            t: +(t0 - state.startedAt).toFixed(2),
            dt: +dt.toFixed(3),
            ...c,
          })
        }
      }
    })
  }

  const origAdd = EventTarget.prototype.addEventListener
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (type === 'mousemove' && typeof listener === 'function') {
      const cls = typeof this?.className === 'string' && this.className ? '.' + this.className.trim().split(/\s+/).join('.') : ''
      const targetTag = (this?.tagName ? this.tagName + cls : (this === window ? 'window' : this === document ? 'document' : 'other'))
      const wrapped = function (ev) {
        if (!state.recordMouse) return listener.call(this, ev)
        const t0 = performance.now()
        try {
          return listener.call(this, ev)
        } finally {
          const dt = performance.now() - t0
          state.mouseListeners.push({ target: targetTag, dt })
        }
      }
      return origAdd.call(this, type, wrapped, options)
    }
    return origAdd.call(this, type, listener, options)
  }

  window.__f0 = {
    reset() {
      state.startedAt = performance.now()
      state.rafCount = 0
      state.frames = []
      state.outsideRafDraws = []
      state.mouseListeners = []
      performance.clearMarks?.()
      performance.clearMeasures?.()
    },
    setRecordMouse(v) {
      state.recordMouse = Boolean(v)
      if (v) state.mouseListeners = []
    },
    snapshot() {
      const measures = performance.getEntriesByType?.('measure')?.map((m) => ({ name: m.name, dt: m.duration })) ?? []
      return {
        rafCount: state.rafCount,
        framesDrawn: state.frames.length,
        frames: state.frames,
        outsideRafDraws: state.outsideRafDraws,
        mouseListeners: state.mouseListeners,
        measures,
        webglInfo: state.webglInfo,
      }
    },
  }
}

const summarizeFrames = (snap) => {
  const totals = snap.frames.map((f) => f.total)
  const arrays = snap.frames.map((f) => f.arrays)
  const elements = snap.frames.map((f) => f.elements)
  const inst = snap.frames.map((f) => f.arraysInstanced + f.elementsInstanced)
  const dts = snap.frames.map((f) => f.dt)
  return {
    rafCount: snap.rafCount,
    framesDrawn: snap.framesDrawn,
    outsideRafDraws: snap.outsideRafDraws.length,
    drawsPerFrame: stats(totals),
    arraysPerFrame: stats(arrays),
    elementsPerFrame: stats(elements),
    instancedPerFrame: stats(inst),
    rafCallbackMs: stats(dts),
    frameTimestampsMs: snap.frames.map((f) => f.t),
  }
}

const browser = await chromium.launch({
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
})

const loginCtx = await browser.newContext({ viewport: VIEWPORT, reducedMotion: 'reduce' })
const loginPage = await loginCtx.newPage()
await loginPage.goto(`${BASE_URL}/login`)
await loginPage.fill('input[name=user]', GATE_USER)
await loginPage.fill('input[name=pass]', GATE_PASS)
await Promise.all([
  loginPage.waitForURL((u) => !u.pathname.startsWith('/login')),
  loginPage.click('form button'),
])
const { summary, devices, links } = await loginPage.evaluate(async () => {
  const [summary, devices, links] = await Promise.all([
    fetch('/api/twin/summary').then((r) => r.json()),
    fetch('/api/twin/devices').then((r) => r.json()),
    fetch('/api/twin/links').then((r) => r.json()),
  ])
  return { summary, devices, links }
})
const storageState = await loginCtx.storageState()
await loginCtx.close()

const devById = new Map(devices.map((d) => [d.id, d]))
const devCountByBld = new Map()
for (const d of devices) {
  devCountByBld.set(d.building, (devCountByBld.get(d.building) ?? 0) + 1)
}
const linkCountByBld = new Map()
for (const l of links) {
  const ba = devById.get(l.a)?.building
  const bb = devById.get(l.b)?.building
  if (ba) linkCountByBld.set(ba, (linkCountByBld.get(ba) ?? 0) + 1)
  if (bb && bb !== ba) linkCountByBld.set(bb, (linkCountByBld.get(bb) ?? 0) + 1)
}
const bldIds = [...devCountByBld.keys()].sort(
  (a, b) => (linkCountByBld.get(b) ?? 0) - (linkCountByBld.get(a) ?? 0) || (devCountByBld.get(b) ?? 0) - (devCountByBld.get(a) ?? 0),
)
const targetBid = bldIds[0]
if (!targetBid) throw new Error('Tidak ada gedung dengan perangkat di /api/twin/devices')

const sampleLink = links.find((l) => devById.get(l.a)?.building === targetBid || devById.get(l.b)?.building === targetBid) ?? links[0]

const ctx = await browser.newContext({ viewport: VIEWPORT, storageState, reducedMotion: 'reduce' })
await ctx.addInitScript(initScript)
const page = await ctx.newPage()

const openScenario = async (params) => {
  const q = new URLSearchParams({
    b: targetBid,
    floor: '0',
    ...params,
  })
  await page.goto(`${BASE_URL}/digital-twin?${q.toString()}`)
  await page.waitForSelector('canvas.maplibregl-canvas', { timeout: 15000 })
  await page.waitForTimeout(3500) // tunggu tile awal + PMREMGenerator selesai
}

const measureIdle = async (durationMs) => {
  let statusPolls = 0
  let metricsPolls = 0
  const onResp = (r) => {
    try {
      const p = new URL(r.url()).pathname
      if (p === '/api/status') statusPolls++
      if (p === '/api/twin/summary') metricsPolls++
    } catch { /* abaikan */ }
  }
  page.on('response', onResp)
  await page.evaluate(() => window.__f0.reset())
  await page.waitForTimeout(durationMs)
  page.off('response', onResp)
  const snap = await page.evaluate(() => window.__f0.snapshot())
  return { durationMs, statusPolls, metricsPolls, ...summarizeFrames(snap), webglInfo: snap.webglInfo }
}

// Picu tepat satu repaint lewat pengembalian ukuran viewport 1px
const measureSingleRepaint = async () => {
  await page.setViewportSize({ width: VIEWPORT.width + 1, height: VIEWPORT.height })
  await page.waitForTimeout(200)
  await page.evaluate(() => window.__f0.reset())
  await page.setViewportSize(VIEWPORT)
  await page.waitForTimeout(300)
  const snap = await page.evaluate(() => window.__f0.snapshot())
  const byKind = { total: 0, arrays: 0, elements: 0, arraysInstanced: 0, elementsInstanced: 0, rangeElements: 0 }
  for (const d of snap.outsideRafDraws) {
    byKind.total++
    byKind[d.kind]++
  }
  for (const f of snap.frames) {
    byKind.total += f.total
    byKind.arrays += f.arrays
    byKind.elements += f.elements
    byKind.arraysInstanced += f.arraysInstanced
    byKind.elementsInstanced += f.elementsInstanced
    byKind.rangeElements += f.rangeElements
  }
  return { ...summarizeFrames(snap), singleFrameDraws: byKind }
}

const buildingLabel = await (async () => {
  await page.goto(`${BASE_URL}/digital-twin?b=${encodeURIComponent(targetBid)}`)
  await page.waitForSelector('select[aria-label="Pilih gedung"]', { timeout: 15000 })
  return page.locator('select[aria-label="Pilih gedung"] option:checked').textContent()
})()

const results = {
  baseUrl: BASE_URL,
  measuredAt: new Date().toISOString(),
  dataset: {
    buildings: summary.length ?? null,
    totalDevices: devices.length,
    totalLinks: links.length,
    targetBuilding: {
      id: targetBid,
      label: buildingLabel?.trim() ?? targetBid,
      devicesInBuilding: devCountByBld.get(targetBid) ?? 0,
      linksTouchingBuilding: linkCountByBld.get(targetBid) ?? 0,
    },
    sampleTraceLinkId: sampleLink?.id ?? null,
  },
  scenarios: {},
}

// 1. 2D tanpa kabel
await openScenario({ '3d': '0', lnk: '0', z: '19.2', p: '0', br: '0' })
results.scenarios.idle2dNoCables2s = await measureIdle(2000)
results.scenarios.frame2dNoCables = await measureSingleRepaint()

// 2. 2D dengan kabel
await openScenario({ '3d': '0', lnk: '1', z: '19.2', p: '0', br: '0' })
results.scenarios.idle2dWithCables2s = await measureIdle(2000)
results.scenarios.frame2dWithCables = await measureSingleRepaint()

// 3. 3D dengan kabel tampil — diam 12 detik (mencakup 1 poll 10 detik)
await openScenario({ '3d': '1', lnk: '1', m: 'terurai', z: '19.2', p: '55', br: '20' })
results.scenarios.frame3dWithCables = await measureSingleRepaint()
results.scenarios.idle3dWithCables12s = await measureIdle(12000)

// 4. 3D dengan kabel disembunyikan lewat UI checkbox "Kabel"
await page.click('button[role="tab"]:has-text("Alat")')
await page.waitForSelector('label:has-text("Kabel") input[type="checkbox"]')
await page.click('label:has-text("Kabel") input[type="checkbox"]')
await page.waitForTimeout(3000)
results.scenarios.frame3dCablesHidden = await measureSingleRepaint()
results.scenarios.idle3dCablesHidden5s = await measureIdle(5000)

// 5. 3D overview kampus (klik "Kembali ke kampus Polines" → zoom < LOD_ZOOM 17.5, kabel tampil vs sembunyi)
await openScenario({ '3d': '1', lnk: '1', m: 'terurai', p: '55', br: '20' })
await page.click('button[aria-label="Kembali ke kampus Polines"]')
await page.waitForTimeout(2500)
results.scenarios.frame3dOverviewWithCables = await measureSingleRepaint()

await openScenario({ '3d': '1', lnk: '0', m: 'terurai', p: '55', br: '20' })
await page.click('button[aria-label="Kembali ke kampus Polines"]')
await page.waitForTimeout(2500)
results.scenarios.frame3dOverviewNoCables = await measureSingleRepaint()

// 6. 3D dengan jejak kabel aktif — diam 5 detik
if (sampleLink) {
  await openScenario({ '3d': '1', lnk: '1', m: 'terurai', z: '19.2', p: '55', br: '20', tr: `c:${sampleLink.id}` })
  results.scenarios.idle3dTraceActive5s = await measureIdle(5000)
}

// 7. Mouse move sweep pada kanvas 3D (kabel tampil vs kabel sembunyi) + CDP CPU profile
const measureMouseSweep = async (params) => {
  await openScenario(params)
  const box = await page.locator('canvas.maplibregl-canvas').boundingBox()
  if (!box) throw new Error('Kanvas tidak ditemukan')
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: 50 })
  await page.evaluate(() => { window.__f0.reset(); window.__f0.setRecordMouse(true) })
  await cdp.send('Profiler.start')
  const steps = 120
  const cx = box.x + box.width * 0.5
  const cy = box.y + box.height * 0.5
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 4
    const rx = 40 + (i / steps) * 140
    const x = cx + Math.cos(a) * rx
    const y = cy + Math.sin(a) * (rx * 0.6)
    await page.mouse.move(x, y)
  }
  const { profile } = await cdp.send('Profiler.stop')
  await cdp.detach()
  const snap = await page.evaluate(() => {
    const s = window.__f0.snapshot()
    window.__f0.setRecordMouse(false)
    return s
  })
  const byTarget = {}
  for (const m of snap.mouseListeners) {
    ;(byTarget[m.target] ??= []).push(m.dt)
  }
  const listenerStatsByTarget = Object.fromEntries(Object.entries(byTarget).map(([k, v]) => [k, stats(v)]))
  const measureByName = {}
  for (const m of snap.measures) {
    ;(measureByName[m.name] ??= []).push(m.dt)
  }
  const customMeasuresMs = Object.fromEntries(Object.entries(measureByName).map(([k, v]) => [k, stats(v)]))

  const nodes = new Map(profile.nodes.map((n) => [n.id, n]))
  const hitsByFn = new Map()
  for (const id of profile.samples ?? []) {
    const n = nodes.get(id)
    if (!n) continue
    const cf = n.callFrame
    const key = `${cf.functionName || '(anon)'}@${cf.url.split('/').pop()}:${cf.lineNumber}`
    hitsByFn.set(key, (hitsByFn.get(key) ?? 0) + 1)
  }
  const topProfile = [...hitsByFn.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([fn, hits]) => ({ fn, hits }))
  return {
    steps,
    framesDrawn: snap.framesDrawn,
    drawsPerFrame: summarizeFrames(snap).drawsPerFrame,
    listenerStatsByTarget,
    customMeasuresMs,
    totalProfileSamples: (profile.samples ?? []).length,
    topProfile,
  }
}

results.scenarios.mouse3dWithCables = await measureMouseSweep({ '3d': '1', lnk: '1', m: 'terurai', z: '19.2', p: '55', br: '20' })
results.scenarios.mouse3dNoCables = await measureMouseSweep({ '3d': '1', lnk: '0', m: 'terurai', z: '19.2', p: '55', br: '20' })

await browser.close()

const json = JSON.stringify(results, null, 2)
if (process.env.OUT_JSON) writeFileSync(process.env.OUT_JSON, json)
console.log(json)

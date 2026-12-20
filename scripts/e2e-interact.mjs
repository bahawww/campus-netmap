// Tes interaksi browser E2E (A6): 2D (pilih perangkat, pilih kabel, seret + Esc, seret + simpan, undo) + asap 3D.
// Dijalankan di dalam container Playwright oleh scripts/e2e-interact.sh (bukan dependensi proyek).
// Env: BASE_URL, GATE_USER, GATE_PASS, OUT (opsional, untuk tangkapan gagal), SEED_DIR (bawaan /seed atau public/data).
//
// Cara menjalankan langsung lewat wrapper:
//   scripts/e2e-interact.sh
// Atau terhadap server sekali pakai yang sudah berjalan di port selain 5173..5176 dan 3073-3075:
//   GATE_CRED_FILE=/path/kredensial BASE_URL=http://127.0.0.1:5177 scripts/e2e-interact.sh
import { chromium } from 'playwright'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const FORBIDDEN_PORTS = new Set(['5173', '5174', '5175', '5176', '3073', '3074', '3075'])
const { BASE_URL, GATE_USER, GATE_PASS, OUT } = process.env
if (!BASE_URL || !GATE_USER || !GATE_PASS) {
  throw new Error('BASE_URL, GATE_USER, GATE_PASS wajib diisi')
}
const parsedUrl = new URL(BASE_URL)
const activePort = parsedUrl.port || (parsedUrl.protocol === 'https:' ? '443' : '80')
if (FORBIDDEN_PORTS.has(activePort)) {
  throw new Error(`Menolak berjalan pada port ${activePort}: port 5173-5176 dan 3073-3075 dipakai prod/beta/alpha/f0`)
}
if (OUT) mkdirSync(OUT, { recursive: true })

const seedDir = process.env.SEED_DIR || (existsSync('/seed/building.json') ? '/seed' : resolve(process.cwd(), 'public/data'))
const loadJson = (name) => JSON.parse(readFileSync(resolve(seedDir, name), 'utf8'))
const buildings = loadJson('building.json')
const devices = loadJson('devices.geojson')
const links = loadJson('links.json')

const findBuilding = (id) => {
  const b = buildings.find((x) => x.id === id)
  if (!b) throw new Error(`Gedung ${id} tidak ada di ${seedDir}`)
  return b
}
const findDevice = (id) => {
  const f = devices.features.find((x) => x.properties.id === id)
  if (!f) throw new Error(`Perangkat ${id} tidak ada di ${seedDir}`)
  return f
}
const findLink = (id) => {
  const l = links.find((x) => x.id === id)
  if (!l) throw new Error(`Kabel ${id} tidak ada di ${seedDir}`)
  return l
}

const bLtt = findBuilding('gedung-a')
const devAp6 = findDevice('AP-6')
const linkAp6 = findLink('l-mv3cq9kmtsk')
const bSb = findBuilding('r-mv3gehr6ul38')
const linkSbFloor0 = findLink('l-mv3z9ag35zg')
const linkSbFloor1 = findLink('l-mv3zlnann2k')

// Titik tengah segmen kabel LTT lantai 0 menuju AP-6 (terpisah jauh dari perangkat lain)
const ap6Pt = devAp6.geometry.coordinates
const lastVia = linkAp6.via[linkAp6.via.length - 1]
const cableLttPt = [(lastVia[0] + ap6Pt[0]) / 2, (lastVia[1] + ap6Pt[1]) / 2]

// Tujuan seret AP-6 di dalam ruangan LTT.I.02 (jauh dari dinding & perangkat lain agar tidak tergeser snap)
const dragTargetPt = [110.434762, -7.053700]

// Kamera 2D terkunci di LTT
const CAM_2D = { lng: bLtt.center[0], lat: bLtt.center[1], zoom: 20 }

// Proyeksi Web Mercator datar (p=0, br=0) dengan kompensasi padding panel kiri/kanan seperti MapView.tsx
function lngLatToWorldPx(lng, lat, zoom) {
  const scale = 512 * (2 ** zoom)
  const x = ((lng + 180) / 360) * scale
  const sin = Math.sin((lat * Math.PI) / 180)
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale
  return [x, y]
}

async function mapPadding(page) {
  return page.evaluate(() => {
    const insp = document.querySelector('section[aria-label="Detail perangkat"], section[aria-label="Properti pilihan"]')
    const inspVisible = !!(insp && insp.getBoundingClientRect().width > 0)
    const aside = document.querySelector('aside[aria-label="Panel perangkat dan eksplorasi"], aside[aria-label="Panel editor peta"]')
    const sideWrap = aside?.closest('[style*="--side-w"]')
    let padLeft = 0
    if (sideWrap) {
      const r = sideWrap.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) padLeft = Math.round(r.width + 12)
    }
    return { padLeft, padRight: inspVisible ? 396 : 0 }
  })
}

async function project2d(page, cam, pt) {
  const box = await page.locator('.maplibregl-canvas').boundingBox()
  if (!box || box.width < 100 || box.height < 100) throw new Error('Kanvas peta belum siap')
  const { padLeft, padRight } = await mapPadding(page)
  const cx = box.x + (box.width + padLeft - padRight) / 2
  const cy = box.y + box.height / 2
  const [wx0, wy0] = lngLatToWorldPx(cam.lng, cam.lat, cam.zoom)
  const [wx1, wy1] = lngLatToWorldPx(pt[0], pt[1], cam.zoom)
  return { x: cx + (wx1 - wx0), y: cy + (wy1 - wy0) }
}

async function paddedCenter(page) {
  const box = await page.locator('.maplibregl-canvas').boundingBox()
  if (!box || box.width < 100 || box.height < 100) throw new Error('Kanvas peta belum siap')
  const { padLeft, padRight } = await mapPadding(page)
  return { x: box.x + (box.width + padLeft - padRight) / 2, y: box.y + box.height / 2 }
}

const twinUrl = (q) => `${BASE_URL}/digital-twin?${new URLSearchParams(q).toString()}`

async function waitMapReady(page, extraMs = 1000) {
  await page.locator('.maplibregl-canvas').waitFor({ state: 'visible', timeout: 20000 })
  await page.locator('button[aria-label^="Lantai 1"]').waitFor({ state: 'visible', timeout: 20000 })
  // Tunggu atribut peta selesai dilipat (dipanggil di MapView onLoad) bila ada, lalu tunggu render settle
  await page.locator('details.maplibregl-ctrl-attrib.nm-attrib-ready').waitFor({ state: 'attached', timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(extraMs)
}

async function assertText(locator, expected, msg) {
  await locator.waitFor({ state: 'visible', timeout: 10000 })
  const txt = (await locator.textContent()) ?? ''
  if (!txt.includes(expected)) {
    throw new Error(`${msg}: mengharapkan "${expected}", dapat "${txt.trim()}"`)
  }
}

async function clearViewSelection(page) {
  const detail = page.locator('section[aria-label="Detail perangkat"]')
  if (await detail.isVisible()) {
    await page.keyboard.press('Escape')
    await detail.waitFor({ state: 'hidden', timeout: 5000 })
    await page.waitForTimeout(250)
  }
}

async function clearEditSelection(page) {
  const prop = page.locator('section[aria-label="Properti pilihan"]')
  if (await prop.isVisible()) {
    await page.getByRole('button', { name: 'Lepas pilihan' }).click()
    await prop.waitFor({ state: 'hidden', timeout: 5000 })
    await page.waitForTimeout(250)
  }
}

const pageErrors = []
const consoleErrors = []
const step = (name) => console.log(`[e2e] ${name}`)

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
const page = await ctx.newPage()
page.on('pageerror', (err) => pageErrors.push(err.message))
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text())
})

let curStep = 'init'
try {
  curStep = 'login'
  step('1/7 Login ke server sekali pakai')
  await page.goto(`${BASE_URL}/login`)
  await page.fill('input[name=user]', GATE_USER)
  await page.fill('input[name=pass]', GATE_PASS)
  await Promise.all([
    page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }),
    page.click('form button'),
  ])

  // ── 2D: Buka gedung LTT lantai 0 dengan kamera terkunci ──
  curStep = '2d-select-device'
  step('2/7 2D: klik perangkat memilihnya (AP 6)')
  await page.goto(twinUrl({
    b: 'gedung-a',
    floor: '0',
    '3d': '0',
    lat: CAM_2D.lat.toFixed(6),
    lng: CAM_2D.lng.toFixed(6),
    z: String(CAM_2D.zoom),
    p: '0',
    br: '0',
  }))
  await waitMapReady(page, 1200)

  const ap6Screen = await project2d(page, CAM_2D, ap6Pt)
  await page.mouse.click(ap6Screen.x, ap6Screen.y)
  const viewDetail = page.locator('section[aria-label="Detail perangkat"]')
  await assertText(viewDetail, 'AP 6', 'Klik perangkat 2D gagal memilih AP 6')
  await clearViewSelection(page)

  // ── Masuk mode edit + tunggu WebSocket tersimpan ──
  curStep = 'enter-edit'
  await page.getByRole('button', { name: 'Edit peta' }).click()
  await page.locator('[role="toolbar"][aria-label="Alat gambar"]').waitFor({ state: 'visible', timeout: 15000 })
  await page.getByText('Tersimpan', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(400)

  // ── 2D: Klik kabel memilihnya ──
  curStep = '2d-select-cable'
  step('3/7 2D: klik kabel memilihnya (Switch 2 <-> AP 6)')
  const cableScreen = await project2d(page, CAM_2D, cableLttPt)
  await page.mouse.click(cableScreen.x, cableScreen.y)
  const propPanel = page.locator('section[aria-label="Properti pilihan"]')
  await assertText(propPanel, 'Kabel terpilih', 'Klik kabel 2D gagal memilih kabel')
  await assertText(propPanel, 'Switch 2', 'Kabel terpilih bukan Switch 2 <-> AP 6')
  await assertText(propPanel, 'AP 6', 'Kabel terpilih bukan Switch 2 <-> AP 6')
  await clearEditSelection(page)

  // ── 2D: Esc saat menyeret mengembalikan posisi ──
  curStep = '2d-drag-esc'
  step('4/7 2D: seret perangkat lalu tekan Esc mengembalikan posisi')
  const ap6Initial = await project2d(page, CAM_2D, ap6Pt)
  await page.mouse.click(ap6Initial.x, ap6Initial.y)
  await assertText(propPanel, 'LTT.I.01', 'Pra-seret gagal memilih AP 6 di LTT.I.01')
  await page.waitForTimeout(300) // tunggu easeTo padding inspektor kanan selesai

  const fromEsc = await project2d(page, CAM_2D, ap6Pt)
  const toEsc = await project2d(page, CAM_2D, dragTargetPt)
  await page.mouse.move(fromEsc.x, fromEsc.y)
  await page.mouse.down()
  // Dua langkah cepat (< 500 ms) agar g.moved aktif lalu langsung ke tujuan tanpa memecah riwayat Y.UndoManager.
  await page.mouse.move(fromEsc.x + 12, fromEsc.y)
  await page.mouse.move(toEsc.x, toEsc.y)
  await assertText(propPanel, 'LTT.I.02', 'Saat menyeret, AP 6 tidak berpindah ke LTT.I.02')

  await page.keyboard.press('Escape')
  await page.mouse.up()
  await assertText(propPanel, 'LTT.I.01', 'Setelah Esc saat menyeret, ruangan AP 6 tidak kembali ke LTT.I.01')

  // Verifikasi spasial: titik tujuan tidak memilih AP 6, titik asal tetap memilih AP 6
  await clearEditSelection(page)
  const destNoPad = await project2d(page, CAM_2D, dragTargetPt)
  await page.mouse.click(destNoPad.x, destNoPad.y)
  await propPanel.waitFor({ state: 'visible', timeout: 5000 })
  const destTxt = (await propPanel.textContent()) ?? ''
  if (destTxt.includes('AP terpilih')) {
    throw new Error('Setelah Esc, AP 6 masih tertinggal di titik tujuan seret')
  }
  await clearEditSelection(page)
  await page.mouse.click(ap6Initial.x, ap6Initial.y)
  await assertText(propPanel, 'AP terpilih', 'Setelah Esc, AP 6 tidak ditemukan kembali di posisi asal')
  await assertText(propPanel, 'LTT.I.01', 'Setelah Esc, AP 6 tidak berada di LTT.I.01')

  // ── 2D: Seret perangkat lalu lepas (tersimpan) ──
  curStep = '2d-drag-commit'
  step('5/7 2D: seret perangkat memindahkan posisi')
  await page.waitForTimeout(650) // lewati captureTimeout 500 ms Y.UndoManager agar transaksi undo terpisah
  const fromDrag = await project2d(page, CAM_2D, ap6Pt)
  const toDrag = await project2d(page, CAM_2D, dragTargetPt)
  await page.mouse.move(fromDrag.x, fromDrag.y)
  await page.mouse.down()
  await page.mouse.move(fromDrag.x + 12, fromDrag.y)
  await page.mouse.move(toDrag.x, toDrag.y)
  await page.waitForTimeout(80)
  await page.mouse.up()
  await assertText(propPanel, 'LTT.I.02', 'Setelah seret perangkat, AP 6 tidak berada di LTT.I.02')

  // Verifikasi spasial: titik asal bukan AP 6 lagi, titik tujuan memilih AP 6
  await clearEditSelection(page)
  await page.mouse.click(ap6Initial.x, ap6Initial.y)
  await propPanel.waitFor({ state: 'visible', timeout: 5000 })
  const origTxtAfterDrag = (await propPanel.textContent()) ?? ''
  if (origTxtAfterDrag.includes('AP terpilih')) {
    throw new Error('Setelah seret perangkat, AP 6 masih berada di posisi asal')
  }
  await clearEditSelection(page)
  await page.mouse.click(destNoPad.x, destNoPad.y)
  await assertText(propPanel, 'AP terpilih', 'Setelah seret perangkat, AP 6 tidak ditemukan di posisi tujuan')
  await assertText(propPanel, 'LTT.I.02', 'Setelah seret perangkat, AP 6 tidak di LTT.I.02')

  // ── 2D: Undo setelah seret mengembalikan posisi ──
  curStep = '2d-undo'
  step('6/7 2D: undo setelah seret mengembalikan posisi')
  await page.waitForTimeout(650)
  const undoBtn = page.getByRole('button', { name: 'Urungkan' })
  await undoBtn.waitFor({ state: 'visible', timeout: 5000 })
  if (await undoBtn.isDisabled()) throw new Error('Tombol Urungkan tetap nonaktif setelah seret perangkat')
  await undoBtn.click()
  await page.waitForTimeout(300)
  await assertText(propPanel, 'LTT.I.01', 'Setelah klik Urungkan, AP 6 tidak kembali ke LTT.I.01')

  await clearEditSelection(page)
  await page.mouse.click(destNoPad.x, destNoPad.y)
  await propPanel.waitFor({ state: 'visible', timeout: 5000 })
  const destTxtAfterUndo = (await propPanel.textContent()) ?? ''
  if (destTxtAfterUndo.includes('AP terpilih')) {
    throw new Error('Setelah undo, AP 6 masih berada di posisi tujuan')
  }
  await clearEditSelection(page)
  await page.mouse.click(ap6Initial.x, ap6Initial.y)
  await assertText(propPanel, 'AP terpilih', 'Setelah undo, AP 6 tidak kembali ke posisi asal')
  await assertText(propPanel, 'LTT.I.01', 'Setelah undo, AP 6 tidak kembali ke LTT.I.01')
  await clearEditSelection(page)

  // Keluar mode edit agar perubahan tersimpan bersih dan tidak ada draft
  await page.getByRole('button', { name: 'Selesai' }).click()
  await page.locator('[role="toolbar"][aria-label="Alat gambar"]').waitFor({ state: 'hidden', timeout: 10000 })

  // ── 3D smoke: tombol 3D, klik lantai 3D mengganti lantai aktif, dan prioritas cableHiddenByFloor ──
  curStep = '3d-smoke'
  step('7/7 3D asap: masuk 3D, klik lantai mengganti lantai aktif, cek prioritas kabel tertutup lantai')
  const toggle3d = page.getByRole('button', { name: 'Tampilan gedung 3D' })
  await toggle3d.click()
  if ((await toggle3d.getAttribute('aria-pressed')) !== 'true') {
    throw new Error('Klik tombol Tampilan gedung 3D tidak mengaktifkan mode 3D')
  }

  // Kamera terkunci di gedung SB (2 lantai, terurai f=2, z_slab1 = 7.3 m).
  // Dengan p=55, br=0, dan center 6.4 m utara tepi gedung, sumbu optik tepat mengenai pelat Lantai 2 tanpa mengenai Lantai 1.
  const sbNorthLat = Math.max(...bSb.outline.map((p) => p[1]))
  const sbMidLng = 110.434580
  const camFloorLat = sbNorthLat + 8.6 / 110580 // z=0.3 m -> 8.2 m utara gedung; z=7.3 m -> 1.8 m di dalam Lantai 2
  await page.goto(twinUrl({
    b: bSb.id,
    floor: '0',
    '3d': '1',
    m: 'terurai',
    ex: '1',
    lat: camFloorLat.toFixed(6),
    lng: sbMidLng.toFixed(6),
    z: '19.5',
    p: '55',
    br: '0',
  }))
  await waitMapReady(page, 1600)

  const fl1Btn = page.locator('button[aria-label^="Lantai 1:"]')
  const fl2Btn = page.locator('button[aria-label^="Lantai 2:"]')
  if ((await fl1Btn.getAttribute('aria-pressed')) !== 'true') {
    throw new Error('Awal tes 3D: lantai aktif bukan Lantai 1')
  }
  const cFloor = await paddedCenter(page)
  await page.mouse.click(cFloor.x, cFloor.y)
  await page.waitForTimeout(300)
  if ((await fl2Btn.getAttribute('aria-pressed')) !== 'true') {
    throw new Error('Klik lantai 2 di 3D gagal mengganti lantai aktif ke Lantai 2')
  }

  // Uji prioritas cableHiddenByFloor: di Lantai 2, klik pelat tepat di atas jalur kabel Lantai 1 (l-mv3z9ag35zg, z=2.5 m).
  // Pada pitch 45°, z=2.5 m berjarak 2.5 m di selatan center, sementara pelat Lantai 2 (z=7.3 m) ada di depannya.
  const segPt0 = linkSbFloor0.via[2] // [110.43464182540822, -7.053838135453319]
  const segPt1 = linkSbFloor0.via[3] // [110.43464183384842, -7.053897726073259]
  const hiddenCablePt = [(segPt0[0] + segPt1[0]) / 2, -7.053890]
  const camHiddenLat = hiddenCablePt[1] + 2.5 / 110580
  await page.goto(twinUrl({
    b: bSb.id,
    floor: '1',
    '3d': '1',
    m: 'terurai',
    ex: '1',
    lat: camHiddenLat.toFixed(6),
    lng: hiddenCablePt[0].toFixed(6),
    z: '20',
    p: '45',
    br: '0',
  }))
  await waitMapReady(page, 1600)
  const cHidden = await paddedCenter(page)
  await page.mouse.click(cHidden.x, cHidden.y)
  await page.waitForTimeout(300)
  const popupCount = await page.locator('.maplibregl-popup').count()
  if (popupCount > 0) {
    const popTxt = (await page.locator('.maplibregl-popup').first().textContent()) ?? ''
    throw new Error(`Regresi cableHiddenByFloor: klik di pelat Lantai 2 memilih kabel Lantai 1 di belakangnya (${popTxt.trim()})`)
  }
  if ((await page.locator('button[aria-label^="Lantai 2:"]').getAttribute('aria-pressed')) !== 'true') {
    throw new Error('Klik pelat Lantai 2 di 3D di atas kabel Lantai 1 mengubah lantai secara salah')
  }

  // Uji juga kabel Lantai 2 yang tidak tertutup lantai (l-mv3zlnann2k, z = 3.5*2 + 2.5 = 9.5 m) tetap bisa dipilih.
  const expSeg = linkSbFloor1.via[2] // y = -7.053923985071037
  const exposedPt = [110.434620, expSeg[1]]
  const camExpLat = exposedPt[1] + 9.5 / 110580
  await page.goto(twinUrl({
    b: bSb.id,
    floor: '1',
    '3d': '1',
    m: 'terurai',
    ex: '1',
    lat: camExpLat.toFixed(6),
    lng: exposedPt[0].toFixed(6),
    z: '20',
    p: '45',
    br: '0',
  }))
  await waitMapReady(page, 1600)
  const cExp = await paddedCenter(page)
  await page.mouse.click(cExp.x, cExp.y)
  await page.locator('.maplibregl-popup').waitFor({ state: 'visible', timeout: 5000 })

  if (pageErrors.length) {
    throw new Error(`Page error terdeteksi (${pageErrors.length}): ${pageErrors.join(' | ')}`)
  }
  if (consoleErrors.length) {
    throw new Error(`Console error terdeteksi (${consoleErrors.length}): ${consoleErrors.join(' | ')}`)
  }

  console.log('[e2e] LULUS semua 7 langkah (0 pageerror, 0 console error)')
} catch (err) {
  if (OUT) {
    await page.screenshot({ path: resolve(OUT, `fail-${curStep}.png`) }).catch(() => {})
  }
  console.error(`[e2e] GAGAL di langkah "${curStep}":`, err?.message || err)
  if (pageErrors.length) console.error('[e2e] pageerror:', pageErrors)
  if (consoleErrors.length) console.error('[e2e] console.error:', consoleErrors)
  process.exitCode = 1
} finally {
  await browser.close()
}

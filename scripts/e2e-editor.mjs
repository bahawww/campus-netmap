// Smoke test E2E alur editor peta (/digital-twin): login, gambar ruangan kotak, geser handle,
// Ctrl+Z urungkan, Esc batalkan seretan, dan Selesai.
// Menjalankan server sementara (NETMAP_DATA temp + port bebas + kredensial acak via env) dan
// memakai container Playwright yang sama dengan scripts/ui-gate.sh bila playwright tidak terpasang lokal.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const ROOT = resolve(dirname(__filename), '..')
const PLAYWRIGHT_IMAGE = 'mcr.microsoft.com/playwright:v1.56.1-noble'
const PLAYWRIGHT_VER = '1.56.1'

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT GAGAL: ${msg}`)
}

function getFreePort() {
  return new Promise((res, rej) => {
    const s = createServer()
    s.unref()
    s.on('error', rej)
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      s.close(() => res(port))
    })
  })
}

async function waitForServer(url, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  let lastErr = null
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url)
      if (r.status < 500) return
    } catch (e) {
      lastErr = e
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(`server tidak siap di ${url}: ${lastErr?.message ?? 'timeout'}`)
}

async function tryImportPlaywright() {
  try {
    return await import('playwright')
  } catch {
    return null
  }
}

async function centerOf(locator) {
  const box = await locator.boundingBox()
  assert(box, 'boundingBox handle tidak ditemukan')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function readRoomCount(page) {
  const heading = page.locator('h2', { hasText: /Ruangan di lantai ini \(\d+\)/ })
  await heading.waitFor({ state: 'visible', timeout: 10_000 })
  const txt = (await heading.textContent()) ?? ''
  const m = /Ruangan di lantai ini \((\d+)\)/.exec(txt)
  assert(m, `format heading ruangan tidak cocok: "${txt}"`)
  return Number(m[1])
}

async function runBrowser(playwright, baseUrl, user, pass) {
  const browser = await playwright.chromium.launch()
  const errors = []
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

    // 1. Login (mengikuti pola scripts/ui-gate.mjs)
    console.log('[e2e] 1. login')
    await page.goto(`${baseUrl}/login`)
    await page.fill('input[name=user]', user)
    await page.fill('input[name=pass]', pass)
    await Promise.all([
      page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15_000 }),
      page.click('form button'),
    ])
    assert(!new URL(page.url()).pathname.startsWith('/login'), 'login gagal: masih di /login')

    // 2. Buka /digital-twin dan masuk mode "Edit peta"
    console.log('[e2e] 2. buka /digital-twin -> Edit peta')
    await page.goto(`${baseUrl}/digital-twin`)
    const editBtn = page.getByRole('button', { name: 'Edit peta' })
    await editBtn.waitFor({ state: 'visible', timeout: 15_000 })
    await editBtn.click()

    await page.getByRole('heading', { name: 'Editor peta' }).waitFor({ state: 'visible', timeout: 15_000 })
    await page.getByText('Tersimpan', { exact: true }).waitFor({ state: 'visible', timeout: 15_000 })
    const rectBtn = page.getByRole('button', { name: 'Ruangan kotak' })
    await rectBtn.waitFor({ state: 'visible', timeout: 10_000 })

    // Fokus kamera ke gedung aktif agar klik gambar mendarat di dalam denah gedung
    const canvas = page.locator('.maplibregl-canvas')
    await canvas.waitFor({ state: 'visible', timeout: 10_000 })
    await page.getByRole('button', { name: 'Zoom ke pilihan / gedung' }).click()
    await page.waitForTimeout(900)

    // 3. Baca jumlah ruangan awal lewat tab "Cari"
    console.log('[e2e] 3. cek jumlah ruangan awal (tab Cari)')
    const cariTab = page.getByRole('tab', { name: 'Cari' })
    await cariTab.click()
    const countBefore = await readRoomCount(page)
    console.log(`[e2e]    ruangan awal: ${countBefore}`)

    // 4. Aktifkan "Ruangan kotak" (tombol toolbar / pintasan B) lalu gambar 2 klik
    console.log('[e2e] 4. pilih Ruangan kotak (B) & gambar ruangan (2 klik)')
    await rectBtn.click()
    assert((await rectBtn.getAttribute('aria-pressed')) === 'true', 'alat Ruangan kotak tidak aktif')

    const cbox = await canvas.boundingBox()
    assert(cbox, 'canvas peta tidak ditemukan')
    const cx = cbox.x + cbox.width / 2
    const cy = cbox.y + cbox.height / 2
    await page.mouse.click(cx - 35, cy - 25)
    await page.mouse.move(cx + 35, cy + 25, { steps: 5 })
    await page.mouse.click(cx + 35, cy + 25)

    // 5. Verifikasi jumlah ruangan bertambah 1 di tab "Cari"
    console.log('[e2e] 5. verifikasi jumlah ruangan bertambah')
    await cariTab.click()
    const countAfter = await readRoomCount(page)
    console.log(`[e2e]    ruangan sesudah gambar: ${countAfter}`)
    assert(countAfter === countBefore + 1, `jumlah ruangan harus ${countBefore + 1}, dapat ${countAfter}`)

    // Pastikan ruangan baru terpilih (klik entri terakhir di daftar ruangan tab Cari)
    const roomButtons = page.locator('h2:has-text("Ruangan di lantai ini") + div button')
    await roomButtons.last().click()

    const moveHandle = page.locator('[title="Seret: geser"]')
    await moveHandle.waitFor({ state: 'visible', timeout: 10_000 })

    // Tunggu >500ms (Y.UndoManager captureTimeout) agar seretan terpisah dari pembuatan ruangan
    await page.waitForTimeout(700)

    // 6. Seret move handle dan pastikan posisi berubah (steps kecil agar selesai dalam satu captureTimeout 500ms)
    console.log('[e2e] 6. seret move handle')
    const p0 = await centerOf(moveHandle)
    await page.mouse.move(p0.x, p0.y)
    await page.mouse.down()
    await page.mouse.move(p0.x + 56, p0.y + 28, { steps: 3 })
    await page.mouse.up()
    await page.waitForTimeout(250)

    const p1 = await centerOf(moveHandle)
    const movedDist = Math.hypot(p1.x - p0.x, p1.y - p0.y)
    console.log(`[e2e]    perpindahan handle: ${movedDist.toFixed(1)} px`)
    assert(movedDist > 12, `handle tidak berpindah cukup jauh (${movedDist.toFixed(1)} px)`)

    // 7. Ctrl+Z mengembalikan posisi ke p0
    console.log('[e2e] 7. Ctrl+Z urungkan seretan')
    await page.keyboard.press('Control+z')
    await page.waitForTimeout(250)

    const p2 = await centerOf(moveHandle)
    const undoErr = Math.hypot(p2.x - p0.x, p2.y - p0.y)
    console.log(`[e2e]    selisih posisi setelah Ctrl+Z: ${undoErr.toFixed(1)} px`)
    assert(undoErr <= 4, `Ctrl+Z tidak mengembalikan posisi (selisih ${undoErr.toFixed(1)} px)`)

    // 8. Esc saat menyeret ruangan langsung di peta membatalkan seretan ke posisi awal
    // Move handle digeser offset [0, 30] di bawah pusat ruangan, jadi pusat ruangan berada di (p2.x, p2.y - 30).
    console.log('[e2e] 8. Esc saat seret mengembalikan posisi awal')
    const rx = p2.x
    const ry = p2.y - 30
    await page.mouse.move(rx, ry)
    await page.mouse.down()
    await page.mouse.move(rx + 56, ry + 28, { steps: 3 })
    await page.waitForTimeout(200)

    const pMid = await centerOf(moveHandle)
    const dragDist = Math.hypot(pMid.x - p2.x, pMid.y - p2.y)
    console.log(`[e2e]    perpindahan tengah seret: ${dragDist.toFixed(1)} px`)
    assert(dragDist > 12, `ruangan tidak bergeser saat diseret langsung (${dragDist.toFixed(1)} px)`)

    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.waitForTimeout(250)

    const p3 = await centerOf(moveHandle)
    const escErr = Math.hypot(p3.x - p2.x, p3.y - p2.y)
    console.log(`[e2e]    selisih posisi setelah Esc: ${escErr.toFixed(1)} px`)
    assert(escErr <= 4, `Esc saat seret tidak mengembalikan posisi awal (selisih ${escErr.toFixed(1)} px)`)

    // 9. Klik "Selesai" dan pastikan keluar dari mode edit
    console.log('[e2e] 9. klik Selesai')
    await page.getByRole('button', { name: 'Selesai' }).click()
    await editBtn.waitFor({ state: 'visible', timeout: 10_000 })

    assert(errors.length === 0, `ada error halaman:\n${errors.join('\n')}`)
    console.log('[e2e] LULUS semua langkah editor')
  } finally {
    await browser.close()
  }
}

async function main() {
  // Mode di dalam container Playwright
  if (process.env.E2E_IN_CONTAINER === '1') {
    const { BASE_URL, E2E_USER, E2E_PASS } = process.env
    assert(BASE_URL && E2E_USER && E2E_PASS, 'BASE_URL, E2E_USER, E2E_PASS wajib')
    const pw = await import('playwright')
    await runBrowser(pw, BASE_URL, E2E_USER, E2E_PASS)
    return
  }

  // Mode host: bangun dist bila perlu, jalankan server sementara di port bebas + NETMAP_DATA sementara
  if (process.env.E2E_SKIP_BUILD !== '1' || !existsSync(resolve(ROOT, 'dist/index.html'))) {
    console.log('[e2e] membangun dist/ (vite build)…')
    const b = spawnSync('npx', ['vite', 'build'], { cwd: ROOT, stdio: 'inherit' })
    if (b.status !== 0) process.exit(b.status ?? 1)
  }

  const dataDir = mkdtempSync(join(tmpdir(), 'netmap-e2e-'))
  const port = await getFreePort()
  const baseUrl = `http://127.0.0.1:${port}`
  const user = 'e2e_admin'
  const pass = `e2e-${randomBytes(12).toString('hex')}`

  console.log(`[e2e] menjalankan server sementara di ${baseUrl} (data: ${dataDir})`)
  const srv = spawn(process.execPath, ['server/index.ts'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      NETMAP_DATA: dataDir,
      NETMAP_USER: user,
      NETMAP_PASS: pass,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const srvLogs = []
  srv.stdout.on('data', (d) => srvLogs.push(d.toString()))
  srv.stderr.on('data', (d) => srvLogs.push(d.toString()))

  try {
    await waitForServer(`${baseUrl}/login`)
    const localPw = await tryImportPlaywright()
    if (localPw) {
      await runBrowser(localPw, baseUrl, user, pass)
    } else {
      const uid = process.getuid?.() ?? 1000
      const gid = process.getgid?.() ?? 1000
      // -e NAMA tanpa nilai: kredensial diambil dari env, tidak muncul di argumen proses.
      const res = spawnSync(
        'docker',
        [
          'run', '--rm', '--network', 'host', '--ipc', 'host',
          '--user', `${uid}:${gid}`,
          '-e', 'HOME=/tmp',
          '-e', 'E2E_IN_CONTAINER=1',
          '-e', 'BASE_URL',
          '-e', 'E2E_USER',
          '-e', 'E2E_PASS',
          '-v', `${__filename}:/e2e/e2e-editor.mjs:ro`,
          PLAYWRIGHT_IMAGE,
          'sh', '-c',
          `mkdir -p /tmp/w && cd /tmp/w && npm init -y >/dev/null && npm i --silent --no-audit --no-fund playwright@${PLAYWRIGHT_VER} >/dev/null && cp /e2e/e2e-editor.mjs . && node e2e-editor.mjs`,
        ],
        {
          cwd: ROOT,
          env: { ...process.env, BASE_URL: baseUrl, E2E_USER: user, E2E_PASS: pass },
          stdio: 'inherit',
        },
      )
      if (res.error) throw res.error
      if (res.status !== 0) {
        if (srvLogs.length) console.error('--- server log ---\n' + srvLogs.join(''))
        process.exit(res.status ?? 1)
      }
    }
  } finally {
    srv.kill('SIGTERM')
    await new Promise((r) => setTimeout(r, 300))
    rmSync(dataDir, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

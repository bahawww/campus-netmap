// Smoke: setiap rute utama dimuat, isi utamanya tampil, tanpa galat konsol / exception / 5xx, tanpa luap horizontal.
// Desktop (project desktop, 1440px) dan ponsel 320/375/414px (project mobile). Di ponsel navbar bawah harus terlihat dan itemnya tidak beririsan.
// Tangkapan layar tiap kombinasi dilampirkan ke laporan (folder test-results/), bukan perbandingan snapshot.
// Daftar izin galat konsol (hanya host tile peta yang diblokir sandbox): lihat SMOKE_ALLOWED_HOSTS di e2e/smokeHelpers.ts.
//   PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npx playwright test e2e/smoke.spec.ts --workers=2
import { readFileSync } from 'node:fs'
import { test, expect, waitMap, openTwin, enterEditor, LTT, type Page } from './fixtures'
import { smokeBottomNav, smokeBottomNavBottom, smokeFormat, smokeNoOverflowX, smokeShot, smokeWatch } from './smokeHelpers'

// Rute detail diambil dari data seed sekali per worker (beforeAll). null = data tidak punya entri itu.
interface Found { alarm: { path: string; name: string } | null; device: { path: string; name: string } | null; building: { path: string; name: string } | null }
let found: Found = { alarm: null, device: null, building: null }

interface Route {
  name: string
  /** Path tetap, atau dari data seed. null = lewati (tidak ada data). */
  path: (f: Found) => string | null
  /** Tunggu sampai judul/isi utama terlihat. */
  ready: (page: Page, f: Found) => Promise<void>
  /** Buka halaman dengan cara khusus (mis. editor). Default: page.goto(path). */
  open?: (page: Page, path: string) => Promise<void>
  /** Navbar bawah ponsel diharapkan ada. false: halaman di luar shell (login) atau editor ponsel (punya bilah sendiri). */
  nav: boolean
  /** Rute tanpa sesi. */
  guest?: boolean
}

const h1 = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name, exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 })

const ROUTES: Route[] = [
  {
    name: 'Halaman masuk (/login)', path: () => '/login', nav: false, guest: true,
    ready: async (page) => {
      await expect(page.getByRole('heading', { level: 1, name: 'Campus NetMap' })).toBeVisible()
      await expect(page.locator('input[name=user]')).toBeVisible()
      await expect(page.locator('input[name=pass]')).toBeVisible()
    },
  },
  { name: 'Ringkasan (/)', path: () => '/', nav: true, ready: (page) => h1(page, 'Ringkasan kampus') },
  { name: 'Alarm (/alarm)', path: () => '/alarm', nav: true, ready: (page) => h1(page, 'Alarm & pemeliharaan') },
  {
    name: 'Detail alarm (/alarm/:id)', path: (f) => f.alarm?.path ?? null, nav: true,
    ready: async (page, f) => { await expect(page.getByRole('heading', { level: 2, name: f.alarm!.name, exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 }) },
  },
  { name: 'Pemantauan (/pemantauan)', path: () => '/pemantauan', nav: true, ready: (page) => h1(page, 'Pemantauan telemetri') },
  {
    name: 'Digital twin (/digital-twin)', path: () => '/digital-twin', nav: true,
    ready: async (page) => {
      await waitMap(page)
      await expect(page.getByRole('heading', { level: 1, name: 'Digital twin jaringan kampus' }).first()).toBeAttached()
    },
  },
  {
    // Topologi tidak punya rute sendiri: tampilan ?view=topologi di dalam Digital twin
    name: 'Topologi (/digital-twin?view=topologi)', path: () => '/digital-twin?view=topologi', nav: true,
    ready: async (page) => {
      await expect(page.getByLabel('Pohon topologi')).toBeVisible({ timeout: 30_000 })
      await expect(page.locator('.react-flow__node').first()).toBeVisible()
    },
  },
  {
    // Editor lantai dibuka seperti e2e/editor.spec.ts: digital twin 2D di gedung LTT lantai 1, lalu "Edit peta".
    // Di ponsel editor memakai bilahnya sendiri, navbar bawah sengaja disembunyikan (src/shell/Shell.tsx: phoneEditing).
    name: 'Editor lantai (Edit peta)', path: () => `/digital-twin?b=${LTT.id}&floor=0`, nav: false,
    open: async (page) => { await openTwin(page, { b: LTT.id, floor: 0 }); await enterEditor(page) },
    ready: async (page) => { await waitMap(page) },
  },
  { name: 'Perangkat (/perangkat)', path: () => '/perangkat', nav: true, ready: (page) => h1(page, 'Perangkat') },
  {
    name: 'Detail perangkat (/perangkat/:id)', path: (f) => f.device?.path ?? null, nav: true,
    // Judul detail = ikon + nama perangkat; cocokkan nama sebagai bagian dari nama aksesibel
    ready: async (page, f) => { await expect(page.getByRole('heading', { level: 1, name: f.device!.name }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 }) },
  },
  { name: 'Laporan (/laporan)', path: () => '/laporan', nav: true, ready: (page) => h1(page, 'Laporan') },
  {
    name: 'Laporan gedung (/laporan/:gedung)', path: (f) => f.building?.path ?? null, nav: true,
    ready: async (page, f) => { await expect(page.getByRole('heading', { level: 2, name: f.building!.name, exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 }) },
  },
  {
    // Halaman Log/Syslog dihapus 15 Des 2026 (/log dialihkan ke /, lihat next.config.ts). Log yang tersisa: tab "Log aktivitas" di Akses.
    name: 'Log aktivitas (/akses?tab=log)', path: () => '/akses?tab=log', nav: true,
    ready: async (page) => {
      await expect(page.getByRole('tab', { name: 'Log aktivitas' })).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByRole('region', { name: 'Log aktivitas' })).toBeVisible({ timeout: 30_000 })
    },
  },
  { name: 'Akun (/akun)', path: () => '/akun', nav: true, ready: (page) => h1(page, 'Akun saya') },
  { name: 'Akses (/akses)', path: () => '/akses', nav: true, ready: (page) => h1(page, 'Akses') },
]

// Viewport: desktop memakai viewport project desktop; ponsel tiga lebar dengan tinggi perangkat nyata
const VIEWPORTS = [
  { label: 'desktop', project: 'desktop', size: null },
  { label: 'ponsel 320px', project: 'mobile', size: { width: 320, height: 568 } },
  { label: 'ponsel 375px', project: 'mobile', size: { width: 375, height: 812 } },
  { label: 'ponsel 414px', project: 'mobile', size: { width: 414, height: 896 } },
] as const

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')


// Nama dari data seed (server tes mengisi database kosong dari public/data), dicari lewat id di href
const seedName = (file: string, id: string) => {
  const raw = JSON.parse(readFileSync(`public/data/${file}`, 'utf8')) as { features?: { properties: { id: string; name: string } }[] } | { id: string; name: string }[]
  const rows = Array.isArray(raw) ? raw : (raw.features ?? []).map((f) => f.properties)
  return rows.find((r) => r.id === id)?.name ?? null
}

test.beforeAll(async ({ browser, workerStorageState }, workerInfo) => {
  test.setTimeout(120_000)
  const baseURL = workerInfo.project.use.baseURL!
  const ctx = await browser.newContext({ baseURL, storageState: workerStorageState, viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const href = async (list: string, sel: string) => {
    await page.goto(list)
    return page.locator(sel).first().getAttribute('href', { timeout: 20_000 }).catch(() => null)
  }
  const idOf = (h: string) => decodeURIComponent(new URL(h, baseURL).pathname.split('/')[2])
  // Baris alarm bukan tautan: id dari API. Alarm seed muncul setelah monitor berjalan, jadi tunggu sebentar (sama dengan e2e/mobileAudit.spec.ts)
  const first = async () => ((await (await page.request.get('/api/alarms')).json()) as { id: number; name: string; device: string }[])[0]
  const alarm = await expect.poll(async () => (await first())?.id, { timeout: 20_000 }).toBeTruthy().then(first, () => undefined)
  const dev = await href('/perangkat', 'a[href^="/perangkat/"]')
  const devName = dev ? seedName('devices.geojson', idOf(dev)) : null
  // Tautan gedung: bukan "Seluruh kampus" (/laporan/kampus)
  const bld = await href('/laporan', 'a[href^="/laporan/"]:not([href^="/laporan/kampus"])')
  const bldName = bld ? seedName('building.json', idOf(bld)) : null
  found = {
    alarm: alarm ? { path: `/alarm/${alarm.id}`, name: alarm.name || alarm.device } : null,
    device: dev && devName ? { path: dev, name: devName } : null,
    building: bld && bldName ? { path: bld, name: bldName } : null,
  }
  await ctx.close()
})

for (const vp of VIEWPORTS) for (const route of ROUTES) {
  test.describe(() => {
    if (route.guest) test.use({ storageState: { cookies: [], origins: [] } })

    test(`smoke ${vp.label}: ${route.name}`, async ({ page, baseURL }, testInfo) => {
      test.skip(testInfo.project.name !== vp.project, `khusus project ${vp.project}`)
      const path = route.path(found)
      test.skip(!path, `data seed tidak punya entri untuk ${route.name}`)
      if (vp.size) await page.setViewportSize(vp.size)
      const watch = smokeWatch(page, baseURL!)
      try {
        if (route.open) await route.open(page, path!)
        else await page.goto(path!)
        await route.ready(page, found)
        await page.waitForLoadState('networkidle')
        await page.waitForTimeout(500) // galat yang muncul sesaat setelah render pertama (efek, fetch susulan) ikut tertangkap
        await smokeShot(page, testInfo, `${slug(vp.label)}-${slug(route.name)}`)
        // Cek lanjutan memakai soft assertion: satu run melaporkan semua masalah rute ini sekaligus
        await smokeNoOverflowX(page)
        if (vp.project === 'mobile') {
          if (route.nav) await smokeBottomNav(page)
          else await expect.soft(page.getByRole('navigation', { name: 'Navigasi utama ponsel' })).toHaveCount(0)
        }
      } finally {
        await testInfo.attach('galat-konsol.json', { body: JSON.stringify({ issues: watch.issues, allowed: watch.allowed }, null, 2), contentType: 'application/json' })
      }
      expect.soft(watch.issues, `galat di ${path} (${vp.label}):\n${smokeFormat(watch.issues)}`).toEqual([])
    })
  })
}

// BUG (ditemukan smoke 18 Des 2026): tautan navbar bawah ponsel 66px (pt-2 8 + ikon h-8 32 + gap-1 4 + label 18 + pb-1 4)
// di dalam baris <ul class="h-16"> 64px (src/shell/BottomNav.tsx:28-33). Tautan melewati tepi bawah navbar/layar 2px dan dokumen
// bisa digulir vertikal 2px di semua halaman ponsel (scrollHeight = innerHeight + 2). Aktifkan lagi (fixme -> test) setelah diperbaiki.
for (const vp of VIEWPORTS.filter((v) => v.project === 'mobile')) {
  test.fixme(`smoke ${vp.label}: navbar bawah tidak melewati tepi bawah layar`, async ({ page }) => {
    test.skip(test.info().project.name !== 'mobile', 'khusus ponsel')
    await page.setViewportSize(vp.size!)
    await page.goto('/digital-twin') // peta penuh layar: dokumen sendiri tidak boleh bisa digulir
    await waitMap(page)
    await smokeBottomNavBottom(page)
  })
}

// /log lama harus dialihkan ke Ringkasan tanpa galat
test('smoke: /log lama dialihkan ke Ringkasan', async ({ page, baseURL }) => {
  const watch = smokeWatch(page, baseURL!)
  await page.goto('/log')
  await expect(page).toHaveURL(/\/$/)
  await h1(page, 'Ringkasan kampus')
  await page.waitForLoadState('networkidle')
  expect(watch.issues, smokeFormat(watch.issues)).toEqual([])
})

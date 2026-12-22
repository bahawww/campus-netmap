// Ponsel: tautan dan merek dari/ke Digital twin memakai View Transitions, yang melukis potret halaman di atas semua elemen.
// Navbar bawah harus tetap di atasnya: pikselnya sama di awal dan di akhir transisi, walau halaman di belakangnya memudar.
import { test, expect, type Page } from './fixtures'

// Jeda semua animasi transisi dan loncat ke titik tertentu (0..1), supaya potretnya tidak bergantung pada kecepatan mesin
const seek = (page: Page, at: number) => page.evaluate((at) => {
  for (const a of document.getAnimations()) {
    if (!(a.effect as KeyframeEffect).pseudoElement?.startsWith('::view-transition')) continue
    a.pause()
    a.currentTime = Number(a.effect!.getComputedTiming().endTime) * at
  }
}, at)

// Tahan transisi di dalam halaman begitu siap, sebelum sempat selesai sendiri
const hold = (page: Page) => page.evaluate(() => {
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = ((cb: () => void) => {
      const t = start(cb)
      void t.ready.then(() => { for (const a of document.getAnimations()) a.pause(); document.documentElement.dataset.vtHeld = '1' })
      document.startViewTransition = start
      return t
    }) as typeof document.startViewTransition
  })

test('navbar tidak tertimpa selama transisi dari dan ke Digital twin', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile', 'navbar bawah hanya ada di ponsel')
  await page.emulateMedia({ reducedMotion: 'no-preference' }) // config memakai reduce, yang melewati transisi
  await page.goto('/')
  await expect(page.locator('.maplibregl-canvas')).toBeVisible({ timeout: 30_000 })
  const nav = page.getByRole('navigation', { name: 'Navigasi utama ponsel' })
  const still = nav.getByRole('link', { name: 'Pemantauan' }) // tidak pernah aktif di rute tes ini
  const toTwin = page.locator('[role=main] a[href^="/digital-twin"]').filter({ visible: true }).first()
  const toHome = page.getByRole('link', { name: /ke Ringkasan$/ })
  for (const [name, link] of [['Digital twin', toTwin], ['Ringkasan', toHome], ['Digital twin', toTwin]] as const) {
    const clip = (await still.boundingBox())!
    await hold(page)
    await link.click()
    await expect(page.locator('html[data-vt-held]')).toHaveCount(1)
    await seek(page, 0.05)
    const early = await page.screenshot({ clip, animations: 'allow' })
    await seek(page, 0.95)
    const late = await page.screenshot({ clip, animations: 'allow' })
    await page.evaluate(() => { delete document.documentElement.dataset.vtHeld; for (const a of document.getAnimations()) a.play() })
    await expect(page.locator('html.vt-page')).toHaveCount(0)
    expect(late.equals(early), `navbar tertimpa saat pindah ke ${name}`).toBe(true)
  }
})

test('ketuk navbar: isi berganti seketika tanpa View Transition', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile', 'navbar bawah hanya ada di ponsel')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.evaluate(() => {
    const w = window as unknown as { __vt: number }, start = document.startViewTransition.bind(document)
    w.__vt = 0
    document.startViewTransition = ((o: () => void) => { w.__vt++; return start(o) }) as typeof document.startViewTransition
  })
  const nav = page.getByRole('navigation', { name: 'Navigasi utama ponsel' })
  for (const [name, url] of [['Perangkat', /\/perangkat$/], ['Digital twin', /\/digital-twin/], ['Pemantauan', /\/pemantauan$/]] as const) {
    await nav.getByRole('link', { name }).tap()
    await expect(nav.locator('[aria-current=page]')).toHaveText(name)
    await expect(page).toHaveURL(url)
  }
  expect(await page.evaluate(() => (window as unknown as { __vt: number }).__vt)).toBe(0)
})

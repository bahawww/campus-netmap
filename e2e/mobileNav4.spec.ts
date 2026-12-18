// Navbar bawah ponsel: 4 item (tanpa Alarm); tautan "Lihat semua alarm" ada di panel lonceng. Semua halaman, terang dan gelap, 320 dan 375 px.
import { mkdirSync } from 'node:fs'
import { test, expect } from './fixtures'

const SHOTS = 'test-results/mobile-nav-4'
const PAGES = ['/', '/pemantauan', '/laporan', '/digital-twin', '/alarm', '/perangkat', '/akses', '/akun']
const LABELS = ['Ringkasan', 'Pemantauan', 'Digital twin', 'Perangkat']

for (const width of [320, 375]) for (const scheme of ['light', 'dark'] as const) {
  test(`ponsel ${width}px ${scheme}: 4 item navbar, tanpa Alarm, tanpa luap`, async ({ page }) => {
    test.skip(test.info().project.name !== 'mobile', 'khusus ponsel')
    mkdirSync(SHOTS, { recursive: true })
    await page.setViewportSize({ width, height: 812 })
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    for (const path of PAGES) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      const nav = page.getByRole('navigation', { name: 'Navigasi utama ponsel' })
      await expect(nav).toBeVisible()
      const links = nav.getByRole('link')
      await expect(links).toHaveCount(4)
      expect(await links.allInnerTexts()).toEqual(LABELS)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      // label tab utuh, tidak terpotong, dan setiap tab selebar seperempat bilah
      const bad = await nav.evaluate((el) => [...el.querySelectorAll('a')].filter((a) => { const l = a.querySelector('span:last-child') as HTMLElement; return l.scrollWidth > l.clientWidth + 1 || a.getBoundingClientRect().right > innerWidth + 0.5 }).map((a) => a.textContent))
      expect(bad).toEqual([])
      await page.screenshot({ path: `${SHOTS}/${width}-${scheme}-${path === '/' ? 'ringkasan' : path.slice(1)}.png` })
    }
    // Lonceng: tautan ke /alarm terlihat utuh di dalam layar
    await page.goto('/perangkat')
    await page.getByRole('button', { name: /^Notifikasi/ }).click()
    const link = page.getByRole('link', { name: /^Lihat semua alarm/ })
    await expect(link).toBeVisible()
    const box = (await link.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(box.height).toBeGreaterThanOrEqual(44)
    await page.screenshot({ path: `${SHOTS}/${width}-${scheme}-lonceng.png` })
    await link.click()
    await expect(page).toHaveURL(/\/alarm$/)
    await expect(page.getByRole('link', { name: /^Lihat semua alarm/ })).toHaveCount(0) // halaman notifikasi tertutup
  })
}

// Galeri primitif (app/dev/ui). Hanya ada bila server dijalankan dengan NETMAP_DEV_PAGES=1:
//   NETMAP_DEV_PAGES=1 npx playwright test e2e/devui.spec.ts
import { test, expect } from './fixtures'

const ON = process.env.NETMAP_DEV_PAGES === '1'

test.describe('galeri UI', () => {
  test.skip(!ON, 'butuh NETMAP_DEV_PAGES=1')

  test('semua entri registry terender di kolom terang dan gelap tanpa galat konsol', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('/dev/ui')
    const main = page.locator('main[data-registry-count]')
    await expect(main).toBeVisible()
    const count = Number(await main.getAttribute('data-registry-count'))
    expect(count).toBeGreaterThan(0)
    for (const theme of ['light', 'dark']) {
      const col = page.locator(`[data-theme-column=${theme}]`)
      await expect(col.locator('[data-entry]')).toHaveCount(count)
      for (const sec of await col.locator('[data-entry]').all()) await expect(sec.locator('[data-cell]').first()).toBeVisible()
    }
    await expect(page.locator('[data-theme-column=dark]')).toHaveClass(/\bdark\b/)
    // Lingkup .dark terpasang (color-scheme berbeda). Warna latar belum dibandingkan: sampai CSS lama (tokens.css, Astryx) dicabut,
    // nama token yang sama (--color-bg, ...) masih ditimpa nilai lama di kedua kolom.
    const scheme = (t: string) => page.locator(`[data-theme-column=${t}]`).evaluate((el) => getComputedStyle(el).colorScheme)
    expect(await scheme('light')).toBe('light')
    expect(await scheme('dark')).toBe('dark')
    expect(errors).toEqual([])
  })
})

test('galeri tertutup (404) tanpa NETMAP_DEV_PAGES=1', async ({ page }) => {
  test.skip(ON, 'dibuka lewat NETMAP_DEV_PAGES=1')
  const res = await page.goto('/dev/ui')
  expect(res?.status()).toBe(404)
})

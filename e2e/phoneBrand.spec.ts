// Pemilik (15 Des 2026): di ponsel, pojok kiri atas bilah atas bukan nama halaman (dobel dengan h1) tapi logo + nama aplikasi.
// Sistem desain 03 (18 Des): bilah HP 52 hanya menampilkan logo; nama aplikasi tetap ada untuk pembaca layar (sr-only, lebar 1 px).
import { test, expect } from './fixtures'

const PAGES = [['/', 'Ringkasan'], ['/pemantauan', 'Pemantauan'], ['/perangkat', 'Perangkat'], ['/alarm', 'Alarm']] as const

for (const [path, name] of PAGES) {
  test(`ponsel: kiri atas ${path} = logo + Campus NetMap, h1 tetap ${name}`, async ({ page }) => {
    test.skip(test.info().project.name !== 'mobile', 'khusus ponsel')
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const brand = page.getByRole('link', { name: 'Campus NetMap, ke Ringkasan' })
    await expect(brand).toBeVisible()
    await expect(brand).toContainText('Campus NetMap')
    await expect(brand.locator('svg')).toBeVisible()
    // Tidak ada teks nama halaman di bilah atas; nama halaman tetap di h1 dan judul tab
    await expect(brand.locator('..')).toHaveText('Campus NetMap')
    await expect(page.getByRole('heading', { level: 1 }).first()).toContainText(name)
    await expect(page).toHaveTitle(path === '/' ? /Ringkasan · Campus NetMap|Campus NetMap/ : new RegExp(`${name} · Campus NetMap`))
    // Isi bilah atas tidak meluber di 320 px
    await page.setViewportSize({ width: 320, height: 700 })
    const over = await page.evaluate(() => {
      const bar = document.querySelector('nav[aria-label="Navigasi utama"]')!
      return [bar, ...bar.querySelectorAll('*')].filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width && (r.right > innerWidth + 0.5 || r.left < -0.5)
      }).length + (document.documentElement.scrollWidth > innerWidth ? 1 : 0)
    })
    expect(over).toBe(0)
    // Merek tidak menimpa tombol di kanannya, dan teks namanya utuh (tampil penuh atau disembunyikan, tidak terpotong)
    const clash = await page.evaluate(() => {
      const bar = document.querySelector('nav[aria-label="Navigasi utama"]')!
      const a = bar.querySelector('a[href="/"]')!
      const name = a.querySelector('span') as HTMLElement
      const right = Math.max(...[...a.children].filter((e) => e.getBoundingClientRect().width).map((e) => e.getBoundingClientRect().right))
      const hit = [...bar.querySelectorAll('button, a')].filter((e) => !a.contains(e) && e.getBoundingClientRect().width && e.getBoundingClientRect().left < right - 0.5).length
      return hit + (name.offsetWidth > 1 && name.scrollWidth > name.clientWidth + 1 ? 1 : 0)
    })
    expect(clash).toBe(0)
  })
}

test('ponsel: ketuk merek menuju Ringkasan', async ({ page }) => {
  test.skip(test.info().project.name !== 'mobile', 'khusus ponsel')
  await page.goto('/perangkat')
  await page.getByRole('link', { name: 'Campus NetMap, ke Ringkasan' }).click()
  await expect(page).toHaveURL(/\/$/)
})

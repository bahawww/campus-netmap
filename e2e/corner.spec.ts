// Pemilik (14 Des 2026): sudut area konten harus sama di semua halaman, seperti Apple. Di desktop main dibulatkan dan memotong isinya
// (peta, baris atas, panel terbelah tidak boleh menimpa sudut); di bawah lg sidebar tidak ada, jadi sudutnya siku.
import { test, expect } from './fixtures'

const PAGES = ['/', '/digital-twin', '/pemantauan', '/perangkat', '/alarm', '/laporan', '/log', '/akun', '/akses']

for (const path of PAGES) {
  test(`sudut area konten: ${path}`, async ({ page }) => {
    await page.goto(path)
    const main = page.getByRole('main')
    const desktop = test.info().project.name === 'desktop'
    await expect(main).toHaveCSS('border-top-left-radius', desktop ? '22px' : '0px')
    if (desktop) await expect(main).not.toHaveCSS('overflow-x', 'visible')
  })
}

// Mode gelap: halaman penuh dulu dicat warna yang sama dengan sidebar, jadi sudutnya tidak kelihatan walau radiusnya ada
for (const path of ['/perangkat', '/digital-twin']) {
  test(`sudut kelihatan di mode gelap: ${path}`, async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop', 'di bawah lg tidak ada sidebar')
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(path)
    const sheet = path === '/perangkat' ? page.locator('[data-toprow] + *').first().locator(':scope > *').first() : page.locator('[data-toprow]')
    await expect(sheet).toHaveCSS('background-color', 'rgb(36, 38, 43)')
  })
}

// Pemilik (16 Des 2026): sudut membulat di pojok konten + garis sidebar = dua tepi berimpit, dibuang. Area konten menempel rata
// ke chrome dengan garis rambut saja (gaya Mail/Finder), sama di semua halaman dan semua lebar.
import { test, expect } from './fixtures'

const PAGES = ['/', '/digital-twin', '/pemantauan', '/perangkat', '/alarm', '/laporan', '/akun', '/akses']

for (const path of PAGES) {
  test(`sudut area konten: ${path}`, async ({ page }) => {
    await page.goto(path)
    const main = page.getByRole('main')
    await expect(main).toHaveCSS('border-top-left-radius', '0px')
  })
}

// Mode gelap: isi halaman (daftar dan dasbor) beda warna dari chrome, jadi batas chrome-konten terbaca. Twin dikecualikan:
// bilah alatnya sengaja berwarna chrome (menyatu dengan bilah atas).
for (const path of ['/perangkat', '/']) {
  test(`isi beda dari chrome di mode gelap: ${path}`, async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop', 'di bawah lg tidak ada sidebar')
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const { corner, bar } = await page.evaluate(() => {
      const main = document.querySelector('[role=main]')!.getBoundingClientRect()
      const paint = (el: Element | null): string => {
        for (; el; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c }
        return ''
      }
      return { corner: paint(document.elementFromPoint(main.left + 24, main.top + 4)), bar: getComputedStyle(document.querySelector('.astryx-app-shell')!).backgroundColor }
    })
    expect(corner).not.toBe('')
    expect(corner).not.toBe(bar)
  })
}

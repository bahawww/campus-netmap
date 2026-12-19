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

// Mode gelap (mockup list-dark-1440, ringkasan-dark-1440): chrome dan latar halaman sama hitam; batas konten dibaca dari kartu
// yang berlatar surface (beda dari chrome). Twin dikecualikan: peta mengisi seluruh area.
for (const path of ['/perangkat', '/']) {
  test(`mode gelap: latar halaman sama dengan chrome, kartu beda: ${path}`, async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop', 'di bawah lg tidak ada sidebar')
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const { corner, bar, card } = await page.evaluate(() => {
      const mainEl = document.querySelector('[role=main]')!
      const main = mainEl.getBoundingClientRect()
      const paint = (el: Element | null): string => {
        for (; el; el = el.parentElement) { const c = getComputedStyle(el).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c }
        return ''
      }
      const bar = getComputedStyle(document.querySelector('[data-app-shell]')!).backgroundColor
      let card = ''
      for (const el of Array.from(mainEl.querySelectorAll('*')).slice(0, 600)) {
        const c = getComputedStyle(el).backgroundColor
        const r = el.getBoundingClientRect()
        if (r.width > 200 && r.height > 80 && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent' && c !== bar) { card = c; break }
      }
      return { corner: paint(document.elementFromPoint(main.left + 4, main.top + 4)), bar, card }
    })
    expect(corner).toBe(bar)
    expect(card).not.toBe('')
  })
}

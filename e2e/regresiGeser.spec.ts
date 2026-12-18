// Regresi geser dibanding alpha 0abc98a: kolom daftar tidak boleh naik menimpa baris tab.
// Akses (desktop): baris tab duduk di garis bawah pita, daftar mulai tepat di bawahnya (alpha: tab 143..184, daftar 184 pada 1440 x 900).
// Alarm (redesign, mockup alarm-light-1440): tab = SegmentedControl (role=radiogroup), isi tab (region "Aktif": kartu daftar, atau
// keadaan tenang bila tanpa alarm) mulai 16 px (mt-4) di bawah baris bilah alat.
import { test, expect, isMobile, type Page } from './fixtures'

const CASES: { path: string; list: string; tabs: (page: Page) => ReturnType<Page['getByRole']>; gap: number }[] = [
  { path: '/alarm', list: 'Aktif', tabs: (page) => page.getByRole('radiogroup', { name: 'Tampilan alarm' }), gap: 16 },
  { path: '/akses', list: 'Daftar pengguna', tabs: (page) => page.getByRole('tablist'), gap: 0 },
]

for (const { path, list, tabs: tabsOf, gap } of CASES) {
  test(`${path}: kolom daftar tidak naik menimpa baris tab`, async ({ page }) => {
    test.skip(isMobile(page), 'khusus desktop (pita dan dua kolom)')
    await page.goto(path)
    const tabs = tabsOf(page).filter({ visible: true }).first()
    const section = page.getByRole('region', { name: list, exact: true }).filter({ visible: true }).first()
    await expect(tabs).toBeVisible()
    await expect(section).toBeVisible()
    const t = (await tabs.boundingBox())!
    const s = (await section.boundingBox())!
    const d = s.y - (t.y + t.height)
    expect(d, `daftar mulai di y=${s.y}, tab berakhir di y=${t.y + t.height}`).toBeGreaterThanOrEqual(-0.5)
    expect(Math.abs(d - gap), `daftar mulai di y=${s.y}, tab berakhir di y=${t.y + t.height}, jarak harus ${gap}`).toBeLessThanOrEqual(1)
  })
}

// Regresi header ponsel: avatar akun duduk 16 px dari tepi kanan layar (alpha 0abc98a: kanan tombol = lebar - 16).
// Dulu `coarse:mx-1` menang atas `max-lg:mx-0`, sehingga avatar bergeser 4 px dan tombol kanan lain 8 px.
test('ponsel: avatar akun di header 16 px dari tepi kanan', async ({ page }) => {
  test.skip(!isMobile(page), 'khusus ponsel')
  await page.goto('/alarm')
  const btn = page.getByRole('button', { name: /^Menu akun/ }).filter({ visible: true }).first()
  await expect(btn).toBeVisible()
  const b = (await btn.boundingBox())!
  const vw = page.viewportSize()!.width
  expect(Math.abs(vw - (b.x + b.width) - 16), `kanan avatar di x=${b.x + b.width}, lebar layar ${vw}`).toBeLessThanOrEqual(1)
})

// Regresi kaki kartu ponsel: tombol ghost ditarik 12 px ke kiri supaya teksnya segaris dengan tepi isi kartu
// (aturan .nm-panel-foot di tokens.css, butuh data-variant/data-size di Button). Alpha 0abc98a: tombol x = tepi isi - 12.
test('ponsel: tombol ghost kaki "Perlu perhatian" segaris dengan tepi isi', async ({ page }) => {
  test.skip(!isMobile(page), 'khusus ponsel')
  await page.goto('/')
  const btn = page.getByRole('link', { name: /^Semua alarm/ }).filter({ visible: true }).first()
  await expect(btn).toBeVisible()
  const { bx, fx } = await btn.evaluate((el) => {
    const foot = el.closest('.nm-panel-foot')!
    const pad = parseFloat(getComputedStyle(foot).paddingLeft)
    return { bx: el.getBoundingClientRect().x, fx: foot.getBoundingClientRect().x + pad }
  })
  expect(Math.abs(bx - (fx - 12)), `tombol di x=${bx}, tepi isi kaki di x=${fx}`).toBeLessThanOrEqual(1)
})

// Regresi muat awal: tidak ada tooltip yang terbuka tanpa disentuh. Dulu CriticalAlarm memindah fokus ke lonceng saat
// muat, dan tooltip "Notifikasi" menutupi judul halaman di desktop dan ponsel.
test('muat awal: tidak ada tooltip terbuka dan fokus tidak di lonceng', async ({ page }) => {
  await page.goto('/alarm')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.waitForTimeout(800)
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  expect(await page.evaluate(() => !!document.activeElement?.closest('[data-bell]'))).toBe(false)
})

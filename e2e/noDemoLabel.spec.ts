// Pemilik (14 Des 2026): tidak ada tulisan atau keterangan "Data contoh" di seluruh UI. Server tes memakai sumber dummy,
// jadi kalau pil status atau keterangan peta kembali menampilkannya, tes ini gagal.
import { test, expect } from './fixtures'

const PAGES = ['/', '/digital-twin', '/pemantauan', '/perangkat', '/alarm', '/laporan', '/log', '/akun', '/akses']

for (const path of PAGES) {
  test(`tanpa keterangan data contoh: ${path}`, async ({ page }) => {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(2000) // pil status muncul setelah sumber metrik diketahui (≤1,5 dtk)
    await expect(page.getByText(/data contoh/i)).toHaveCount(0)
    await expect(page.getByText(/^\s*Contoh\s*$/)).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Status koneksi: Data contoh/ })).toHaveCount(0)
    // Pil hilang = baris atas desktop tanpa aksi tidak boleh tinggal sebagai celah kosong di atas judul
    const emptyRowShown = await page.evaluate(() => [...document.querySelectorAll('[data-toprow]')].some((r) =>
      r.getBoundingClientRect().height > 0 && !r.querySelector('[data-pill]') && !r.querySelector('[data-actions]')?.childElementCount))
    expect(emptyRowShown).toBe(false)
    // Rapat: judul halaman langsung di bawah topbar (52 px + padding 24 px), tanpa baris aksi sendiri di atasnya
    const h1 = page.locator('main h1, [data-vt-page] h1').first()
    if (test.info().project.name === 'desktop' && await h1.count()) expect((await h1.boundingBox())!.y).toBeLessThan(110)
  })
}

// Pemilik (14 Des 2026): label tab dan filter di ponsel tidak boleh terpotong ("Log aktivita", "Semua 1…", "Ditangan…").
import { test, expect } from './fixtures'

// Elemen teks yang terpotong: lebar isi melebihi kotaknya, atau kotaknya keluar dari layar
const clipped = (s: string) => [...document.querySelectorAll(s)].flatMap((root) =>
  [root, ...root.querySelectorAll('*')].filter((el) => {
    const r = el.getBoundingClientRect()
    if (!r.width || !(el as HTMLElement).innerText?.trim()) return false
    return el.scrollWidth > el.clientWidth + 1 || r.right > innerWidth + 0.5 || r.left < -0.5
  }).map((el) => (el as HTMLElement).innerText.trim()))

for (const [path, sel] of [['/akses', '[role=tablist]'], ['/alarm', '[role=tablist], [role=radiogroup]']] as const) {
  test(`ponsel: tab/filter ${path} tidak terpotong`, async ({ page }) => {
    test.skip(test.info().project.name !== 'mobile', 'khusus ponsel')
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    await expect(page.locator(sel.split(',')[0]).first()).toBeVisible()
    // Server tes nyaris tanpa alarm (hitungan 0); live punya ratusan. Ukur dengan angka tiga digit seperti live.
    await page.evaluate((s) => document.querySelectorAll(s).forEach((root) => {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeValue = n.nodeValue!.replace(/\d+/g, '188')
    }), sel)
    expect(await page.evaluate(clipped, sel)).toEqual([])
  })
}

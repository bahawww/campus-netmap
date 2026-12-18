// Mengunci angka spesifikasi UI ponsel: navbar bawah 64 + inset aman, indikator aktif 56 x 32, ikon 20 (sistem desain 04), label >= 12 di semua lebar ("Pemantauan" 12 px muat di sel 80 px pada 320),
// header 52 (sistem desain 03), satu H1 per halaman, dan tidak ada isi yang tertutup navbar. Angka dibaca dari DOM sungguhan (isMobile + hasTouch).
import { test, expect } from './fixtures'

const ROUTES = ['/', '/pemantauan', '/laporan', '/digital-twin', '/alarm', '/perangkat', '/akses', '/akun']

test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 3 })

for (const width of [320, 375, 414]) {
  test(`spesifikasi ponsel ${width}px`, async ({ page }) => {
    test.skip(test.info().project.name !== 'mobile', 'khusus ponsel')
    await page.setViewportSize({ width, height: 740 })
    for (const route of ROUTES) {
      await page.goto(route)
      await page.waitForLoadState('networkidle')
      const m = await page.evaluate(() => {
        const nav = document.querySelector('nav[aria-label="Navigasi utama ponsel"]') as HTMLElement
        const ncs = getComputedStyle(nav)
        const navRect = nav.getBoundingClientRect()
        const links = [...nav.querySelectorAll('a')] as HTMLElement[]
        const on = nav.querySelector('a[aria-current="page"]') as HTMLElement | null
        const ind = (on ?? links[0]).firstElementChild as HTMLElement // rute tanpa tab (Alarm, Akses, Akun): ukur kotak indikator tab pertama
        const ir = ind?.getBoundingClientRect()
        const svg = ind?.querySelector('svg')?.getBoundingClientRect()
        const label = links.map((a) => a.lastElementChild as HTMLElement)
        const hdr = document.querySelector('[aria-label="Navigasi utama"]') as HTMLElement
        const hs = getComputedStyle(hdr)
        const h1 = [...document.querySelectorAll('h1')].filter((h) => h.getBoundingClientRect().height > 0 && getComputedStyle(h).visibility !== 'hidden')
        // elemen terlihat paling bawah di dalam area isi (bukan navbar) setelah scroll ke dasar
        const scrollers = [document.scrollingElement!, ...document.querySelectorAll<HTMLElement>('main, [data-vt-page], div')].filter((e) => e.scrollHeight > e.clientHeight + 1 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY) || e === document.scrollingElement)
        scrollers.forEach((e) => { e.scrollTop = e.scrollHeight })
        let lowest = 0
        for (const el of document.querySelectorAll('body *')) {
          if (nav.contains(el) || el === nav || el.closest('[aria-hidden="true"], .maplibregl-map, dialog, [role="dialog"]')) continue
          const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
          if (r.width < 1 || r.height < 1 || cs.visibility === 'hidden' || cs.display === 'none' || cs.position === 'fixed' || cs.position === 'sticky') continue
          if (el.children.length) continue // hanya daun: pembungkus membentang di bawah navbar tanpa isi
          if (r.top < navRect.top) lowest = Math.max(lowest, r.bottom)
        }
        return {
          navContentH: navRect.height - parseFloat(ncs.borderTopWidth) - parseFloat(ncs.paddingBottom),
          navBottom: navRect.bottom,
          hasOn: !!on,
          indW: ir?.width, indH: ir?.height, svgW: svg?.width, svgH: svg?.height,
          labelPx: label.map((l) => parseFloat(getComputedStyle(l).fontSize)),
          labelClipped: label.filter((l) => l.scrollWidth > l.clientWidth + 1).length,
          headerH: hdr.getBoundingClientRect().height - parseFloat(hs.paddingTop),
          h1: h1.length,
          lowest, navTop: navRect.top,
        }
      })
      const at = `${route} @${width}`
      expect(m.navContentH, `navbar 64 ${at}`).toBe(64)
      expect(m.navBottom, `navbar menempel dasar ${at}`).toBeLessThanOrEqual(740)
      expect(m.hasOn, `item aktif ${at}`).toBe(!['/alarm', '/akses', '/akun'].includes(route)) // Alarm lewat lonceng; Akses dan Akun lewat avatar
      expect([m.indW, m.indH], `indikator 56x32 ${at}`).toEqual([56, 32])
      expect([m.svgW, m.svgH], `ikon 20 ${at}`).toEqual([20, 20])
      for (const px of m.labelPx) expect(px, `label ${at}`).toBeGreaterThanOrEqual(12)
      expect(m.labelClipped, `label utuh ${at}`).toBe(0)
      expect(m.headerH, `header 52 ${at}`).toBe(52)
      expect(m.h1, `satu H1 ${at}`).toBe(1)
      expect(m.lowest, `isi berakhir di atas navbar ${at}`).toBeLessThanOrEqual(m.navTop + 0.5)
    }
  })
}

// Pemantauan <-> Laporan: judul, SubSwitch dan isi pertama di y yang sama di kedua halaman, tanpa pudar seluruh halaman saat berpindah
for (const width of [320, 375, 414]) {
  test(`sub-menu Pemantauan|Laporan tidak melompat ${width}px`, async ({ page }) => {
    test.skip(test.info().project.name !== 'mobile', 'khusus ponsel')
    await page.setViewportSize({ width, height: 740 })
    const probe = () => page.evaluate(() => {
      const y = (e: Element | null) => Math.round(e?.getBoundingClientRect().top ?? -1)
      const nav = document.querySelector('nav[aria-label="Sub-menu"]')
      return { h1: y(document.querySelector('h1')), nav: y(nav), hdrH: Math.round(document.querySelector('h1')?.closest('header')?.getBoundingClientRect().height ?? -1) }
    })
    await page.goto('/pemantauan')
    await page.waitForLoadState('networkidle')
    const a = await probe()
    await page.locator('nav[aria-label="Sub-menu"] a', { hasText: 'Laporan' }).tap()
    await page.waitForURL('**/laporan')
    await page.waitForLoadState('networkidle')
    // Next meng-commit halaman baru secara asinkron (setelah RSC diambil) dan URL ikut berganti saat commit itu, jadi tunggu dua frame:
    // kill switch reduced-motion (transisi 0,01 ms) baru selesai setelah frame pertama
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const b = await probe()
    expect(b, `Laporan sama dengan Pemantauan @${width}`).toEqual(a)
    await page.evaluate(() => { (window as unknown as { __op: number[] }).__op = []; const el = () => document.querySelector('[data-vt-page]'); const f = () => { (window as unknown as { __op: number[] }).__op.push(+getComputedStyle(el()!).opacity); requestAnimationFrame(f) }; f() })
    await page.locator('nav[aria-label="Sub-menu"] a', { hasText: 'Pemantauan' }).tap()
    await page.waitForURL('**/pemantauan')
    await page.waitForTimeout(400)
    const ops = await page.evaluate(() => (window as unknown as { __op: number[] }).__op)
    expect(Math.min(...ops), 'halaman tidak memudar dari 0').toBe(1)
    expect(await probe()).toEqual(a)
  })
}

// M3 tab-glide: indikator tab meluncur dari tab lama ke tab baru (FLIP, transform saja).
// TabList (src/ui/TabList.tsx) menggambar satu indikator per tab (anak span aria-hidden pertama) dan hanya menukar opacity
// lewat data-selected pada tombol tab; di sini indikator baru diberi animasi WAAPI dari posisi+lebar indikator lama,
// dan indikator lama disembunyikan selama luncuran.
// Satu pengamat untuk seluruh aplikasi (App.tsx), jadi halaman tidak perlu membungkus TabList.
import { useEffect } from 'react'
import { prefersReducedMotion, springDurations, springEasings } from '../formwork/motionTokens'

const TAB = 'tab'
const LIST = '[role="tablist"]'
const indicator = (tab: HTMLElement) => tab.querySelector<HTMLElement>(':scope > span[aria-hidden="true"]')

export function startTabGlide(root: Node): () => void {
  if (typeof MutationObserver !== 'function') return () => {}
  const mo = new MutationObserver((records) => {
    if (prefersReducedMotion()) return
    const gained: HTMLElement[] = []
    const lost: HTMLElement[] = []
    for (const r of records) {
      const el = r.target as HTMLElement
      if (el.getAttribute?.('role') !== TAB) continue
      const on = el.hasAttribute('data-selected')
      if (on && r.oldValue === null) gained.push(el)
      else if (!on && (r.oldValue !== null || el.getAttribute('aria-selected') === 'false')) lost.push(el)
    }
    for (const toTab of gained) {
      const list = toTab.closest<HTMLElement>(LIST)
      const fromTab = lost.find((l) => l.closest(LIST) === list)
      const to = indicator(toTab)
      const from = fromTab && indicator(fromTab)
      if (!list || !to || !from || typeof to.animate !== 'function') continue
      const a = from.getBoundingClientRect()
      if (typeof to.getAnimations === 'function') for (const anim of to.getAnimations()) anim.cancel()
      if (typeof from.getAnimations === 'function') for (const anim of from.getAnimations()) anim.cancel()
      const b = to.getBoundingClientRect()
      if (!a.width || !b.width) continue
      const timing = { duration: springDurations.glide, easing: springEasings.glide }
      const isPill = list.dataset.variant !== 'underline'
      if (isPill) {
        to.animate(
          { transform: [`translateX(${a.left - b.left}px)`, 'translateX(0px)'], width: [`${a.width}px`, `${b.width}px`], right: ['auto', 'auto'], opacity: [1, 1] },
          timing,
        )
      } else {
        to.animate(
          { transform: [`translateX(${a.left - b.left}px) scaleX(${a.width / b.width})`, 'none'], transformOrigin: ['left', 'left'], opacity: [1, 1] },
          timing,
        )
      }
      from.animate({ opacity: [0, 0] }, timing)
    }
  })
  mo.observe(root, { subtree: true, attributes: true, attributeFilter: ['data-selected'], attributeOldValue: true })
  return () => mo.disconnect()
}

export function useTabGlide() {
  useEffect(() => startTabGlide(document.body), [])
}

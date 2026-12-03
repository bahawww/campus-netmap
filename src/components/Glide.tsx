// M3 tab-glide: garis bawah tab Astryx meluncur dari tab lama ke tab baru (FLIP, transform saja).
// Astryx menggambar satu .astryx-tab-indicator per tab dan hanya menukar opacity; di sini indikator baru diberi
// animasi WAAPI dari posisi+lebar indikator lama, dan indikator lama disembunyikan selama luncuran.
// Satu pengamat untuk seluruh aplikasi (App.tsx), jadi halaman tidak perlu membungkus TabList.
import { useEffect } from 'react'
import { durations, easings, prefersReducedMotion } from '../formwork/motionTokens'

const INDICATOR = 'astryx-tab-indicator'
const LIST = '.astryx-tab-list'

export function startTabGlide(root: Node): () => void {
  if (typeof MutationObserver !== 'function') return () => {}
  const mo = new MutationObserver((records) => {
    if (prefersReducedMotion()) return
    const gained: HTMLElement[] = []
    const lost: HTMLElement[] = []
    for (const r of records) {
      const el = r.target as HTMLElement
      if (!el.classList?.contains(INDICATOR)) continue
      const on = el.hasAttribute('data-selected')
      if (on && r.oldValue === null) gained.push(el)
      else if (!on && r.oldValue !== null) lost.push(el)
    }
    for (const to of gained) {
      const list = to.closest(LIST)
      const from = lost.find((l) => l.closest(LIST) === list)
      if (!list || !from || typeof to.animate !== 'function') continue
      const a = from.getBoundingClientRect()
      const b = to.getBoundingClientRect()
      if (!a.width || !b.width) continue
      const timing = { duration: parseInt(durations.glide), easing: easings.out }
      to.animate(
        { transform: [`translateX(${a.left - b.left}px) scaleX(${a.width / b.width})`, 'none'], transformOrigin: ['left', 'left'], opacity: [1, 1] },
        timing,
      )
      from.animate({ opacity: [0, 0] }, timing)
    }
  })
  mo.observe(root, { subtree: true, attributes: true, attributeFilter: ['data-selected'], attributeOldValue: true })
  return () => mo.disconnect()
}

export function useTabGlide() {
  useEffect(() => startTabGlide(document.body), [])
}

// Gulir hanya panel terdekat yang memang menggulir. scrollIntoView ikut menggulir bingkai Shell (overflow hidden),
// sehingga judul halaman tergeser ke bawah bilah atas dan tersisa pita abu-abu di bawah.
export function scrollInPane(el: HTMLElement | null, block: 'start' | 'center') {
  if (!el) return
  let pane = el.parentElement
  while (pane && !(/(auto|scroll)/.test(getComputedStyle(pane).overflowY) && pane.scrollHeight > pane.clientHeight)) pane = pane.parentElement
  const target = pane ?? document.scrollingElement
  if (!target) return
  const top = el.getBoundingClientRect().top - (pane ? pane.getBoundingClientRect().top : 0) + target.scrollTop
  target.scrollTo({ top: block === 'center' ? top - (target.clientHeight - el.offsetHeight) / 2 : top, behavior: 'smooth' })
}

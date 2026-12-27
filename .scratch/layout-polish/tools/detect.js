// Layout defect detector, runs in page. Returns array of strings. Ignores sr-only/visually-hidden and chart internals.
// Allowlist (PLAN T1): TRUNC/CLAMP on an element with a title attribute or inside [data-trunc-ok] are emitted as OK-TRUNC/OK-CLAMP.
// Every other category is never allowlisted. TABFIT: a tab ([role=tab], .astryx-tab, [data-tab-value]) past the viewport edge, scroll ancestors included.
() => {
  const out = []
  const vw = innerWidth
  const hidden = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return true; if (s.display === 'contents') continue; const r = e.getBoundingClientRect(); if (r.width <= 2 || r.height <= 2) return true; if (s.clip !== 'auto' && s.clip !== '' ) return true; if (s.clipPath && s.clipPath !== 'none' && s.position === 'absolute') return true } return false }
  const scrollAnc = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (/(auto|scroll)/.test(s.overflowX + s.overflowY)) return e } return null }
  const inChart = (el) => !!el.closest('.recharts-wrapper, .maplibregl-map, canvas, [data-chart]')
  const desc = (el) => { const t = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 45); return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} "${t}"` }
  const okTrunc = (el) => el.hasAttribute('title') || !!el.closest('[data-trunc-ok]')
  const leaves = []
  for (const el of document.querySelectorAll('body *')) {
    if (['SCRIPT', 'STYLE', 'PATH', 'G', 'LINE', 'CIRCLE', 'RECT', 'TSPAN', 'TEXT', 'DEFS', 'CLIPPATH', 'STOP', 'LINEARGRADIENT', 'POLYLINE', 'POLYGON', 'USE'].includes(el.tagName.toUpperCase())) continue
    if (inChart(el) || hidden(el)) continue
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect()
    const textLeaf = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
    if (textLeaf) leaves.push([el, r])
    // horizontal text clip (with or without ellipsis)
    if (textLeaf && el.scrollWidth > el.clientWidth + 1 && !/(auto|scroll)/.test(cs.overflowX)) { const ell = cs.textOverflow === 'ellipsis'; out.push(`${ell ? (okTrunc(el) ? 'OK-TRUNC' : 'TRUNC') : 'CLIPX'} ${desc(el)} ${el.scrollWidth}>${el.clientWidth}`) }
    if (textLeaf && cs.webkitLineClamp !== 'none' && el.scrollHeight > el.clientHeight + 2) out.push(`${okTrunc(el) ? 'OK-CLAMP' : 'CLAMP'} ${desc(el)}`)
    // icon / text cut by a clipping ancestor
    if (el.tagName === 'svg' || el.tagName === 'IMG' || textLeaf) {
      for (let p = el.parentElement, d = 0; p && p !== document.body && d < 6; p = p.parentElement, d++) {
        const ps = getComputedStyle(p); if (!/(hidden|clip)/.test(ps.overflowX + ps.overflowY)) continue
        if (/(auto|scroll)/.test(ps.overflowX + ps.overflowY)) break
        const pr = p.getBoundingClientRect()
        if (r.right > pr.right + 1.5 || r.left < pr.left - 1.5 || r.bottom > pr.bottom + 1.5 || r.top < pr.top - 1.5) { out.push(`CUT ${desc(el)} by ${p.tagName.toLowerCase()}`); }
        break
      }
    }
    const cell = el.parentElement && el.closest('td,th'); if (cell && cell !== el && (el.tagName === 'svg' || textLeaf)) { const cr = cell.getBoundingClientRect(); if (r.right > cr.right + 1 || r.left < cr.left - 1) out.push(`SPILL ${desc(el)} out of cell`) }
    if (r.right > vw + 1 && cs.position !== 'fixed' && !scrollAnc(el)) out.push(`OFFSCREEN ${desc(el)} right=${Math.round(r.right)}`)
  }
  // overlapping text leaves (neither contains the other)
  for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
    const [a, ra] = leaves[i], [b, rb] = leaves[j]
    if (a.contains(b) || b.contains(a)) continue
    const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
    if (w > 3 && h > 3) { const sa = scrollAnc(a), sb = scrollAnc(b); if (sa !== sb) continue; out.push(`OVERLAP ${desc(a)} x ${desc(b)}`) }
  }
  for (const t of document.querySelectorAll('[role=tab], .astryx-tab, [data-tab-value]')) { // Astryx TabList tanpa role=tablist merender <button data-tab-value>
    if (hidden(t)) continue
    const r = t.getBoundingClientRect()
    if (r.right > vw + 1 || r.left < -1) out.push(`TABFIT ${desc(t)} left=${Math.round(r.left)} right=${Math.round(r.right)}`)
  }
  if (document.documentElement.scrollWidth > vw + 1) out.unshift('HSCROLL page')
  return [...new Set(out)].slice(0, 400)
}

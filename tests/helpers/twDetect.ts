// Pendeteksi kelas utilitas gaya Tailwind di sumber. Dipakai tests/noTailwind.test.ts supaya swarm berikutnya tidak
// memasukkan lagi string kelas utilitas: semua gaya lewat StyleX (stylex.create) atau kelas global nm-* di tokens.css.
// Heuristik sengaja ketat pada konteks kelas (className, cx(), .className =, classList) dan longgar di tempat lain
// (string dua token atau lebih yang semuanya mirip utilitas).

// Token yang hanya masuk akal sebagai kelas utilitas: varian (sm:, hover:, [&>x]:), nilai arbitrer (-[..], -(--x)), atau pola skala.
const VARIANT = /^(?:[a-z0-9@-]+|\[[^\]]+\]):/
const ARBITRARY = /-(?:\[[^\]]+\]|\(--[^)]+\))(?:\/\d+)?$/
const UTIL = new RegExp(
  '^-?(?:' +
    [
      '(?:m|p)[trblxyse]?-[0-9.]+|(?:m|p)[trblxyse]?-px|(?:m|p)[trblxyse]?-auto',
      '(?:w|h|size|min-w|min-h|max-w|max-h)-(?:[0-9./]+|full|screen|auto|min|max|fit|px|dvh|svh|lh|ctl|ctl-sm|xs|sm|md|lg|xl|[2-7]xl|prose)',
      'gap(?:-[xy])?-[0-9.]+|space-[xy]-[0-9.]+|inset(?:-[xy])?-[0-9./]+|(?:top|left|right|bottom|start|end)-[0-9./]+|z-[0-9]+',
      'text-(?:xs|sm|base|lg|xl|[2-9]xl|micro|caption|body|body-lg|title|page|value|wall|left|right|center|balance|pretty|nowrap|wrap|ellipsis)',
      'font-(?:sans|mono|body|title|figure|medium|semibold|bold|normal|light)',
      'leading-[a-z0-9.]+|tracking-[a-z]+|rounded(?:-[a-z0-9]+)*|shadow(?:-[a-z]+)?|ring(?:-[0-9a-z]+)?|outline(?:-[0-9a-z]+)?',
      'border(?:-[trblxyse])?(?:-[0-9]+)?|border-(?:solid|dashed|dotted|none)|divide-[a-z-]+',
      'flex(?:-[a-z0-9]+)?|grid(?:-[a-z]+-[0-9a-z]+)?|inline-(?:flex|block|grid)|items-[a-z]+|justify-[a-z]+|self-[a-z]+|content-[a-z]+|place-[a-z]+-[a-z]+',
      'shrink-0|grow|grow-0|basis-[a-z0-9/]+|order-[a-z0-9]+|col-(?:span|start|end)-[a-z0-9]+|row-(?:span|start|end)-[a-z0-9]+|grid-cols-[0-9]+|grid-rows-[0-9]+',
      'overflow(?:-[xy])?-(?:auto|hidden|clip|visible|scroll)|truncate|sr-only|not-sr-only|line-clamp-[0-9]+|whitespace-[a-z-]+|break-[a-z]+',
      'absolute|relative|fixed|sticky|hidden|block|contents|isolate|invisible|visible|uppercase|lowercase|capitalize|italic|underline|antialiased|tabular-nums',
      'cursor-[a-z-]+|pointer-events-[a-z]+|select-[a-z]+|touch-[a-z-]+|resize(?:-[a-z]+)?',
      'opacity-[0-9]+|transition(?:-[a-z]+)?|duration-[0-9]+|ease-[a-z-]+|delay-[0-9]+|animate-[a-z-]+',
      '(?:-)?translate-[xy]-[0-9./a-z]+|rotate-[0-9]+|scale-[0-9]+|origin-[a-z-]+',
      'aspect-[a-z0-9/]+|object-[a-z]+|fill-[a-z-]+|stroke-[0-9a-z-]+|list-[a-z]+|align-[a-z-]+|decoration-[a-z0-9-]+|accent-[a-z-]+|caret-[a-z-]+',
      'glass|map-float|enter|pop|fade-in|tick|rule-[tblr]|divide-rule|tree-(?:mid|last)|meta-sep|scroll-fade-[xy]|cta-solid|on-ink',
    ].join('|') +
    ')$',
)

/** Token terlihat seperti kelas utilitas Tailwind (termasuk utilitas app lama di tokens.css). */
export function isUtility(tok: string): boolean {
  if (/^(?:nm-|maplibregl-|lucide|astryx-|react-flow)/.test(tok)) return false
  if (VARIANT.test(tok) && !/^https?:/.test(tok)) return true
  if (ARBITRARY.test(tok)) return true
  return UTIL.test(tok.replace(/\/\d+$/, '').replace(/^!/, ''))
}

export interface Hit { line: number; text: string }

const STRING = /'([^'\\\n]*(?:\\.[^'\\\n]*)*)'|"([^"\\\n]*(?:\\.[^"\\\n]*)*)"|`([^`\\]*(?:\\.[^`\\]*)*)`/g

/** Literal string yang berisi kelas utilitas. Dalam konteks kelas cukup satu token; di luar itu semua token (>= 2) harus utilitas. */
export function findUtilityStrings(src: string): Hit[] {
  const hits: Hit[] = []
  const code = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, p: string) => p + ' '.repeat(m.length - p.length))
  for (const m of code.matchAll(STRING)) {
    const raw = (m[1] ?? m[2] ?? m[3] ?? '').replace(/\$\{[^}]*\}/g, ' ')
    const toks = raw.split(/\s+/).filter(Boolean)
    if (!toks.length) continue
    const before = code.slice(Math.max(0, m.index! - 60), m.index!)
    const classCtx = /(?:className\s*[=:]\s*\{?\s*(?:[^{}]*[?:(,]\s*)?|cx\(\s*(?:[^()]*,\s*)?|\.className\s*=\s*|classList\.(?:add|toggle|remove)\(\s*)$/.test(before)
    const utils = toks.filter(isUtility)
    if (classCtx ? utils.length > 0 : toks.length >= 2 && utils.length === toks.length) {
      hits.push({ line: code.slice(0, m.index!).split('\n').length, text: raw.trim().slice(0, 80) })
    }
  }
  return hits
}

/** Sintaks khusus Tailwind di CSS. */
export function findTailwindCss(css: string): Hit[] {
  const hits: Hit[] = []
  css.split('\n').forEach((l, i) => {
    if (/@(?:apply|theme|utility|custom-variant|variant|tailwind|config|plugin|source|reference)\b|@import\s+["']tailwindcss/.test(l)) hits.push({ line: i + 1, text: l.trim().slice(0, 80) })
  })
  return hits
}

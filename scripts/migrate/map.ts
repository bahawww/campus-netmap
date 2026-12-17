// Tabel pemetaan StyleX -> Tailwind untuk codemod (scripts/migrate/stylex-to-tw.ts) dan docs/migration/PORTING.md.
// Satu sumber kebenaran: tabel di dokumen harus sama dengan berkas ini (tests/migrate/porting.test.ts menjaganya).
// Prinsip: hanya memetakan yang SAMA PERSIS. Selain itu `{ left: alasan }`, dan StyleX dibiarkan.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export type Scalar = string | number
export interface Item { cls: string; props: string[]; chain: string[] }
export type Left = { left: string }

// ---------- Warna ----------

/** Nama warna tema dari `@theme static` di app/globals.css (tanpa `--color-`). */
export function themeColors(root: string): Set<string> {
  const p = join(root, 'app/globals.css')
  const css = existsSync(p) ? readFileSync(p, 'utf8') : ''
  const start = css.indexOf('@theme static {')
  const block = start < 0 ? '' : css.slice(start, css.indexOf('\n}', start))
  const set = new Set<string>()
  for (const m of block.matchAll(/^\s*--color-([a-z0-9-]+)\s*:/gm)) if (m[1] !== '*') set.add(m[1])
  return set
}

/** Variabel Astryx/lama yang tidak punya nama tema yang sama: nama variabel -> akhiran kelas warna. */
export const COLOR_ALIAS: Record<string, string> = {
  'color-text-primary': 'fg',
  'color-text-secondary': 'muted',
  'color-text-disabled': 'disabled',
  'color-background-surface': 'surface',
  'color-background-body': 'bg',
  'color-icon-secondary': 'border-strong',
  'bar-bg': 'bar',
  'split-bg': 'split',
}
/** Variabel Astryx yang BELUM ada di tema: tidak dipetakan, dilaporkan sebagai tambahan tema. */
export const COLOR_MISSING = ['color-background-muted', 'color-border-emphasized']

/** `var(--x)` / `color-mix(in oklab, var(--x) N%, transparent)` / kata kunci -> akhiran kelas warna (`accent`, `fg/70`), atau null. */
export function colorSuffix(v: Scalar, theme: Set<string>): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  if (s === 'transparent') return 'transparent'
  if (s === 'currentColor' || s === 'currentcolor') return 'current'
  if (s === 'inherit') return 'inherit'
  const direct = /^var\(--([a-z0-9-]+)\)$/.exec(s)
  if (direct) return nameOf(direct[1], theme)
  const mix = /^color-mix\(in oklab, var\(--([a-z0-9-]+)\) (\d+)%, transparent\)$/.exec(s)
  if (mix) {
    const n = nameOf(mix[1], theme)
    return n ? `${n}/${mix[2]}` : null
  }
  return null
}
function nameOf(varName: string, theme: Set<string>): string | null {
  if (COLOR_ALIAS[varName]) return COLOR_ALIAS[varName]
  if (varName.startsWith('color-') && theme.has(varName.slice(6))) return varName.slice(6)
  if (theme.has(varName)) return varName // --sig-*, --sev-*, --hairline, --fill-tertiary: nama sama dengan --color-<nama> di tema
  return null
}

// ---------- Jarak dan ukuran ----------

/** Lebar piksel dari angka StyleX atau string `Nrem`/`Npx`; null bila bukan panjang. */
export function px(v: Scalar): number | null {
  if (typeof v === 'number') return v
  const m = /^(-?\d*\.?\d+)(rem|px)?$/.exec(v.trim())
  if (!m) return null
  const n = Number(m[1])
  return m[2] === 'rem' ? n * 16 : n
}

/** Langkah jarak Tailwind (`3`, `px`, `0.5`) untuk piksel `n` (>= 0); null bila di luar kisi 4 px. `optical`: 2 px -> 0.5 (hanya p- dan gap-). */
export function step(n: number, optical = false): string | null {
  if (n === 0) return '0'
  if (n === 1) return 'px'
  if (optical && n === 2) return '0.5'
  return n > 0 && n % 4 === 0 ? String(n / 4) : null
}

const SPACING: Record<string, { prefix: string; optical?: boolean; negative?: boolean; auto?: boolean; atoms: string[] }> = {
  padding: { prefix: 'p', optical: true, atoms: ['pt', 'pr', 'pb', 'pl'] },
  paddingInline: { prefix: 'px', atoms: ['pr', 'pl'] },
  paddingBlock: { prefix: 'py', atoms: ['pt', 'pb'] },
  paddingTop: { prefix: 'pt', atoms: ['pt'] },
  paddingBottom: { prefix: 'pb', atoms: ['pb'] },
  paddingLeft: { prefix: 'pl', atoms: ['pl'] },
  paddingRight: { prefix: 'pr', atoms: ['pr'] },
  paddingInlineStart: { prefix: 'ps', atoms: ['pl'] },
  paddingInlineEnd: { prefix: 'pe', atoms: ['pr'] },
  paddingBlockStart: { prefix: 'pt', atoms: ['pt'] },
  paddingBlockEnd: { prefix: 'pb', atoms: ['pb'] },
  margin: { prefix: 'm', negative: true, auto: true, atoms: ['mt', 'mr', 'mb', 'ml'] },
  marginInline: { prefix: 'mx', negative: true, auto: true, atoms: ['mr', 'ml'] },
  marginBlock: { prefix: 'my', negative: true, auto: true, atoms: ['mt', 'mb'] },
  marginTop: { prefix: 'mt', negative: true, auto: true, atoms: ['mt'] },
  marginBottom: { prefix: 'mb', negative: true, auto: true, atoms: ['mb'] },
  marginLeft: { prefix: 'ml', negative: true, auto: true, atoms: ['ml'] },
  marginRight: { prefix: 'mr', negative: true, auto: true, atoms: ['mr'] },
  marginInlineStart: { prefix: 'ms', negative: true, auto: true, atoms: ['ml'] },
  marginInlineEnd: { prefix: 'me', negative: true, auto: true, atoms: ['mr'] },
  marginBlockStart: { prefix: 'mt', negative: true, auto: true, atoms: ['mt'] },
  marginBlockEnd: { prefix: 'mb', negative: true, auto: true, atoms: ['mb'] },
  gap: { prefix: 'gap', optical: true, atoms: ['gx', 'gy'] },
  rowGap: { prefix: 'gap-y', atoms: ['gy'] },
  columnGap: { prefix: 'gap-x', atoms: ['gx'] },
  inset: { prefix: 'inset', negative: true, auto: true, atoms: ['it', 'ir', 'ib', 'il'] },
  insetInline: { prefix: 'inset-x', negative: true, auto: true, atoms: ['ir', 'il'] },
  insetBlock: { prefix: 'inset-y', negative: true, auto: true, atoms: ['it', 'ib'] },
  top: { prefix: 'top', negative: true, auto: true, atoms: ['it'] },
  right: { prefix: 'right', negative: true, auto: true, atoms: ['ir'] },
  bottom: { prefix: 'bottom', negative: true, auto: true, atoms: ['ib'] },
  left: { prefix: 'left', negative: true, auto: true, atoms: ['il'] },
  insetInlineStart: { prefix: 'start', negative: true, auto: true, atoms: ['il'] },
  insetInlineEnd: { prefix: 'end', negative: true, auto: true, atoms: ['ir'] },
  insetBlockStart: { prefix: 'top', negative: true, auto: true, atoms: ['it'] },
  insetBlockEnd: { prefix: 'bottom', negative: true, auto: true, atoms: ['ib'] },
}
const FRACTION: Record<string, string> = { '50%': '1/2', '100%': 'full', '25%': '1/4', '75%': '3/4', '33.333333%': '1/3', '66.666667%': '2/3' }

/** Sisi fisik yang disentuh sebuah properti, untuk deteksi tabrakan antar argumen. */
export function atomsOf(prop: string): string[] {
  return SPACING[prop]?.atoms ?? EXPAND[prop] ?? [prop]
}
const EXPAND: Record<string, string[]> = {
  borderWidth: ['bwt', 'bwr', 'bwb', 'bwl'], borderTopWidth: ['bwt'], borderRightWidth: ['bwr'], borderBottomWidth: ['bwb'], borderLeftWidth: ['bwl'],
  borderInlineStartWidth: ['bwl'], borderInlineEndWidth: ['bwr'], borderBlockStartWidth: ['bwt'], borderBlockEndWidth: ['bwb'],
  borderColor: ['bct', 'bcr', 'bcb', 'bcl'], borderTopColor: ['bct'], borderRightColor: ['bcr'], borderBottomColor: ['bcb'], borderLeftColor: ['bcl'],
  borderInlineStartColor: ['bcl'], borderInlineEndColor: ['bcr'],
  overflow: ['overflowX', 'overflowY'], borderRadius: ['rtl', 'rtr', 'rbr', 'rbl'],
  borderTopLeftRadius: ['rtl'], borderTopRightRadius: ['rtr'], borderBottomRightRadius: ['rbr'], borderBottomLeftRadius: ['rbl'],
  flex: ['flexGrow', 'flexShrink', 'flexBasis'], placeItems: ['alignItems', 'justifyItems'], placeContent: ['alignContent', 'justifyContent'],
  width: ['width'], textDecoration: ['textDecorationLine'],
}

function spaceClass(prop: string, v: Scalar): string | Left {
  const d = SPACING[prop]
  if (v === 'var(--split-x)' && (prop.startsWith('padding') || prop.startsWith('margin'))) return `${d.prefix}-split`
  if (v === 'auto') return d.auto ? `${d.prefix}-auto` : { left: `value:${prop}:auto` }
  if (typeof v === 'string' && FRACTION[v] && prop !== 'gap' && !prop.startsWith('padding') && !prop.startsWith('margin')) return `${d.prefix}-${FRACTION[v]}`
  if (typeof v === 'string' && FRACTION[v] && d.negative && !prop.startsWith('margin')) return `${d.prefix}-${FRACTION[v]}`
  const n = px(v)
  if (n === null) return { left: `value:${prop}:${v}` }
  const neg = n < 0
  if (neg && !d.negative) return { left: `value:${prop}:${v}` }
  const s = step(Math.abs(n), d.optical)
  if (s === null) return { left: `off-grid:${prop}:${v}` }
  return `${neg && s !== '0' ? '-' : ''}${d.prefix}-${s}`
}

const SIZE: Record<string, { prefix: string; axis: 'w' | 'h' }> = {
  width: { prefix: 'w', axis: 'w' }, minWidth: { prefix: 'min-w', axis: 'w' }, maxWidth: { prefix: 'max-w', axis: 'w' },
  height: { prefix: 'h', axis: 'h' }, minHeight: { prefix: 'min-h', axis: 'h' }, maxHeight: { prefix: 'max-h', axis: 'h' },
}
const SIZE_KEYWORD: Record<string, string> = {
  auto: 'auto', '100%': 'full', '50%': '1/2', 'fit-content': 'fit', 'min-content': 'min', 'max-content': 'max', none: 'none',
}
function sizeClass(prop: string, v: Scalar): string | Left {
  const d = SIZE[prop]
  if (typeof v === 'string') {
    const t = v.trim()
    if (t === '100vw' && d.axis === 'w') return `${d.prefix}-screen`
    if (t === '100vh' && d.axis === 'h') return `${d.prefix}-screen`
    if (t === '100dvh' && d.axis === 'h') return `${d.prefix}-dvh`
    if (t === 'var(--size-element-md)' && d.axis === 'h') return `${d.prefix}-ctl`
    if (t === 'var(--size-element-sm)' && d.axis === 'h') return `${d.prefix}-ctl-sm`
    if (SIZE_KEYWORD[t] !== undefined) return `${d.prefix}-${SIZE_KEYWORD[t]}`
  }
  const n = px(v)
  if (n === null) return { left: `value:${prop}:${v}` }
  const s = step(n)
  return s === null ? { left: `off-grid:${prop}:${v}` } : `${d.prefix}-${s}`
}

// ---------- Tabel kata kunci sederhana: properti -> (nilai -> kelas) ----------

const KEYWORD: Record<string, Record<string, string>> = {
  display: { block: 'block', flex: 'flex', grid: 'grid', 'inline-flex': 'inline-flex', 'inline-block': 'inline-block', inline: 'inline', 'inline-grid': 'inline-grid', none: 'hidden', contents: 'contents', table: 'table' },
  position: { relative: 'relative', absolute: 'absolute', fixed: 'fixed', sticky: 'sticky', static: 'static' },
  flexDirection: { row: 'flex-row', column: 'flex-col', 'row-reverse': 'flex-row-reverse', 'column-reverse': 'flex-col-reverse' },
  flexWrap: { wrap: 'flex-wrap', nowrap: 'flex-nowrap', 'wrap-reverse': 'flex-wrap-reverse' },
  alignItems: { center: 'items-center', 'flex-start': 'items-start', start: 'items-start', 'flex-end': 'items-end', end: 'items-end', baseline: 'items-baseline', stretch: 'items-stretch' },
  alignSelf: { center: 'self-center', 'flex-start': 'self-start', start: 'self-start', 'flex-end': 'self-end', end: 'self-end', stretch: 'self-stretch', auto: 'self-auto', baseline: 'self-baseline' },
  alignContent: { center: 'content-center', 'flex-start': 'content-start', start: 'content-start', 'flex-end': 'content-end', end: 'content-end', 'space-between': 'content-between', stretch: 'content-stretch' },
  justifyContent: { center: 'justify-center', 'flex-start': 'justify-start', start: 'justify-start', 'flex-end': 'justify-end', end: 'justify-end', 'space-between': 'justify-between', 'space-around': 'justify-around', 'space-evenly': 'justify-evenly', stretch: 'justify-stretch' },
  justifyItems: { center: 'justify-items-center', start: 'justify-items-start', end: 'justify-items-end', stretch: 'justify-items-stretch' },
  justifySelf: { center: 'justify-self-center', start: 'justify-self-start', end: 'justify-self-end', stretch: 'justify-self-stretch', auto: 'justify-self-auto' },
  placeItems: { center: 'place-items-center', start: 'place-items-start', end: 'place-items-end', stretch: 'place-items-stretch' },
  placeContent: { center: 'place-content-center', start: 'place-content-start', end: 'place-content-end' },
  placeSelf: { center: 'place-self-center', start: 'place-self-start', end: 'place-self-end', auto: 'place-self-auto' },
  overflow: { hidden: 'overflow-hidden', auto: 'overflow-auto', visible: 'overflow-visible', scroll: 'overflow-scroll', clip: 'overflow-clip' },
  overflowX: { hidden: 'overflow-x-hidden', auto: 'overflow-x-auto', visible: 'overflow-x-visible', scroll: 'overflow-x-scroll', clip: 'overflow-x-clip' },
  overflowY: { hidden: 'overflow-y-hidden', auto: 'overflow-y-auto', visible: 'overflow-y-visible', scroll: 'overflow-y-scroll', clip: 'overflow-y-clip' },
  overscrollBehavior: { contain: 'overscroll-contain', none: 'overscroll-none', auto: 'overscroll-auto' },
  overscrollBehaviorX: { contain: 'overscroll-x-contain', none: 'overscroll-x-none', auto: 'overscroll-x-auto' },
  overscrollBehaviorY: { contain: 'overscroll-y-contain', none: 'overscroll-y-none', auto: 'overscroll-y-auto' },
  visibility: { hidden: 'invisible', visible: 'visible', collapse: 'collapse' },
  isolation: { isolate: 'isolate', auto: 'isolation-auto' },
  boxSizing: { 'border-box': 'box-border', 'content-box': 'box-content' },
  textAlign: { left: 'text-left', center: 'text-center', right: 'text-right', start: 'text-start', end: 'text-end', justify: 'text-justify' },
  textTransform: { uppercase: 'uppercase', lowercase: 'lowercase', capitalize: 'capitalize', none: 'normal-case' },
  fontStyle: { italic: 'italic', normal: 'not-italic' },
  textDecorationLine: { underline: 'underline', 'line-through': 'line-through', none: 'no-underline' },
  textDecoration: { underline: 'underline', 'line-through': 'line-through', none: 'no-underline' },
  whiteSpace: { nowrap: 'whitespace-nowrap', normal: 'whitespace-normal', pre: 'whitespace-pre', 'pre-wrap': 'whitespace-pre-wrap', 'pre-line': 'whitespace-pre-line', 'break-spaces': 'whitespace-break-spaces' },
  textOverflow: { ellipsis: 'text-ellipsis', clip: 'text-clip' },
  textWrap: { balance: 'text-balance', pretty: 'text-pretty', nowrap: 'text-nowrap', wrap: 'text-wrap' },
  wordBreak: { 'break-all': 'break-all', 'keep-all': 'break-keep', normal: 'break-normal' },
  overflowWrap: { anywhere: 'wrap-anywhere', 'break-word': 'wrap-break-word', normal: 'wrap-normal' },
  verticalAlign: { middle: 'align-middle', top: 'align-top', bottom: 'align-bottom', baseline: 'align-baseline', 'text-top': 'align-text-top', 'text-bottom': 'align-text-bottom' },
  fontVariantNumeric: { 'tabular-nums': 'tabular-nums', normal: 'normal-nums', 'slashed-zero': 'slashed-zero' },
  pointerEvents: { none: 'pointer-events-none', auto: 'pointer-events-auto' },
  userSelect: { none: 'select-none', text: 'select-text', all: 'select-all', auto: 'select-auto' },
  touchAction: { none: 'touch-none', manipulation: 'touch-manipulation', 'pan-x': 'touch-pan-x', 'pan-y': 'touch-pan-y', auto: 'touch-auto', 'pinch-zoom': 'touch-pinch-zoom' },
  resize: { none: 'resize-none', vertical: 'resize-y', horizontal: 'resize-x', both: 'resize' },
  appearance: { none: 'appearance-none', auto: 'appearance-auto' },
  objectFit: { cover: 'object-cover', contain: 'object-contain', fill: 'object-fill', none: 'object-none', 'scale-down': 'object-scale-down' },
  listStyleType: { none: 'list-none', disc: 'list-disc', decimal: 'list-decimal' },
  listStyle: { none: 'list-none' },
  scrollbarWidth: { none: 'scrollbar-none', thin: 'scrollbar-thin', auto: 'scrollbar-auto' },
  gridAutoFlow: { row: 'grid-flow-row', column: 'grid-flow-col', dense: 'grid-flow-dense', 'row dense': 'grid-flow-row-dense', 'column dense': 'grid-flow-col-dense' },
  transform: { none: 'transform-none' },
  transformOrigin: { center: 'origin-center', top: 'origin-top', 'top right': 'origin-top-right', 'top left': 'origin-top-left', bottom: 'origin-bottom', 'bottom right': 'origin-bottom-right', 'bottom left': 'origin-bottom-left', left: 'origin-left', right: 'origin-right' },
  cursor: Object.fromEntries(['pointer', 'default', 'not-allowed', 'grab', 'grabbing', 'move', 'copy', 'text', 'wait', 'crosshair', 'help', 'progress', 'none', 'auto', 'all-scroll', 'zoom-in', 'zoom-out', 'nwse-resize', 'nesw-resize', 'ew-resize', 'ns-resize', 'col-resize', 'row-resize'].map((c) => [c, `cursor-${c}`])),
}

/** Properti StyleX yang harus punya hasil ekuivalen persis; sisanya dipetakan oleh fungsi di bawah. */
const COLOR_PROP: Record<string, string> = {
  color: 'text', backgroundColor: 'bg', borderColor: 'border', borderTopColor: 'border-t', borderRightColor: 'border-r', borderBottomColor: 'border-b',
  borderLeftColor: 'border-l', borderInlineStartColor: 'border-s', borderInlineEndColor: 'border-e', outlineColor: 'outline', fill: 'fill', stroke: 'stroke',
  accentColor: 'accent', caretColor: 'caret', textDecorationColor: 'decoration',
}
const BORDER_W: Record<string, string> = {
  borderWidth: 'border', borderTopWidth: 'border-t', borderRightWidth: 'border-r', borderBottomWidth: 'border-b', borderLeftWidth: 'border-l',
  borderInlineStartWidth: 'border-s', borderInlineEndWidth: 'border-e',
}
const RADIUS_PROP: Record<string, string> = {
  borderRadius: 'rounded', borderTopLeftRadius: 'rounded-tl', borderTopRightRadius: 'rounded-tr', borderBottomRightRadius: 'rounded-br', borderBottomLeftRadius: 'rounded-bl',
}
const RADIUS_VAR: Record<string, string> = { chip: 'chip', inner: 'inset', inset: 'inset', ctl: 'ctl', tile: 'tile', card: 'card', frame: 'frame', pill: 'pill' }
const TEXT_SCALE = new Set(['micro', 'caption', 'body', 'secondary', 'body-lg', 'title', 'detail', 'page', 'value', 'wall'])
const COLOR_TRANSITION = ['color', 'background-color', 'border-color', 'outline-color', 'text-decoration-color', 'fill', 'stroke']
const SHADOW: Record<string, string> = {
  'var(--shadow-1)': 'shadow-1', 'var(--shadow-sm)': 'shadow-1', 'var(--shadow-2)': 'shadow-2', 'var(--shadow-3)': 'shadow-3',
  'var(--elev-float)': 'shadow-float', 'var(--elev-modal)': 'shadow-modal', none: 'shadow-none',
}

export interface Ctx { theme: Set<string> }
type Mapped = { cls: string; props: string[] }[] | Left

/**
 * Peta satu grup deklarasi (properti -> nilai) pada kondisi yang sama ke kelas.
 * Properti yang digabung (fontSize+lineHeight+letterSpacing -> text-*) ditangani di sini, sisanya satu per satu.
 */
export function mapGroup(decls: Map<string, Scalar>, ctx: Ctx): Mapped {
  const out: { cls: string; props: string[] }[] = []
  const done = new Set<string>()
  const left = (r: string): Left => ({ left: r })

  // text-X membawa ukuran + tinggi baris + tracking: hanya sebagai pasangan yang cocok
  const fs = decls.get('fontSize')
  if (fs !== undefined) {
    const m = typeof fs === 'string' ? /^var\(--text-([a-z-]+)\)$/.exec(fs) : null
    if (!m || !TEXT_SCALE.has(m[1])) return left(`value:fontSize:${fs}`)
    const props = ['fontSize']
    const lh = decls.get('lineHeight')
    if (lh !== undefined) {
      if (lh !== `var(--text-${m[1]}--line-height)`) return left(`value:lineHeight:${lh}`)
      props.push('lineHeight'); done.add('lineHeight')
    }
    const ls = decls.get('letterSpacing')
    if (ls !== undefined) {
      if (ls !== `var(--text-${m[1]}--letter-spacing)`) return left(`value:letterSpacing:${ls}`)
      props.push('letterSpacing'); done.add('letterSpacing')
    }
    out.push({ cls: `text-${m[1]}`, props }); done.add('fontSize')
  }

  const hasWidth = [...decls.keys()].some((k) => BORDER_W[k] && decls.get(k) !== 0)
  const hasOutlineW = decls.has('outlineWidth')
  for (const [prop, v] of decls) {
    if (done.has(prop)) continue
    const r = mapOne(prop, v, ctx, { hasWidth, hasOutlineW })
    if ('left' in r) return r
    out.push(...r)
  }
  return out
}

function mapOne(prop: string, v: Scalar, ctx: Ctx, g: { hasWidth: boolean; hasOutlineW: boolean }): Mapped {
  const one = (cls: string): Mapped => [{ cls, props: [prop] }]
  const left = (r: string): Left => ({ left: r })
  const bad = () => left(`value:${prop}:${v}`)
  const isStr = typeof v === 'string'

  if (SPACING[prop]) { const c = spaceClass(prop, v); return typeof c === 'string' ? one(c) : c }
  if (SIZE[prop]) { const c = sizeClass(prop, v); return typeof c === 'string' ? one(c) : c }
  if (KEYWORD[prop]) { const c = isStr ? KEYWORD[prop][v] : undefined; return c ? one(c) : bad() }
  if (COLOR_PROP[prop]) {
    const s = colorSuffix(v, ctx.theme)
    if (!s) {
      const named = isStr ? /^var\(--(color-background-muted|color-border-emphasized)\)$/.exec(v) : null
      return left(named ? `token-missing:--${named[1]}` : `value:${prop}:${v}`)
    }
    return one(`${COLOR_PROP[prop]}-${s}`)
  }
  if (BORDER_W[prop]) {
    const n = px(v)
    if (n === null || n < 0) return bad()
    return one(n === 1 ? BORDER_W[prop] : `${BORDER_W[prop]}-${n}`)
  }
  if (prop === 'borderStyle' || prop === 'outlineStyle') {
    const base = prop === 'borderStyle' ? 'border' : 'outline'
    if (v === 'solid' && (prop === 'borderStyle' ? g.hasWidth : g.hasOutlineW)) return [{ cls: '', props: [prop] }] // lebar > 0 sudah bergaris solid
    if (v === 'solid' || v === 'dashed' || v === 'dotted' || v === 'double') return one(`${base}-${v}`)
    if (v === 'none') return one(prop === 'borderStyle' ? 'border-none' : 'outline-none')
    return bad()
  }
  if (prop === 'outlineWidth') { const n = px(v); return n === null || n < 0 ? bad() : one(n === 1 ? 'outline' : `outline-${n}`) }
  if (prop === 'outlineOffset') { const n = px(v); return n === null ? bad() : one(`${n < 0 ? '-' : ''}outline-offset-${Math.abs(n)}`) }
  if (RADIUS_PROP[prop]) {
    if (v === 0 || v === '0') return one(`${RADIUS_PROP[prop]}-none`)
    const m = isStr ? /^var\(--radius-([a-z]+)\)$/.exec(v) : null
    if (m && RADIUS_VAR[m[1]]) return one(`${RADIUS_PROP[prop]}-${RADIUS_VAR[m[1]]}`)
    return bad()
  }
  switch (prop) {
    case 'fontWeight': {
      const m = isStr ? /^var\(--font-weight-(body|title|figure)\)$/.exec(v) : null
      if (m) return one(`font-${m[1]}`)
      const w = ({ 400: 'body', 600: 'title', 700: 'figure' } as Record<string, string>)[String(v)]
      return w ? one(`font-${w}`) : bad()
    }
    case 'fontFamily': {
      const m = isStr ? /^var\(--font-(sans|mono)\)$/.exec(v) : null
      return m ? one(`font-${m[1]}`) : bad()
    }
    case 'lineHeight': case 'letterSpacing': case 'fontSize': return left(`value:${prop}:${v}`) // hanya sebagai pasangan text-*
    case 'opacity': {
      const n = Number(v)
      return Number.isFinite(n) && n >= 0 && n <= 1 && Number.isInteger(n * 100) ? one(`opacity-${n * 100}`) : bad()
    }
    case 'zIndex': {
      const m = isStr ? /^var\(--z-([a-z-]+)\)$/.exec(v) : null
      if (m) return one(`z-${m[1]}`)
      return v === 'auto' ? one('z-auto') : Number.isInteger(Number(v)) && v !== '' ? one(`${Number(v) < 0 ? '-' : ''}z-${Math.abs(Number(v))}`) : bad()
    }
    case 'flex': return v === 1 || v === '1' || v === '1 1 0%' ? one('flex-1') : v === 'none' ? one('flex-none') : v === 'auto' ? one('flex-auto') : bad()
    case 'flexGrow': return v === 1 ? one('grow') : v === 0 ? one('grow-0') : bad()
    case 'flexShrink': return v === 1 ? one('shrink') : v === 0 ? one('shrink-0') : bad()
    case 'flexBasis': {
      if (v === 'auto') return one('basis-auto')
      if (v === '100%') return one('basis-full')
      const n = px(v); const s = n === null ? null : step(n)
      return s === null ? bad() : one(`basis-${s}`)
    }
    case 'order': return Number.isInteger(Number(v)) ? one(`${Number(v) < 0 ? '-' : ''}order-${Math.abs(Number(v))}`) : bad()
    case 'gridTemplateColumns': case 'gridTemplateRows': {
      const m = isStr ? /^repeat\((\d+), minmax\(0, 1fr\)\)$/.exec(v) : null
      return m ? one(`grid-${prop === 'gridTemplateColumns' ? 'cols' : 'rows'}-${m[1]}`) : v === 'none' ? one(`grid-${prop === 'gridTemplateColumns' ? 'cols' : 'rows'}-none`) : bad()
    }
    case 'gridColumn': case 'gridRow': {
      const p = prop === 'gridColumn' ? 'col' : 'row'
      const m = isStr ? /^span (\d+)$/.exec(v) : null
      return m ? one(`${p}-span-${m[1]}`) : v === '1 / -1' ? one(`${p}-span-full`) : bad()
    }
    case 'aspectRatio': return v === 1 || v === '1 / 1' || v === '1' ? one('aspect-square') : v === '16 / 9' ? one('aspect-video') : bad()
    case 'strokeWidth': { const n = Number(v); return Number.isInteger(n) ? one(n === 1 ? 'stroke-1' : `stroke-${n}`) : bad() }
    case 'rotate': { const m = isStr ? /^(-?\d+)deg$/.exec(v) : null; return m ? one(`${m[1].startsWith('-') ? '-' : ''}rotate-${m[1].replace('-', '')}`) : bad() }
    case 'scale': { const n = Number(v); return Number.isFinite(n) && Number.isInteger(n * 100) ? one(`scale-${n * 100}`) : bad() }
    case 'boxShadow': {
      if (isStr && SHADOW[v]) return one(SHADOW[v])
      const ring = isStr ? /^0 0 0 (\d+)px (.+)$/.exec(v) : null
      const col = ring ? colorSuffix(ring[2], ctx.theme) : null
      return ring && col ? [{ cls: `ring-${ring[1]} ring-${col}`, props: [prop] }] : bad()
    }
    case 'transitionProperty': {
      const list = isStr ? v.split(',').map((s) => s.trim()).sort() : []
      const key = list.join(',')
      if (v === 'none') return one('transition-none')
      if (v === 'all') return one('transition-all')
      if (v === 'opacity') return one('transition-opacity')
      if (v === 'box-shadow') return one('transition-shadow')
      if (key === [...COLOR_TRANSITION].sort().join(',')) return one('transition-colors')
      // Himpunan bagian warna (mis. background-color, border-color, color) dipetakan ke transition-colors: superset, lihat PORTING.md
      if (list.length > 0 && list.every((s) => COLOR_TRANSITION.includes(s))) return one('transition-colors')
      if (key === ['rotate', 'scale', 'transform', 'translate'].join(',')) return one('transition-transform')
      return bad()
    }
    case 'transitionDuration': {
      const m = isStr ? /^var\(--motion-dur-(fast|pop|swap|glide|base)\)$/.exec(v) : null
      if (m) return one(`duration-${m[1]}`)
      const ms = isStr ? /^(\d+)ms$/.exec(v) : null
      return ms ? one(`duration-${ms[1]}`) : bad()
    }
    case 'transitionTimingFunction': {
      if (v === 'var(--motion-ease-out)') return one('ease-out')
      if (v === 'var(--ease-standard)') return one('ease-standard')
      if (v === 'cubic-bezier(0.4, 0, 0.2, 1)') return [{ cls: '', props: [prop] }] // bawaan Tailwind (--default-transition-timing-function)
      return bad()
    }
    case 'transitionDelay': { const ms = isStr ? /^(\d+)ms$/.exec(v) : null; return ms ? one(`delay-${ms[1]}`) : bad() }
    default: return left(`property:${prop}`)
  }
}

// ---------- Kondisi (kunci objek StyleX -> varian Tailwind) ----------

/** Media query StyleX (nilai konstanta `mq.*`/`bp.*`) -> varian. `media-hover` khusus: bungkus :hover Tailwind v4. */
export const MEDIA_VARIANT: Record<string, string> = {
  '@media (max-width: 699.98px)': 'phone',
  '@media (min-width: 700px)': 'wide',
  '@media (width >= 40rem)': 'sm',
  '@media (width >= 48rem)': 'md',
  '@media (width >= 64rem)': 'lg',
  '@media (width >= 80rem)': 'xl',
  '@media (width < 40rem)': 'max-sm',
  '@media (width < 48rem)': 'max-md',
  '@media (width < 64rem)': 'max-lg',
  '@media (pointer: coarse)': 'coarse',
  '@media (max-height: 500px)': 'short',
  '@media print': 'print',
  '@media (prefers-reduced-motion: reduce)': 'motion-reduce',
  // 700 persis vs 699.98: sama untuk lebar bulat (piksel CSS layar nyata); dicatat di PORTING.md
  '@media (width < 700px)': 'phone',
  '@media (hover: hover)': 'media-hover',
}
const PSEUDO_VARIANT: Record<string, string> = {
  ':hover': 'hover', ':focus': 'focus', ':focus-visible': 'focus-visible', ':focus-within': 'focus-within', ':active': 'active',
  ':disabled': 'disabled', ':enabled': 'enabled', ':checked': 'checked', ':first-child': 'first', ':last-child': 'last', ':only-child': 'only',
  ':visited': 'visited', ':empty': 'empty', '::placeholder': 'placeholder', ':is([aria-invalid=true])': 'aria-invalid', ':has(:checked)': 'has-checked',
  ':nth-last-child(1)': 'last', ':not(:last-child)': 'not-last', ':not(:first-child)': 'not-first',
}

/** Kunci kondisi -> daftar varian (urutan tulis), atau alasan gagal. */
export function variantOf(key: string): string[] | Left {
  if (MEDIA_VARIANT[key]) return [MEDIA_VARIANT[key]]
  if (PSEUDO_VARIANT[key]) return [PSEUDO_VARIANT[key]]
  // gabungan pseudo: ':enabled:hover', ':is([aria-invalid=true]):focus-visible'
  const parts = key.match(/:is\([^)]*\)|:has\([^)]*\)|:not\([^)]*\)|:nth-last-child\(1\)|::?[a-z-]+/g)
  if (parts && parts.join('') === key && parts.length > 1 && parts.every((p) => PSEUDO_VARIANT[p])) return parts.map((p) => PSEUDO_VARIANT[p])
  if (key.startsWith('::')) return { left: `pseudo-element:${key}` }
  return { left: `condition:${key}` }
}

/** Rangkai varian jadi awalan kelas; `media-hover` melebur ke `hover` (Tailwind v4 sudah membungkus hover: dengan media hover). */
export function chainPrefix(chain: string[]): string | Left {
  const hasHover = chain.includes('hover')
  const parts = chain.filter((c) => c !== 'media-hover')
  if (chain.includes('media-hover') && !hasHover) return { left: 'condition:@media (hover: hover) tanpa :hover' }
  return parts.map((p) => `${p}:`).join('')
}

// ---------- Konstanta bersama ----------

/** `colorVars` / `spacingVars` / `radiusVars` Astryx (tokens.stylex): nilai efektif setelah src/formwork/tokens.css. */
export function astryxToken(ns: string, key: string): Scalar | undefined {
  if (ns === 'colorVars') return `var(${key})`
  if (ns === 'spacingVars') {
    const m = /^--spacing-(\d+)$/.exec(key)
    return m ? `${Number(m[1]) * 0.25}rem` : key === '--spacing-0-5' ? '0.125rem' : undefined
  }
  if (ns === 'radiusVars') {
    return ({ '--radius-element': 'var(--radius-ctl)', '--radius-inner': 'var(--radius-inner)', '--radius-container': 'var(--radius-card)' } as Record<string, string>)[key]
  }
  return undefined
}

/** Gaya bersama yang kelas Tailwind-nya sudah ada di app/globals.css (`@utility`) dan tidak bisa dibaca dari definisi StyleX-nya. */
export const SHARED_OVERRIDE: Record<string, Record<string, { cls: string; props: string[] }>> = {
  u: {
    enter: { cls: 'enter', props: ['animation'] },
    pop: { cls: 'pop', props: ['animation'] },
    fadeIn: { cls: 'fade-in', props: ['animation'] },
    tick: { cls: 'tick', props: ['animation'] },
    ruleT: { cls: 'rule-t', props: ['borderTop'] },
    ruleB: { cls: 'rule-b', props: ['borderBottom'] },
    ruleL: { cls: 'rule-l', props: ['borderLeft'] },
    ruleR: { cls: 'rule-r', props: ['borderRight'] },
    treeMid: { cls: 'tree-mid', props: ['tree'] },
    treeLast: { cls: 'tree-last', props: ['tree'] },
    metaSep: { cls: 'meta-sep', props: ['metaSep'] },
    srOnly: { cls: 'sr-only', props: ['srOnly'] },
    truncate: { cls: 'truncate', props: ['overflow', 'textOverflow', 'whiteSpace'] },
  },
}

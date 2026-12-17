// dihapus di Fase 4, pengganti: tidak ada, kunci StyleX yang kalah dari .nm-map-float hilang bersama StyleX
// Bug: the collapsed "Kontrol 3D" pill had a StyleX ':hover' backgroundColor, but .nm-map-float sits in
// @layer utilities (above @layer stylex), so its glass background always won and hover did nothing.
// Any StyleX key that .nm-map-float also sets is dead on that element: use a tokens.css class instead
// (e.g. .nm-float-hover) or inline style.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = new URL('../../', import.meta.url).pathname
const walk = (d: string): string[] =>
  readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.tsx') ? [join(d, e.name)] : [])

// Properties the .nm-map-float rule sets, as StyleX keys.
const DEAD = ['backgroundColor', 'borderRadius', 'boxShadow', 'backdropFilter', 'borderWidth', 'borderStyle', 'borderColor']

/** Body of the first `key: { ... }` style object in the file, brace-matched. */
function styleBody(src: string, key: string): string | undefined {
  const m = new RegExp(`\\n\\s+${key}: \\{`).exec(src)
  if (!m) return undefined
  let i = m.index + m[0].length
  for (let depth = 1; depth; i++) depth += src[i] === '{' ? 1 : src[i] === '}' ? -1 : 0
  return src.slice(m.index + m[0].length, i - 1)
}

/** [file, style, dead keys] for each withClass(...'nm-map-float'..., stylex.props(...)) whose class is unconditional. */
export function deadOnMapFloat(file: string, src: string): Array<[string, string, string[]]> {
  const out: Array<[string, string, string[]]> = []
  for (const m of src.matchAll(/withClass\(((?:(?!stylex\.props)[\s\S])*?),\s*stylex\.props\(/g)) {
    if (!m[1].includes('nm-map-float') || m[1].includes('?')) continue // '?': class only on some layouts, keys apply on the others
    let i = m.index + m[0].length
    for (let depth = 1; depth; i++) depth += src[i] === '(' ? 1 : src[i] === ')' ? -1 : 0
    const args = src.slice(m.index + m[0].length, i - 1)
    for (const [, obj, key] of args.matchAll(/\b(\w+)\.(\w+)/g)) {
      const body = styleBody(src, key)
      const hit = body ? DEAD.filter((k) => new RegExp(`\\b${k}\\s*:`).test(body)) : []
      if (hit.length) out.push([file, `${obj}.${key}`, hit])
    }
  }
  return out
}

describe('StyleX keys shadowed by .nm-map-float', () => {
  it('scanner catches the original Kontrol 3D hover bug', () => {
    const bug = `
const styles = stylex.create({
  open: {
    color: c.fg,
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
  },
})
<button {...withClass(['nm-map-float', !mobile && className].filter(Boolean).join(' '), stylex.props(
  t.caption, styles.open, mobile ? [styles.a] : [xstyle],
))} />`
    expect(deadOnMapFloat('x.tsx', bug)).toEqual([['x.tsx', 'styles.open', ['backgroundColor']]])
  })
  it('tokens.css .nm-map-float still sets every property in DEAD (else the list is stale)', () => {
    const css = readFileSync(join(root, 'src/formwork/tokens.css'), 'utf8')
    const rule = /\.nm-map-float \{([^}]*)\}/.exec(css)![1]
    for (const p of ['background-color', 'backdrop-filter', 'border:', 'border-radius', 'box-shadow']) expect(rule).toContain(p)
  })
  it('no src file sets them on an nm-map-float element', () => {
    const hits = walk('src').flatMap((f) => deadOnMapFloat(f, readFileSync(join(root, f), 'utf8')))
    expect(hits).toEqual([])
  })
})

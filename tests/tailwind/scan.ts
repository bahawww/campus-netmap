// Pemindai bersama untuk penjaga desain Tailwind: mengumpulkan berkas yang dijaga, memotong komentar, lalu
// mengambil literal string dan token kelas dari className="..." / {...}, template literal, serta cn()/clsx()/cva().
// Dipakai tests/tailwind/rules.ts. Tidak ada yang dibaca dari node_modules atau tests/tailwind/fixtures.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

export const ROOT = join(import.meta.dirname, '..', '..')

/** Berkas sumber dengan path relatif ke ROOT (pakai `/`). Fixture memakai path virtual `app/fixtures/...`. */
export interface SourceFile { rel: string; src: string }

export interface ClassToken { line: number; token: string }

const CODE_EXT = /\.(?:tsx?|css)$/

function walk(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).sort().flatMap((f) => {
    if (f === 'node_modules') return []
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

/** Semua berkas app/ dan src/ (ts, tsx, css), dibaca sekali. Berkas yang belum ada (app/ belum dibuat) cukup dilewati. */
export function loadProject(): SourceFile[] {
  return ['app', 'src']
    .flatMap((d) => walk(join(ROOT, d)))
    .filter((p) => CODE_EXT.test(p) && !p.includes(`${sep}tests${sep}`))
    .map((p) => ({ rel: relative(ROOT, p).split(sep).join('/'), src: readFileSync(p, 'utf8') }))
}

/** Indeks baris (1-based) dari posisi karakter. */
export function lineOf(src: string, index: number): number {
  let n = 1
  for (let i = 0; i < index && i < src.length; i++) if (src[i] === '\n') n++
  return n
}

/** Posisi setelah literal yang dimulai di `i` (tanda kutip penutup + 1). Kutip satu/dua berhenti di akhir baris. */
export function literalEnd(src: string, i: number): number {
  const q = src[i]
  for (let j = i + 1; j < src.length; j++) {
    const c = src[j]
    if (c === '\\') { j++; continue }
    if (q === '`' && c === '$' && src[j + 1] === '{') { j = matchClose(src, j + 1); continue }
    if (c === q) return j + 1
    if (q !== '`' && c === '\n') return j
  }
  return src.length
}

/** Posisi penutup kurung/kurawal yang dibuka di `open`, dengan melewati literal. */
export function matchClose(src: string, open: number): number {
  let depth = 0
  for (let i = open; i < src.length; i++) {
    const c = src[i]
    if (c === '"' || c === "'" || c === '`') { i = literalEnd(src, i) - 1; continue }
    if (c === '(' || c === '{' || c === '[') depth++
    else if (c === ')' || c === '}' || c === ']') { depth--; if (depth === 0) return i }
  }
  return src.length
}

/** Ganti komentar dengan spasi (baris dan indeks tetap). String dibiarkan utuh, jadi `'#fff'` tetap terlihat. */
export function stripComments(src: string): string {
  let out = ''
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (c === '"' || c === "'" || c === '`') {
      const end = literalEnd(src, i)
      out += src.slice(i, end)
      i = end
    } else if (c === '/' && src[i + 1] === '/') {
      const e = src.indexOf('\n', i)
      const stop = e < 0 ? src.length : e
      out += ' '.repeat(stop - i)
      i = stop
    } else if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2)
      const stop = e < 0 ? src.length : e + 2
      out += src.slice(i, stop).replace(/[^\n]/g, ' ')
      i = stop
    } else {
      out += c
      i++
    }
  }
  return out
}

/** Kosongkan isi stylex.create/defineVars/createTheme/keyframes/defineConsts(...) (baris tetap). Berkas setengah-porting boleh masih memuat gaya StyleX lama. */
export function stripStylexBlocks(code: string): string {
  let out = code
  const re = /\bstylex\.(?:create|defineVars|defineConsts|createTheme|keyframes)\s*\(/g
  for (let m: RegExpExecArray | null; (m = re.exec(code));) {
    const open = m.index + m[0].length - 1
    const close = matchClose(code, open)
    out = out.slice(0, open + 1) + out.slice(open + 1, close).replace(/[^\n]/g, ' ') + out.slice(close)
  }
  return out
}

/** Semua literal string dalam kode. Isi `${...}` template ikut diperiksa sebagai kode. */
export function literals(code: string): { text: string; index: number }[] {
  const out: { text: string; index: number }[] = []
  let i = 0
  while (i < code.length) {
    const c = code[i]
    if (c !== '"' && c !== "'" && c !== '`') { i++; continue }
    const end = literalEnd(code, i)
    const closed = end - 1 > i && code[end - 1] === c
    const bodyEnd = closed ? end - 1 : end
    if (c === '`') {
      let text = ''
      for (let j = i + 1; j < bodyEnd;) {
        if (code[j] === '\\') { j += 2; continue }
        if (code[j] === '$' && code[j + 1] === '{') {
          const close = matchClose(code, j + 1)
          for (const l of literals(code.slice(j + 2, close))) out.push({ text: l.text, index: j + 2 + l.index })
          text += ' '
          j = close + 1
          continue
        }
        text += code[j]
        j++
      }
      out.push({ text, index: i })
    } else {
      out.push({ text: code.slice(i + 1, bodyEnd), index: i })
    }
    i = end
  }
  return out
}

const CLASS_ATTR = /\bclassName\s*[=:]\s*/g
const CLASS_FN = /\b(?:cn|clsx|cx|cva|twMerge|twJoin)\s*\(/g

export interface ClassGroup { line: number; tokens: string[] }

/** Satu kelompok per literal string kelas (token dalam satu string saling terkait: h-8 dan coarse:h-11). */
export function classGroups(code: string, wholeFile: boolean): ClassGroup[] {
  const out: ClassGroup[] = []
  const add = (lits: { text: string; index: number }[]) => {
    for (const l of lits) {
      const tokens = l.text.split(/\s+/).filter(Boolean)
      if (tokens.length) out.push({ line: lineOf(code, l.index), tokens })
    }
  }
  if (wholeFile) { add(literals(code)); return out }
  // className="..." atau className={...}: isi kurung dibaca sebagai kode (ternary, template, cn())
  CLASS_ATTR.lastIndex = 0
  for (let m: RegExpExecArray | null; (m = CLASS_ATTR.exec(code));) {
    const start = m.index + m[0].length
    const ch = code[start]
    if (ch === '"' || ch === "'" || ch === '`') {
      add(literals(code.slice(start, literalEnd(code, start))).map((l) => ({ text: l.text, index: start + l.index })))
    } else if (ch === '{') {
      const close = matchClose(code, start)
      add(literals(code.slice(start + 1, close)).map((l) => ({ text: l.text, index: start + 1 + l.index })))
    }
  }
  // cn(...), clsx(...): regex berakhir di '(' sehingga kurung buka = start - 1
  CLASS_FN.lastIndex = 0
  for (let m: RegExpExecArray | null; (m = CLASS_FN.exec(code));) {
    const open = m.index + m[0].length - 1
    const close = matchClose(code, open)
    add(literals(code.slice(open + 1, close)).map((l) => ({ text: l.text, index: open + 1 + l.index })))
  }
  return out
}

/** Token kelas dari konteks className / fungsi kelas. Dengan `wholeFile`, semua literal berkas ikut (untuk app/ dan src/ui). */
export function classTokens(code: string, wholeFile: boolean): ClassToken[] {
  const seen = new Set<string>()
  const out: ClassToken[] = []
  for (const g of classGroups(code, wholeFile)) for (const token of g.tokens) {
    const key = `${g.line}:${token}`
    if (!seen.has(key)) { seen.add(key); out.push({ line: g.line, token }) }
  }
  return out
}

/** Kelas utilitas Tailwind yang umum (dipakai untuk menandai berkas src/ yang memakai Tailwind). */
const TW_HINT = /^(?:[a-z0-9-]+:)*!?-?(?:flex|grid|block|inline|hidden|absolute|relative|fixed|sticky|items|justify|self|overflow|truncate|sr-only|rounded|shadow|ring|border|bg|text|font|leading|tracking|w|h|min-w|min-h|max-w|max-h|size|p[xytrblse]?|m[xytrblse]?|gap|space|top|left|right|bottom|inset|z|opacity|transition|duration|cursor|fill|stroke|outline|divide|col|row|order|grow|shrink)(?:-|$)|\[/

export const looksTailwind = (tok: string) => TW_HINT.test(tok)

/** Berkas yang dijaga: app/ dan src/ui/ (ts, tsx, css), plus berkas src/ lain yang punya className Tailwind. */
export function isScoped(f: SourceFile): boolean {
  if (f.rel.startsWith('app/') || f.rel.startsWith('src/ui/')) return true
  return f.rel.startsWith('src/') && /\.tsx?$/.test(f.rel) && classTokens(stripComments(f.src), false).some((t) => looksTailwind(t.token))
}

/** Tag JSX pembuka `<name ...>` di kode (sudah tanpa komentar): atribut mentah dan baris. */
export function jsxTags(code: string, name: string): { attrs: string; line: number }[] {
  const out: { attrs: string; line: number }[] = []
  const re = new RegExp(`<${name}(?=[\\s/>])`, 'g')
  for (let m: RegExpExecArray | null; (m = re.exec(code));) {
    let i = m.index + m[0].length
    let depth = 0
    for (; i < code.length; i++) {
      const c = code[i]
      if (c === '"' || c === "'" || c === '`') { i = literalEnd(code, i) - 1; continue }
      if (c === '{') depth++
      else if (c === '}') depth--
      else if (c === '>' && depth === 0) break
    }
    out.push({ attrs: code.slice(m.index + m[0].length, i), line: lineOf(code, m.index) })
  }
  return out
}

/** Atribut ada di tingkat atas (bukan di dalam `{...}`). Cocok `key=` maupun atribut boolean `key`. */
export function hasAttr(attrs: string, key: string): boolean {
  let depth = 0
  for (let i = 0; i < attrs.length; i++) {
    const c = attrs[i]
    if (c === '"' || c === "'") { i = literalEnd(attrs, i) - 1; continue }
    if (c === '{') depth++
    else if (c === '}') depth--
    else if (depth === 0 && attrs.startsWith(key, i) && !/[\w-]/.test(attrs[i - 1] ?? ' ') && !/[\w-]/.test(attrs[i + key.length] ?? ' ')) return true
  }
  return false
}

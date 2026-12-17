// Aturan penjaga desain untuk kode Tailwind (pengganti tes StyleX/Astryx). Spesifikasi: docs/design-rules.md.
// Setiap aturan menerima daftar berkas dan mengembalikan pelanggaran berbentuk `path:baris: pesan`.
import { isScoped, jsxTags, hasAttr, classTokens, stripComments, type SourceFile } from './scan'

export interface Rule { id: number; title: string; check(files: SourceFile[]): string[] }

// Daftar pengecualian. Awalnya kosong: tiap isi wajib disertai alasan di komentar.
/** Nilai arbitrer yang diizinkan persis (token utuh). Kosong: belum ada kebutuhan. */
export const ARBITRARY_ALLOW: string[] = []
/** Kelas jarak pecahan yang diizinkan (koreksi optik 1-2 px). Kosong: tidak ada yang lolos. */
// 2 px koreksi optik (design-rules §6): lintasan SegmentedControl (padding 2px Astryx lama) dan jarak judul-deskripsi Notice (0.125rem lama)
export const OPTICAL_ALLOW: string[] = ['p-0.5', 'gap-0.5']

// Warna tema (docs/design-rules.md §4 dan token Tailwind netmap).
const COLOR_EXACT = new Set([
  'bg', 'surface', 'surface-2', 'fg', 'muted', 'subtle', 'ink', 'on-ink', 'hairline', 'border-strong', 'accent-fill',
  'cta', 'cta-hover', 'on-cta', 'bar', 'split', 'fill-tertiary', 'fill-secondary-btn', 'surface-accent', 'surface-error',
  'surface-success', 'surface-warning', 'badge-neutral-bg', 'badge-neutral-fg', 'map-ground',
  // Kata kunci bukan warna, dibiarkan karena dipakai untuk transparan dan kiriman warna currentColor
  'transparent', 'current',
])
// F2-W2: warna kontrol yang diukur dari Astryx (blok "F2-W2" di app/globals.css)
const COLOR_W2 = /^(?:(?:pill|on-pill|bar|dot|seg)-[a-z-]+|on-pill|skeleton|pressed|fill-ctl|on-error-muted|btn-hover|disabled|wash)$/
const COLOR_PATTERN = [/^status-[a-z0-9-]+$/, /^sev-[a-z0-9-]+$/, /^sig-[a-z0-9-]+$/, /^chart-[a-z0-9-]+$/, /-fill$/, COLOR_W2]
// Skala warna bawaan Tailwind: dilarang di semua tempat (white dan black ikut)
const PALETTE = /^(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|white|black)(?:-\d{2,3})?$/
// Nilai yang di prefiks warna sebenarnya bukan warna (lebar garis, sisi, gaya, tipe, perataan)
const NON_COLOR = /^(?:\d+(?:\.\d+)?(?:px)?|[trblxyse]?(?:-\d+(?:\.\d+)?(?:px)?)?|none|solid|dashed|dotted|double|hidden|inset|offset-.+|collapse|separate|center|left|right|justify|start|end|balance|pretty|wrap|nowrap|ellipsis|clip|micro|caption|body|body-lg|secondary|title|detail|page|value|wall|seg|touch|xs|sm|base|lg|xl|\dxl)$/
const COLOR_PREFIX = /^(bg|text|border|ring|fill|stroke|outline|divide)-(.+)$/

// Skala tipe dan ketebalan yang dilarang (§5): hanya micro..page, body, title, figure
const TYPE_SCALE = /^text-(?:xs|sm|base|lg|xl|\dxl)$/
const WEIGHT = /^font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/
// Jarak: padding, margin, gap, space. Nilai pecahan (0.5, 1.5, 2.5) keluar dari kisi 4 px.
const SPACING = /^(?:(?:p|m)[xytrblse]?|gap(?:-[xy])?|space-[xy])-(.+)$/

const HEX = /(?<![\w&])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/
const COLOR_FN = /\b(?:rgba?|hsla?|oklch|oklab)\(/
const STYLEX = /['"](?:@stylexjs|@astryxdesign)(?:\/[^'"\n]*)?['"]/

/** Nama utilitas tanpa varian (`md:`, `hover:`), `!`, tanda negatif, dan modifier opasitas (`/50`). */
export function baseOf(tok: string): string {
  let t = tok
  for (let m; (m = /^(?:\[[^\]]*\]|[\w@-]+):/.exec(t));) t = t.slice(m[0].length)
  return t.replace(/^!/, '').replace(/^-/, '').replace(/\/[\w.%-]*$/, '')
}

const isCode = (f: SourceFile) => /\.tsx?$/.test(f.rel)
const isAppCss = (f: SourceFile) => f.rel.startsWith('app/') && f.rel.endsWith('.css') && !/(^|\/)globals\.css$/.test(f.rel)
const scopedCode = (files: SourceFile[]) => files.filter((f) => isCode(f) && isScoped(f))
const at = (f: SourceFile, line: number, msg: string) => `${f.rel}:${line}: ${msg}`
/** Token kelas dari berkas yang dijaga: app/ dan src/ui/ memakai semua literal, berkas src/ lain hanya className. */
const tokensOf = (f: SourceFile) => classTokens(stripComments(f.src), /^(?:app|src\/ui)\//.test(f.rel))

// Komponen primitif yang impor dari jalur ui baru (§1, §2, §6 spesifikasi). Atribut wajib per komponen.
const REQUIRED: Record<string, string[]> = {
  Button: ['size', 'variant'],
  IconButton: ['size', 'label'],
  ToggleButton: ['size'],
  SegmentedControl: ['size'],
  Selector: ['size'],
  TextInput: ['size'],
}
const UI_SPEC = /^(?:@\/ui(?:\/|$)|src\/ui(?:\/|$)|(?:\.\.?\/)+(?:.*\/)?ui(?:\/|$))/

/** Pemetaan nama lokal -> nama primitif untuk impor dari jalur ui baru (termasuk alias `as`). */
function uiImports(code: string, rel: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of code.matchAll(/import\s+(type\s+)?([\s\S]*?)\s*from\s*['"]([^'"]+)['"]/g)) {
    if (m[1]) continue
    const spec = m[3]
    if (!UI_SPEC.test(spec) && !(rel.startsWith('src/ui/') && /^\.\.?\//.test(spec))) continue
    const clause = m[2]
    const named = /\{([\s\S]*?)\}/.exec(clause)
    for (const part of named?.[1].split(',') ?? []) {
      const s = part.trim().replace(/^type\s+/, '')
      if (!s) continue
      const [orig, local = orig] = s.split(/\s+as\s+/)
      if (REQUIRED[orig]) out.set(local.trim(), orig)
    }
    const def = clause.split('{')[0].replace(/,\s*$/, '').trim()
    if (REQUIRED[def]) out.set(def, def)
  }
  return out
}

export const RULES: Rule[] = [
  {
    id: 1,
    title: 'aturan 1: tidak ada nilai arbitrer di kelas Tailwind ([13px], [#abc], text-[...], bg-(--x))',
    check(files) {
      const hits: string[] = []
      for (const f of scopedCode(files)) for (const { line, token } of tokensOf(f)) {
        if (ARBITRARY_ALLOW.includes(token)) continue
        if (/\[[^\]]*\]/.test(token) || /-\((?:--|var\()/.test(token)) hits.push(at(f, line, `'${token}' memakai nilai arbitrer, pakai token tema`))
      }
      return hits
    },
  },
  {
    id: 2,
    title: 'aturan 2: tanpa literal hex/rgb/hsl/oklch di .ts/.tsx; CSS di app/ hanya di globals.css',
    check(files) {
      const hits: string[] = []
      const check = (f: SourceFile) => stripComments(f.src).split('\n').forEach((ln, i) => {
        // themeColor di viewport layout: meta theme-color browser harus literal, tidak bisa var(--token)
        if (f.rel.endsWith('app/layout.tsx') && /\bthemeColor:/.test(ln)) return
        const m = HEX.exec(ln) ?? COLOR_FN.exec(ln)
        if (m) hits.push(at(f, i + 1, `literal warna '${m[0]}', pakai token tema`))
      })
      for (const f of scopedCode(files)) check(f)
      for (const f of files.filter(isAppCss)) check(f)
      return hits
    },
  },
  {
    id: 3,
    title: 'aturan 3: utilitas warna (bg/text/border/ring/fill/stroke/outline/divide) hanya memakai warna tema',
    check(files) {
      const hits: string[] = []
      for (const f of scopedCode(files)) for (const { line, token } of tokensOf(f)) {
        const m = COLOR_PREFIX.exec(baseOf(token))
        if (!m) continue
        const v = m[2]
        if (v.startsWith('[') || COLOR_EXACT.has(v) || COLOR_PATTERN.some((re) => re.test(v))) continue
        if (PALETTE.test(v)) hits.push(at(f, line, `'${token}' memakai warna bawaan Tailwind, pakai warna tema`))
        else if (!NON_COLOR.test(v)) hits.push(at(f, line, `'${token}' bukan warna tema`))
      }
      return hits
    },
  },
  {
    id: 4,
    title: 'aturan 4: skala tipe dan ketebalan hanya dari tema (tanpa text-xs/sm/lg, font-bold/medium/...)',
    check(files) {
      const hits: string[] = []
      for (const f of scopedCode(files)) for (const { line, token } of tokensOf(f)) {
        const b = baseOf(token)
        if (TYPE_SCALE.test(b) || WEIGHT.test(b)) hits.push(at(f, line, `'${token}' di luar skala tema, pakai text-micro..page atau font-body/title/figure`))
      }
      return hits
    },
  },
  {
    id: 5,
    title: 'aturan 5: jarak kelipatan 4 px (tanpa p-0.5, gap-1.5, mt-2.5; p-px boleh)',
    check(files) {
      const hits: string[] = []
      for (const f of scopedCode(files)) for (const { line, token } of tokensOf(f)) {
        const m = SPACING.exec(baseOf(token))
        if (m && /^\d+\.\d+$/.test(m[1]) && !OPTICAL_ALLOW.includes(token)) hits.push(at(f, line, `'${token}' di luar kisi 4 px`))
      }
      return hits
    },
  },
  {
    id: 6,
    title: 'aturan 6: primitif dari src/ui wajib size (Button: variant, IconButton: label)',
    check(files) {
      const hits: string[] = []
      for (const f of files.filter((x) => /^(?:app|src)\//.test(x.rel) && /\.tsx?$/.test(x.rel))) {
        const code = stripComments(f.src)
        for (const [local, name] of uiImports(code, f.rel)) for (const { attrs, line } of jsxTags(code, local)) {
          if (/\{\s*\.\.\./.test(attrs)) continue // props diteruskan: pemanggil yang menentukan
          for (const attr of REQUIRED[name]) if (!hasAttr(attrs, attr)) hits.push(at(f, line, `<${local}> tanpa ${attr}=`))
        }
      }
      return hits
    },
  },
  {
    id: 7,
    title: 'aturan 7: tidak ada impor @stylexjs atau @astryxdesign di app/ dan src/ui/',
    check(files) {
      const hits: string[] = []
      // app/dev/parity-w2 memuat Astryx dan src/ui berdampingan untuk diff piksel; dihapus bersama Astryx di Fase 4.
      for (const f of files.filter((x) => /^(?:app|src\/ui)\//.test(x.rel) && !x.rel.startsWith('app/dev/parity-w2/'))) stripComments(f.src).split('\n').forEach((ln, i) => {
        const m = STYLEX.exec(ln)
        if (m) hits.push(at(f, i + 1, `impor ${m[0]} dilarang, pakai primitif sendiri`))
      })
      return hits
    },
  },
]

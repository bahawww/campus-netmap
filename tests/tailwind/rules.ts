// Aturan penjaga desain untuk kode Tailwind (pengganti tes StyleX/Astryx). Spesifikasi: docs/design-rules.md.
// Setiap aturan menerima daftar berkas dan mengembalikan pelanggaran berbentuk `path:baris: pesan`.
import { readFileSync } from 'node:fs'
import { isScoped, jsxTags, hasAttr, classTokens, classGroups, stripComments, stripStylexBlocks, lineOf, type SourceFile } from './scan'

export interface Rule { id: number; title: string; check(files: SourceFile[]): string[] }

// Daftar pengecualian. Awalnya kosong: tiap isi wajib disertai alasan di komentar.
/** Nilai arbitrer yang diizinkan persis (token utuh). Kosong: belum ada kebutuhan. */
export const ARBITRARY_ALLOW: string[] = []
/** Kelas jarak pecahan yang diizinkan (koreksi optik 1-2 px). Kosong: tidak ada yang lolos. */
// 2 px koreksi optik (design-rules §6): lintasan SegmentedControl (padding 2px Astryx lama) dan jarak judul-deskripsi Notice (0.125rem lama)
export const OPTICAL_ALLOW: string[] = ['p-0.5', 'gap-0.5']

// Warna tema (docs/design-rules.md §4 dan token Tailwind netmap).
// Semua --color-* di @theme app/globals.css otomatis sah (daftar tangan selalu basi tiap token baru)
const THEME_COLORS = [...readFileSync('app/globals.css', 'utf8').matchAll(/^\s*--color-([a-z0-9-]+):/gm)].map((m) => m[1])
const COLOR_EXACT = new Set([
  ...THEME_COLORS,
  'bg', 'surface', 'surface-2', 'fg', 'muted', 'subtle', 'ink', 'on-ink', 'hairline', 'border-strong', 'accent-fill',
  'cta', 'cta-hover', 'on-cta', 'bar', 'split', 'fill-tertiary', 'fill-secondary-btn', 'surface-accent', 'surface-error',
  'surface-success', 'surface-warning', 'field-border', 'field-border-error', 'field-disabled', 'error-muted', 'on-error-muted', 'disabled', 'badge-neutral-bg', 'badge-neutral-fg', 'map-ground',
  // Kata kunci bukan warna, dibiarkan karena dipakai untuk transparan dan kiriman warna currentColor
  'transparent', 'current',
])
// F2-W2: warna kontrol yang diukur dari Astryx (blok "F2-W2" di app/globals.css)
const COLOR_W2 = /^(?:(?:pill|on-pill|bar|dot|seg)-[a-z-]+|on-pill|skeleton|pressed|fill-ctl|on-error-muted|btn-hover|disabled|wash)$/
const COLOR_PATTERN = [/^status-[a-z0-9-]+$/, /^sev-[a-z0-9-]+$/, /^sig-[a-z0-9-]+$/, /^chart-[a-z0-9-]+$/, /-fill$/, COLOR_W2]
// Skala warna bawaan Tailwind: dilarang di semua tempat (white dan black ikut)
const PALETTE = /^(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|white|black)(?:-\d{2,3})?$/
// Nilai yang di prefiks warna sebenarnya bukan warna (lebar garis, sisi, gaya, tipe, perataan)
const NON_COLOR = /^(?:\d+(?:\.\d+)?(?:px)?|[trblxyse]?(?:-\d+(?:\.\d+)?(?:px)?)?|none|solid|dashed|dotted|double|hidden|inset|offset-.+|collapse|separate|center|left|right|justify|start|end|balance|pretty|wrap|nowrap|ellipsis|clip|micro|caption|body|body-lg|secondary|hint|coarse|seg|touch|title|detail|page|value|wall|xs|sm|base|lg|xl|\dxl)$/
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
  SegmentedControl: ['size', 'label'],
  Selector: ['size'],
  TextInput: ['size'],
  Notice: ['status'],
  StatusDot: ['variant', 'label'],
  // Primitif baru dari src/ui yang punya prop wajib: tambahkan satu baris di sini (dan fixture di meta.test.ts)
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

// Radius tema (app/globals.css --radius-*) ditambah none/full bawaan Tailwind (docs/ui-radius.md)
const RADIUS_OK = new Set(['none', 'full', 'chip', 'inset', 'ctl', 'tile', 'card', 'frame', 'pill'])
const RADIUS = /^rounded(?:-(?:[trblse]|tl|tr|br|bl|ss|se|es|ee))?(?:-(.+))?$/
// Kelas slop (anti-glass, anti-gradien, bayangan di luar skala 1/2/3/float/modal)
const SLOP = /^(?:backdrop-.+|blur(?:-.+)?|transition-all|shadow-(?:xs|sm|md|lg|xl|2xl|inner)|(?:bg-(?:linear|radial|conic|gradient)(?:-.+)?)|(?:from|via|to)-.+)$/
// Tinggi kontrol di bawah 44 px (h-6..h-10 = 24..40 px)
const SMALL_H = /^(?:min-)?h-(?:6|7|8|9|10)$/
const COARSE_OK = /^coarse:(?:min-)?(?:h|size)-(?:11|12)$/
const INTERACTIVE_TOKEN = /(?:^|:)(?:cursor-pointer|hover:.+|focus-visible:.+|active:.+)$|^(?:enabled|aria-[a-z-]+|disabled):/
const STYLE_ATTR = /\bstyle\s*=\s*\{\{([^}]*)\}\}/g

// Skala tertutup @theme (docs/design-rules.md §5, docs/ui-radius.md). Menambah ukuran/ketebalan/radius baru = ubah daftar ini dan dokumennya.
const THEME_SCALE: Record<string, Set<string>> = {
  // hint 12/20 dan touch 16/24 = ukuran teks kontrol Astryx yang terukur (layar sentuh naik ke touch); ctl 500 = tebal medium kontrol
  // Astryx (tombol, segmen, tab, dt); check 8 = radius kotak centang Astryx. Semua nilai paritas, bukan pilihan baru.
  text: new Set(['micro', 'caption', 'body', 'body-lg', 'secondary', 'title', 'detail', 'page', 'value', 'wall', 'hint', 'touch']),
  'font-weight': new Set(['body', 'title', 'figure', 'ctl']),
  radius: new Set(['chip', 'inset', 'ctl', 'tile', 'card', 'frame', 'pill', 'check']),
}

/** Variabel yang dipasang saat runtime lewat atribut style (bukan deklarasi CSS) atau memakai fallback var(--x, nilai). */
// --radix-*: ukuran/asal yang Radix pasang di elemen konten saat runtime (lebar pemicu, transform-origin); bukan token app
const RUNTIME_VARS = /^--(?:sig|sev|radix)-|^--(?:i|pop-origin|tree-x|tree-w|fade-[lrtb])$/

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
      const check = (f: SourceFile) => stripStylexBlocks(stripComments(f.src)).split('\n').forEach((ln, i) => {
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
        // border-t-current, border-x-accent: warna per sisi; buang awalan sisi lalu periksa warnanya seperti border-*
        const v = m[1] === 'border' ? m[2].replace(/^[trblxyse]-(?=[a-z])/, '') : m[2]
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
    title: 'aturan 7: tidak ada impor @stylexjs atau @astryxdesign di app/ dan src/ui/ (app/dev/ = halaman paritas, membandingkan dengan Astryx, dikecualikan)',
    check(files) {
      const hits: string[] = []
      for (const f of files.filter((x) => /^(?:app|src\/ui)\//.test(x.rel) && !x.rel.startsWith('app/dev/'))) stripComments(f.src).split('\n').forEach((ln, i) => {
        const m = STYLEX.exec(ln)
        if (m) hits.push(at(f, i + 1, `impor ${m[0]} dilarang, pakai primitif sendiri`))
      })
      return hits
    },
  },
  {
    id: 8,
    title: 'aturan 8: radius hanya dari skala tema (rounded-none/chip/inset/ctl/tile/card/frame/pill/full), tanpa rounded-sm/md/lg/xl/2xl',
    check(files) {
      const hits: string[] = []
      for (const f of scopedCode(files)) for (const { line, token } of tokensOf(f)) {
        const m = RADIUS.exec(baseOf(token))
        if (m && m[1] !== undefined && !m[1].startsWith('[') && !RADIUS_OK.has(m[1]) && /^(?:xs|sm|md|lg|xl|\dxl|\d.*)$/.test(m[1])) hits.push(at(f, line, `'${token}' di luar skala radius tema`))
      }
      return hits
    },
  },
  {
    id: 9,
    title: 'aturan 9: satu h1 per layar (tanpa dua <h1 dalam satu berkas kecuali bertanda "h1-bersyarat"), primitif src/ui tanpa <h1',
    check(files) {
      const hits: string[] = []
      for (const f of scopedCode(files)) {
        const code = stripComments(f.src)
        const tags = jsxTags(code, 'h1')
        if (f.rel.startsWith('src/ui/')) { for (const t of tags) hits.push(at(f, t.line, 'primitif src/ui memuat <h1>, judul halaman milik layar')) ; continue }
        if (tags.length > 1 && !/h1-bersyarat/.test(f.src)) hits.push(at(f, tags[1].line, `${tags.length} <h1> dalam satu berkas; satu per layar (cabang saling lepas: beri komentar h1-bersyarat)`))
      }
      return hits
    },
  },
  {
    id: 10,
    title: 'aturan 10: kontrol interaktif bertinggi tetap < 44 px wajib punya coarse:h-11 (atau pakai h-ctl/h-ctl-sm)',
    check(files) {
      const hits: string[] = []
      for (const f of scopedCode(files)) {
        // Per literal string kelas: h-8 dan coarse:h-11 harus ada di string yang sama
        for (const { line, tokens: toks } of classGroups(stripComments(f.src), /^(?:app|src\/ui)\//.test(f.rel))) {
          const small = toks.find((t) => SMALL_H.test(t))
          if (!small || !toks.some((t) => INTERACTIVE_TOKEN.test(t))) continue
          if (!toks.some((t) => COARSE_OK.test(t))) hits.push(at(f, line, `'${small}' pada kontrol interaktif tanpa coarse:h-11 (target sentuh 44 px)`))
        }
      }
      return hits
    },
  },
  {
    id: 11,
    title: 'aturan 11: mode gelap hanya lewat varian dark: dari globals.css (tanpa prefers-color-scheme, @variant dark, selektor .dark di CSS lain)',
    check(files) {
      const hits: string[] = []
      for (const f of files.filter((x) => (isCode(x) && isScoped(x)) || isAppCss(x))) stripComments(f.src).split('\n').forEach((ln, i) => {
        if (/@media[^{]*prefers-color-scheme/.test(ln)) hits.push(at(f, i + 1, '@media prefers-color-scheme dilarang, tema mengikuti kelas .dark (src/theme.ts)'))
        if (/@variant\s+dark|@custom-variant\s+dark/.test(ln)) hits.push(at(f, i + 1, 'varian dark didefinisikan di luar app/globals.css'))
        if (isAppCss(f) && /(?:^|[\s,>+~])(?:html)?\.dark\b/.test(ln)) hits.push(at(f, i + 1, 'selektor .dark di CSS selain globals.css, pakai dark:'))
      })
      for (const f of files.filter((x) => /(^|\/)globals\.css$/.test(x.rel))) {
        if (!/@custom-variant\s+dark\s*\(&:where\(\.dark,\s*\.dark \*\)\);/.test(stripComments(f.src))) hits.push(at(f, 1, 'globals.css wajib memuat @custom-variant dark (&:where(.dark, .dark *));'))
      }
      return hits
    },
  },
  {
    id: 12,
    title: 'aturan 12: tanpa kelas slop (backdrop-*, blur, transition-all, bayangan bawaan, gradien)',
    check(files) {
      const hits: string[] = []
      for (const f of scopedCode(files)) for (const { line, token } of tokensOf(f)) {
        if (SLOP.test(baseOf(token))) hits.push(at(f, line, `'${token}' kelas slop; vibrancy lewat nm-material, bayangan lewat shadow-1/2/3`))
      }
      return hits
    },
  },
  {
    id: 13,
    title: 'aturan 13: style={{}} inline tanpa fontSize/fontWeight angka dan jarak bukan kelipatan 4 px',
    check(files) {
      const hits: string[] = []
      for (const f of scopedCode(files)) {
        const code = stripComments(f.src)
        for (const m of code.matchAll(STYLE_ATTR)) {
          const line = lineOf(code, m.index ?? 0)
          if (/font(?:Size|Weight)\s*:\s*['"]?\d/.test(m[1])) hits.push(at(f, line, 'fontSize/fontWeight angka lepas, pakai text-*/font-* tema'))
          for (const sp of m[1].matchAll(/(?:padding|margin|gap|rowGap|columnGap)\w*\s*:\s*['"]?(-?\d+(?:\.\d+)?)(px|rem)?['"]?/g)) {
            const px = Math.abs(parseFloat(sp[1]) * (sp[2] === 'rem' ? 16 : 1))
            if (px > 2 && px % 4 !== 0) hits.push(at(f, line, `jarak inline ${sp[1]}${sp[2] ?? ''} di luar kisi 4 px`))
          }
        }
      }
      return hits
    },
  },
  {
    id: 14,
    title: 'aturan 14: @theme di globals.css tertutup (spacing 4px, skala tipe/ketebalan/radius dari daftar, skala bawaan Tailwind direset)',
    check(files) {
      const hits: string[] = []
      for (const f of files.filter((x) => /(^|\/)globals\.css$/.test(x.rel))) {
        const css = stripComments(f.src)
        const lines = css.split('\n')
        for (const reset of ['color', 'text', 'font-weight', 'radius', 'shadow', 'breakpoint']) {
          if (!new RegExp(`--${reset}-\\*\\s*:\\s*initial`).test(css)) hits.push(at(f, 1, `@theme tanpa reset --${reset}-*: initial (skala bawaan Tailwind harus dibuang)`))
        }
        if (!/--spacing\s*:\s*4px\s*;/.test(css)) hits.push(at(f, 1, '@theme wajib --spacing: 4px'))
        lines.forEach((ln, i) => {
          for (const m of ln.matchAll(/^\s*--(text|font-weight|radius)-([a-z0-9-]+?)(--[a-z-]+)?\s*:/g)) {
            if (m[3] || m[2] === '*') continue
            if (!THEME_SCALE[m[1]].has(m[2])) hits.push(at(f, i + 1, `--${m[1]}-${m[2]} di luar skala tertutup (${[...THEME_SCALE[m[1]]].join(', ')})`))
          }
        })
      }
      return hits
    },
  },
  {
    id: 15,
    title: 'aturan 15: setiap var(--x) di app/ dan src/ punya definisi (CSS app, @theme, style.setProperty); salah ketik token tidak diam-diam jadi transparan',
    check(files) {
      const defined = new Set<string>()
      const DECL = /(?:^|[\s{;(,'"`])(--[a-zA-Z0-9-]+)\s*['"`]?\s*:/g
      for (const f of files) {
        const code = stripComments(f.src)
        for (const m of code.matchAll(DECL)) defined.add(m[1])
        for (const m of code.matchAll(/setProperty\(\s*['"`](--[a-zA-Z0-9-]+)/g)) defined.add(m[1])
      }
      const hits: string[] = []
      // Halaman paritas dev (Astryx berdampingan dengan src/ui) mengacu ke variabel paket Astryx; dihapus bersama Astryx di Fase 4
      for (const f of files.filter((x) => /\.(?:tsx?|css)$/.test(x.rel) && !/^src\/dev\/parity-/.test(x.rel))) {
        const code = stripComments(f.src)
        for (const m of code.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)(\$?)/g)) {
          const v = m[1]
          // Nama dari template (`var(--color-${tone})`) berakhir '-' dan dilewati; RUNTIME_VARS dipasang lewat atribut style saat runtime
          if (m[2] || v.endsWith('-') || defined.has(v) || RUNTIME_VARS.test(v)) continue
          hits.push(at(f, lineOf(code, m.index ?? 0), `var(${v}) tidak punya definisi`))
        }
      }
      return hits
    },
  },
]

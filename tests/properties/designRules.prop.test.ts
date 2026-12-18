// dihapus di Fase 4, pengganti: tests/tailwind/designSystem.test.ts aturan 4, 5, 6, 7, 13
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Penjaga docs/design-rules.md: ukuran dan varian kontrol selalu eksplisit, tanpa lg, pemberitahuan lewat Notice
const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx')).map((f) => `src/${f}`)
const SIZED = ['Button', 'IconButton', 'ToggleButton', 'SegmentedControl', 'Selector', 'TextInput']

// Tag JSX pembuka beserta atributnya (bisa banyak baris); kurung kurawal bersarang dilewati supaya `>` di dalam ekspresi tidak memotong
function tags(src: string, name: string) {
  const out: { attrs: string; line: number }[] = []
  const re = new RegExp(`<${name}(?=[\\s/>])`, 'g')
  let m: RegExpExecArray | null
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length, depth = 0
    for (; i < src.length; i++) {
      const ch = src[i]
      if (ch === '{') depth++
      else if (ch === '}') depth--
      else if (ch === '>' && depth === 0) break
    }
    out.push({ attrs: src.slice(m.index + m[0].length, i), line: src.slice(0, m.index).split('\n').length })
  }
  return out
}
const topAttr = (attrs: string, key: string) => {
  let depth = 0
  for (let i = 0; i < attrs.length; i++) {
    const ch = attrs[i]
    if (ch === '{') depth++
    else if (ch === '}') depth--
    else if (depth === 0 && attrs.startsWith(`${key}=`, i) && /\s/.test(attrs[i - 1] ?? ' ')) return attrs.slice(i + key.length + 1, i + key.length + 40)
  }
  return null
}

describe('aturan desain', () => {
  it('kontrol Astryx selalu punya size eksplisit, bukan lg', () => {
    const bad: string[] = []
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      for (const name of SIZED) for (const { attrs, line } of tags(src, name)) {
        if (/\{\.\.\./.test(attrs)) continue // props diteruskan: ukuran ditentukan pemanggil
        const v = topAttr(attrs, 'size')
        if (v === null) bad.push(`${f}:${line} <${name}> tanpa size`)
        else if (/^["'{]*'?lg/.test(v) || /^"lg"/.test(v)) bad.push(`${f}:${line} <${name}> size lg`)
      }
    }
    if (bad.length) console.log(bad.join("\n"))
    expect(bad).toEqual([])
  })
  it('Button selalu punya variant eksplisit', () => {
    const bad: string[] = []
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      for (const { attrs, line } of tags(src, 'Button')) {
        if (/\{\.\.\./.test(attrs)) continue
        if (topAttr(attrs, 'variant') === null) bad.push(`${f}:${line}`)
      }
    }
    if (bad.length) console.log(bad.join("\n"))
    expect(bad).toEqual([])
  })
  it('pemberitahuan inline memakai Notice, bukan Banner Astryx', () => {
    const bad = files.filter((f) => /<Banner(?=[\s/>])/.test(readFileSync(f, 'utf8')))
    if (bad.length) console.log(bad.join("\n"))
    expect(bad).toEqual([])
  })
  it('status di bilah atas tidak memakai warna status sebagai latar', () => {
    expect(readFileSync('src/shell/CriticalAlarm.tsx', 'utf8')).not.toMatch(/backgroundColor:\s*c\.surfaceError/)
  })
  it('subjudul halaman tidak dipotong elipsis', () => {
    expect(readFileSync('src/components/PageHeader.tsx', 'utf8')).not.toMatch(/WebkitLineClamp/)
  })
  it('isi pane detail rata kiri di talang, tidak di tengah', () => {
    for (const f of ['src/screens/AlarmSplit.tsx', 'src/screens/DeviceDetail.tsx']) expect(readFileSync(f, 'utf8'), f).not.toMatch(/(detail|frame): \{ marginInline: 'auto'/)
  })
  it('tombol kapsul di semua lebar: tidak ada penimpaan radius tombol di CSS', () => {
    for (const f of ['src/formwork/tokens.css', 'src/index.css']) expect(readFileSync(f, 'utf8'), f).not.toMatch(/(?:button|\[data-variant[^\]]*\])[^{]*\{[^}]*(?:--radius-element|border-radius):\s*\d/)
  })
  // §5: ukuran dan ketebalan huruf hanya dari skala (t.* / fw.* atau var(--text-*) / var(--font-weight-*)), bukan angka lepas
  it('tidak ada fontSize/fontWeight angka lepas di gaya app', () => {
    // report.ts = dokumen PDF/Excel (satuan pt jsPDF), bukan gaya layar
    const all = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && f !== 'report.ts').map((f) => `src/${f}`)
    const bad: string[] = []
    for (const f of all) readFileSync(f, 'utf8').split('\n').forEach((ln, i) => {
      if (/font(Size|Weight):\s*(\{[^}]*?)?['"]?\d/.test(ln)) bad.push(`${f}:${i + 1}`)
    })
    if (bad.length) console.log(bad.join('\n'))
    expect(bad).toEqual([])
  })
  // §6: jarak (padding/margin/gap) kelipatan 4 px; 1-2 px hanya untuk koreksi optik garis
  it('jarak kelipatan 4 px', () => {
    const all = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/${f}`)
    const bad: string[] = []
    for (const f of all) readFileSync(f, 'utf8').split('\n').forEach((ln, i) => {
      for (const m of ln.matchAll(/(?:padding|margin|gap|rowGap|columnGap)\w*\s*:\s*([^,}]+)/g)) for (const v of m[1].matchAll(/(-?\d*\.?\d+)(rem|px)\b/g)) {
        const px = Math.abs(parseFloat(v[1]) * (v[2] === 'rem' ? 16 : 1))
        if (px % 4 !== 0 && px > 2) bad.push(`${f}:${i + 1} ${v[0]}`)
      }
    })
    if (bad.length) console.log(bad.join('\n'))
    expect(bad).toEqual([])
  })
})

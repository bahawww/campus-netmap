// Paritas alpha (0abc98a): di alpha kelas nm-material (layer utilities) selalu menang atas latar/tepi sistem gaya lama di elemen yang sama,
// jadi panel kaca tampil tembus 82% dengan garis rambut. Di Tailwind nm-material dan bg-* sama-sama di layer utilities, jadi
// pemenangnya bergantung urutan CSS. Penjaga: satu panggilan cn(...) atau satu string kelas tidak boleh memuat nm-material
// bersama latar (bg-*) atau warna tepi selain hairline.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

const CLASH = /^(?:!?bg-|border-(?!hairline\b)(?:[a-z]+-)*[a-z]+(?:\/\d+)?$)/
const WIDTH = /^border(?:-[trblxy])?(?:-\d+)?$/ // lebar tepi, bukan warna

// Isi literal string ('..', "..", `..` tanpa ${}) di satu tingkat argumen cn(...), atau satu atribut className="..."
function groups(src: string): string[][] {
  const out: string[][] = []
  const lit = /'([^'\n]*)'|"([^"\n]*)"|`([^`$\n]*)`/g
  for (let i = src.indexOf('cn('); i >= 0; i = src.indexOf('cn(', i + 3)) {
    let depth = 0, j = i + 2, top = ''
    for (; j < src.length; j++) {
      const ch = src[j]
      if (ch === '(') { depth++; if (depth === 1) continue }
      if (ch === ')') { depth--; if (depth === 0) break }
      if (ch === "'" || ch === '"' || ch === '`') { const k = src.indexOf(ch, j + 1); if (depth === 1) top += src.slice(j, k + 1) + ' '; j = k; continue }
    }
    const parts: string[] = []
    for (const m of top.matchAll(lit)) parts.push(...(m[1] ?? m[2] ?? m[3] ?? '').split(/\s+/))
    out.push(parts.filter(Boolean))
  }
  for (const m of src.matchAll(/className="([^"]*)"/g)) out.push(m[1].split(/\s+/))
  return out
}

describe('nm-material tanpa latar atau warna tepi lain di elemen yang sama', () => {
  const files = execFileSync('git', ['grep', '-l', 'nm-material', '--', 'src/**/*.tsx', 'src/*.tsx'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
  it('ada berkas yang dipindai', () => expect(files.length).toBeGreaterThan(3))
  it.each(files)('%s', (f) => {
    const bad = groups(readFileSync(f, 'utf8'))
      .filter((g) => g.includes('nm-material'))
      .flatMap((g) => g.filter((c) => CLASH.test(c) && !WIDTH.test(c)))
    expect(bad).toEqual([])
  })
})

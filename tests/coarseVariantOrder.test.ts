import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Regresi header ponsel (alpha a128d0c): Tailwind menaruh varian `coarse:` (@custom-variant) SETELAH `max-lg:` di CSS,
// jadi bila satu elemen memakai `coarse:mx-1 max-lg:mx-0`, nilai coarse yang menang di ponsel (kebalikan dari StyleX di alpha,
// tempat kondisi terakhir menang). Akibatnya avatar akun bergeser 4 px dan semua tombol kanan header 8 px.
// Tulis `lg:coarse:...` bila nilai coarse hanya untuk layar lebar, atau `max-lg:coarse:...` bila ponsel juga coarse.
const root = join(__dirname, '..', 'src')
const files = (d: string): string[] => readdirSync(d).flatMap((n) => {
  const p = join(d, n)
  return statSync(p).isDirectory() ? files(p) : /\.(tsx|ts)$/.test(n) ? [p] : []
})
const MAX = ['max-lg', 'max-md', 'max-sm', 'phone', 'short']

it('tidak ada properti yang diberi nilai berbeda oleh coarse: polos dan varian max-* pada satu daftar kelas', () => {
  const bad: string[] = []
  for (const f of files(root)) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      for (const str of line.match(/'[^']*'|"[^"]*"|`[^`]*`/g) ?? []) {
        // properti -> varian -> nilai; nilai sama di kedua varian tidak berbahaya
        const props = new Map<string, Map<string, string>>()
        for (const t of str.slice(1, -1).split(/\s+/)) {
          const m = /^(coarse|max-lg|max-md|max-sm|phone|short):(-?[a-z]+(?:-[a-z]+)?)-(.+)$/.exec(t)
          if (m) props.set(m[2], (props.get(m[2]) ?? new Map()).set(m[1], m[3]))
        }
        for (const [p, v] of props) {
          const c = v.get('coarse')
          if (c !== undefined && MAX.some((x) => v.has(x) && v.get(x) !== c)) bad.push(`${f.slice(root.length + 1)}:${i + 1} ${p}`)
        }
      }
    })
  }
  expect(bad).toEqual([])
})

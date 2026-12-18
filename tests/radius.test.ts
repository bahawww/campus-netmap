// dihapus di Fase 4, pengganti: tests/tailwind/designSystem.test.ts aturan 8 dan 14
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
// Penjaga aturan sudut (docs/ui-radius.md): hanya skala token, tanpa arbitrer dan tanpa bawaan Tailwind
// Token radius tema (@theme app/globals.css) + none/full
const SCALE = ['none', 'full', ...[...readFileSync('app/globals.css', 'utf8').matchAll(/^\s*--radius-([a-z0-9-]+):/gm)].map((m) => m[1])]
// Lembar bawah menempel ke tepi bawah layar: sudut atas saja (docs/ui-radius.md aturan 10, sama dengan src/ui/BottomSheet)
SCALE.push('t-card')
// Berkas yang sementara dikecualikan; harus kosong kecuali ada perbaikan yang sedang berjalan
const PENDING_OTHER_SLICES: string[] = []
// Pengecualian rounded-full di tombol (aturan 5): tombol di atas pil tinta ikut kapsul
const FULL_BUTTON_ALLOW = [/ON_INK_BTN/, /aria-label="(Tampilkan semua status|Tutup coverage WiFi|Hapus sorotan)"/]

const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f)
  return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx|css)$/.test(f) ? [p] : []
})
// src/ui/ (primitif Tailwind) dijaga tests/tailwind dengan token radius tema baru
const SRC = walk('src').filter((p) => !p.startsWith('src/ui/')).map((p) => [p, readFileSync(p, 'utf8')] as const)
const TOKEN = /(?<![\w-])rounded(?:-[\w[\]./%-]*)?(?!\w)/g
const isComment = (line: string) => /^\s*(\/\/|\/\*|\*)/.test(line)
const INTERACTIVE = /<(button|a|input|select)[\s>]|\b(buttonCls|iconButtonCls)\b/

// Daftar pelanggaran "file:baris kelas" untuk berkas yang diperiksa
function violations(kind: 'scale' | 'full', skipPending = true): string[] {
  return SRC.filter(([f]) => !skipPending || !PENDING_OTHER_SLICES.includes(f)).flatMap(([f, src]) => {
    const lines = src.split('\n')
    return lines.flatMap((line, i) => {
      if (isComment(line)) return []
      return [...line.matchAll(TOKEN)].flatMap(({ 0: cls, index = 0 }) => {
        // `rounded` tanpa sufiks dipakai sebagai nama fungsi/variabel (mis. const rounded = ...), bukan kelas
        if (cls === 'rounded' && /^\s*[=(:]/.test(line.slice(index + cls.length))) return []
        if (kind === 'scale') return cls.startsWith('rounded-') && SCALE.includes(cls.slice(8)) ? [] : [`${f}:${i + 1} ${cls}`]
        // Elemen non-interaktif (span/i/small/div) di baris yang sama bukan tombol meski ada <button> di atasnya
        if (cls !== 'rounded-full' || FULL_BUTTON_ALLOW.some((r) => r.test(line))) return []
        if (/<(i|span|small|div|img)[\s>]/.test(line) && !/<(button|a|input|select)[\s>]/.test(line)) return []
        const ctx = lines.slice(Math.max(0, i - 3), i + 1).join('\n')
        return INTERACTIVE.test(ctx) ? [`${f}:${i + 1} ${cls}`] : []
      })
    })
  })
}

describe('aturan sudut (docs/ui-radius.md)', () => {
  // Satu sistem radius: token app sekali di tokens.css; nama lama container/element/inner dipetakan ke skala yang sama
  it('radius: skala token B di tokens.css (chip 4, tile 12, ctl 12, card 16, pill 980); container/element/inner dipetakan ke token app', () => {
    const css = readFileSync('src/formwork/tokens.css', 'utf8')
    const defs = Object.fromEntries([...css.matchAll(/--radius-([a-z0-9]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]))
    expect(defs).toEqual({ chip: '4px', frame: 'var(--radius-card)', card: '16px', tile: '12px', ctl: '12px', pill: '980px', container: 'var(--radius-card)', element: 'var(--radius-ctl)', inner: 'calc(var(--radius-ctl) - 4px)' })
    // Nilai @theme app/globals.css (utilitas rounded-*) sama dengan skala tokens.css
    const globals = readFileSync('app/globals.css', 'utf8')
    for (const [name, px] of [['ctl', '12px'], ['tile', '12px'], ['card', '16px']]) expect(globals).toMatch(new RegExp(`--radius-${name}: ${px};`))
  })

  it('objek gaya: radius angka hanya 0/1/2 (garis dan titik kecil) atau 999 (kapsul); selebihnya pakai token', () => {
    const bad = SRC.flatMap(([f, src]) => [...src.matchAll(/borderRadius:\s*['"]?(\d+)/g)].filter((m) => !['0', '1', '2', '999'].includes(m[1])).map((m) => `${f} ${m[0]}`))
    expect(bad).toEqual([])
  })

  it('tidak ada rounded-[...] arbitrer, bawaan Tailwind (rounded, sm..3xl), atau varian sisi/sudut', () => {
    expect(violations('scale')).toEqual([])
  })

  it('rounded-full tidak dipakai di button/a/input/select (kecuali pengecualian)', () => {
    expect(violations('full')).toEqual([])
  })

  it('PENDING_OTHER_SLICES tidak basi: setiap entri masih punya pelanggaran', () => {
    const all = [...violations('scale', false), ...violations('full', false)]
    const stale = PENDING_OTHER_SLICES.filter((f) => !all.some((v) => v.startsWith(`${f}:`)))
    expect(stale).toEqual([])
  })
})

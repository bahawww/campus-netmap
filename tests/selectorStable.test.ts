import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// zustand v5: selector yang membuat array baru (filter/map/slice) tanpa useShallow memicu React #185 (loop render)
const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [] })

describe('selector store stabil', () => {
  it('tidak ada use*((s) => ...filter/map/slice(...)) tanpa useShallow', () => {
    const bad = files('src').flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l] as const))
      .filter(([, , l]) => /\buse[A-Z]\w*\(\(s\)\s*=>[^)]*\.(filter|map|slice|concat)\(/.test(l) && !/\.(join|length)\b|\.at\(|useShallow\(/.test(l))
      .map(([f, n]) => `${f}:${n}`)
    expect(bad).toEqual([])
  })
})

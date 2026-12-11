// Nama fitur di UI adalah "Anomali", tanpa kata "AI" (permintaan pemilik 2026-12-11)
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css|html)$/.test(n) ? [p] : [] })

describe('label Anomali', () => {
  it('tidak ada teks "Anomali AI" di src', () => {
    const hits = files(new URL('../src', import.meta.url).pathname).filter((f) => /anomali ai/i.test(readFileSync(f, 'utf8')))
    expect(hits).toEqual([])
  })
})

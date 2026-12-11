// Fitur deteksi ditulis "Anomali" di UI, tanpa kata "AI" (permintaan pemilik 2026-12-11)
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css|html)$/.test(n) ? [p] : [] })
const src = files(new URL('../src', import.meta.url).pathname).map((f) => ({ f, s: readFileSync(f, 'utf8') }))
// Baris kode tanpa komentar: hanya teks yang bisa tampil ke pengguna yang diperiksa
const code = (s: string) => s.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')

describe('label Anomali tanpa kata AI', () => {
  it('tidak ada teks "Anomali AI" di src', () => {
    expect(src.filter(({ s }) => /anomali ai/i.test(s)).map(({ f }) => f)).toEqual([])
  })
  it('tidak ada string UI yang memuat kata "AI"', () => {
    const hit = /['"`>][^'"`\n<]*\bAI\b[^'"`\n]*['"`<]/
    expect(src.filter(({ s }) => hit.test(code(s))).map(({ f }) => f)).toEqual([])
  })
})

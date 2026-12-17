import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Penjaga sementara untuk src/ui: hanya token tema netmap, tanpa nilai arbitrer atau palet bawaan Tailwind.
const dir = new URL('../../src/ui/', import.meta.url)
const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !f.includes('.check.'))

describe('src/ui memakai token saja', () => {
  it.each(files)('%s', (f) => {
    const src = readFileSync(new URL(f, dir), 'utf8')
    expect(src).not.toMatch(/\b[a-z-]+-\[[^\]]*\]/) // kelas arbitrer: w-[13px], bg-[#abc]
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/) // hex/rgb
    expect(src).not.toMatch(/\b(?:bg|text|border|ring|outline|fill|stroke)-(?:white|black|(?:gray|slate|zinc|neutral|stone|red|blue|green|yellow|orange)-\d)/)
    expect(src).not.toMatch(/\btext-(?:xs|sm|base|lg|xl)\b|\bfont-(?:semibold|bold|medium|normal)\b/)
  })
})

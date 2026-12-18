import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { deviceTypeLabel } from '../src/labels'

const src = readFileSync(new URL('../src/components/CommandPalette.tsx', import.meta.url), 'utf8')

// P14 Pencarian cepat (H27); P15 popover status (H28) sudah lewat F5
describe('P14: pencarian cepat', () => {
  it('H27: subjudul perangkat berisi jenis dan lokasi, bukan IP', () => {
    expect(deviceTypeLabel('ap')).toBe('Access point')
    expect(deviceTypeLabel('xyz')).toBe('Lainnya')
    expect(deviceTypeLabel(undefined)).toBe('Lainnya')
    expect(src).toContain("meta: [deviceTypeLabel(p.type), [bName, p.room].filter(Boolean).join(' / ')]")
    expect(src).not.toContain("'tanpa IP'")
  })
  it('H27: baris tanpa padding ganda supaya tinggi sekitar 44 sampai 52px', () => {
    expect(src).toContain("'flex min-h-9 w-full items-center gap-3'")
    expect(src).not.toMatch(/min-h-9 w-full items-center gap-3[^']*\bp[xy]?-\d/)
  })
  it('H28: popover tanpa istilah teknis Yjs atau dummy', () => {
    for (const f of ['../src/connectionState.ts', '../src/shell/Shell.tsx']) {
      const s = readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')
      expect(s).not.toMatch(/['"`][^'"`]*(Yjs|\(dummy\))[^'"`]*['"`]/)
    }
  })
  it('Shell memuat CommandPalette secara statis tanpa PaletteFallback dan tanpa menarik modul editor', () => {
    const shell = readFileSync(new URL('../src/shell/Shell.tsx', import.meta.url), 'utf8')
    expect(shell).toContain("import CommandPalette from '../components/CommandPalette'")
    expect(shell).not.toContain('PaletteFallback')
    expect(shell).not.toContain("import('../components/CommandPalette')")
    expect(src).not.toContain('../editorStore')
    expect(src).not.toContain('../editorActions')
    expect(src).not.toContain('../editorKeys')
  })
})

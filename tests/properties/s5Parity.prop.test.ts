// dihapus di Fase 4, pengganti: tidak ada, paritas StyleX-Tailwind hilang bersama StyleX
// Regresi gate Tailwind -> StyleX (S5): nilai yang ditulis "mirip" tapi beda hasil hitungnya dari kelas Tailwind aslinya.
// - rounded-full = calc(infinity * 1px), bukan 9999 (computed 3.35544e+07px vs 9999px)
// - items-start = align-items: flex-start, bukan 'start'
// - border-t border-(--warna): warna di keempat sisi, lebar hanya di satu sisi
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(import.meta.dirname, '../../src')
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })
// Hanya berkas irisan S5; irisan lain punya pemeriksaan sendiri
const MINE = ['shell/Shell.tsx', 'shell/BottomNav.tsx', 'shell/NotificationBell.tsx', 'components/CommandPalette.tsx', 'App.tsx', 'screens/Overview.tsx', 'screens/MapPanel.tsx', 'components/Insights.tsx', 'components/Leaderboard.tsx']
const files = walk(SRC).filter((f) => MINE.some((m) => f.endsWith(`/${m}`)) && f.includes('/src/'))

describe('paritas nilai StyleX vs Tailwind', () => {
  it('radius penuh memakai calc(infinity * 1px), bukan 9999', () => {
    const bad = files.filter((f) => /borderRadius: 9999\b/.test(readFileSync(f, 'utf8')))
    expect(bad).toEqual([])
  })

  it("alignItems tidak memakai 'start'/'end' (Tailwind items-start/end = flex-start/flex-end)", () => {
    const bad = files.filter((f) => /alignItems: '(start|end)'/.test(readFileSync(f, 'utf8')))
    expect(bad).toEqual([])
  })

  it('navbar bawah: warna garis atas di semua sisi (borderColor), bukan hanya borderTopColor', () => {
    const src = readFileSync(join(SRC, 'shell/BottomNav.tsx'), 'utf8')
    const nav = /<nav\b[^>]*className=\{?['"`]([^'"`]*)['"`]/.exec(src)?.[1] ?? ''
    expect(nav).toContain('border-hairline')
    expect(nav).not.toMatch(/border-t-/)
  })
})

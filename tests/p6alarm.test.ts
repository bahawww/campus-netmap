import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const sp = readFileSync(new URL('../src/screens/AlarmSplit.tsx', import.meta.url), 'utf8')
const pane = readFileSync(new URL('../src/components/SplitPane.tsx', import.meta.url), 'utf8')

// P6 Alarm (H8, H9, M3)
describe('P6: Alarm', () => {
  it('H9: penyebab utama merah, alarm terdampak kuning, dengan label teks Terdampak', () => {
    expect(sp).toContain("(a.parent ? 'warning' : 'error')")
    expect(sp).toContain("'Terdampak'")
  })
  it('H8: kanal Telegram sebagai ikon dengan tooltip dan teks pembaca layar, bukan "3× Telegram"', () => {
    expect(sp).not.toContain('× Telegram`')
    expect(sp).toContain('Dikirim ke Telegram ${a.escalations} kali')
    expect(sp).toMatch(/<Send aria-hidden="true"/)
  })
  it('M3: di bawah lg daftar tidak punya scroll sendiri (ikut scroll halaman)', () => {
    expect(pane).toMatch(/  scroll: \{[\s\S]*?overflowY: \{ default: null, \[bp\.lg\]: 'auto' \}[\s\S]*?overscrollBehavior: \{ default: null, \[bp\.lg\]: 'contain' \}/)
  })
})

import { readFileSync } from 'node:fs'
const sp = readFileSync(new URL('../src/screens/AlarmSplit.tsx', import.meta.url), 'utf8')
const pane = readFileSync(new URL('../src/components/SplitPane.tsx', import.meta.url), 'utf8')

// P6 Alarm (H8, H9, M3)
describe('P6: Alarm', () => {
  // Redesain 18 Des: dua tingkat (Kritis merah, Peringatan kuning); alarm terdampak digabung ke induk dengan cincin Terputus
  it('H9: titik penyebab mengikuti tingkat, alarm terdampak kuning dengan label teks Terdampak dan cincin Terputus', () => {
    expect(sp).toContain("if (a.parent) return 'warning'")
    expect(sp).toContain("levelOf(a) === 'kritis' ? 'error' : 'warning'")
    expect(sp).toContain("'Terdampak'")
    expect(sp).toContain('<DisconnectedRing')
  })
  it('H8: kanal Telegram sebagai ikon dengan tooltip dan teks pembaca layar, bukan "3× Telegram"', () => {
    expect(sp).not.toContain('× Telegram`')
    expect(sp).toContain('Dikirim ke Telegram ${a.escalations} kali')
    expect(sp).toMatch(/<Send aria-hidden="true"/)
  })
  it('M3: di bawah lg daftar tidak punya scroll sendiri (ikut scroll halaman)', () => {
    expect(pane).toMatch(/lg:overflow-y-auto lg:overscroll-contain/)
  })
})

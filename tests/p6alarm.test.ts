import { readFileSync } from 'node:fs'
const sp = readFileSync(new URL('../src/screens/AlarmSplit.tsx', import.meta.url), 'utf8')
const pane = readFileSync(new URL('../src/components/SplitPane.tsx', import.meta.url), 'utf8')

// P6 Alarm (H9, M3)
describe('P6: Alarm', () => {
  // Redesain 18 Des: dua tingkat (Kritis merah, Peringatan kuning); alarm terdampak digabung ke induk dengan cincin Terputus
  it('H9: titik penyebab mengikuti tingkat, alarm terdampak kuning dengan label teks Terdampak dan cincin Terputus', () => {
    expect(sp).toContain("if (a.parent) return 'warning'")
    expect(sp).toContain("levelOf(a) === 'kritis' ? 'error' : 'warning'")
    expect(sp).toContain("'Terdampak'")
    expect(sp).toContain('<DisconnectedRing')
  })
  it('tanpa fitur Telegram dan catatan tim di detail alarm', () => {
    expect(sp).not.toContain('Telegram')
    expect(sp).not.toContain('Tulis catatan untuk tim')
  })
  it('M3: di bawah lg daftar tidak punya scroll sendiri (ikut scroll halaman)', () => {
    expect(pane).toMatch(/lg:overflow-y-auto lg:overscroll-contain/)
  })
})

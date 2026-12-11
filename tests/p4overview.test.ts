import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const ov = readFileSync(new URL('../src/pages/Overview.tsx', import.meta.url), 'utf8')
const mp = readFileSync(new URL('../src/pages/MapPanel.tsx', import.meta.url), 'utf8')
const dummy = readFileSync(new URL('../server/metrics/dummy.ts', import.meta.url), 'utf8')

// P4 Ringkasan (H1-H3, L2, M6)
describe('P4: Ringkasan', () => {
  it('H2: arah trafik memakai segmented control Unduh/Unggah, bukan Masuk/Keluar', () => {
    expect(ov).toMatch(/SegmentedControlItem value="in" label="Unduh"/)
    expect(ov).toMatch(/SegmentedControlItem value="out" label="Unggah"/)
    expect(ov).not.toMatch(/'Masuk'|'Keluar'/)
  })
  it('H3: ambang 85% ditulis sekali dan tidak diulang di catatan tiap link', () => {
    expect(ov).toContain('LINK_WARN_PCT = 85')
    expect(dummy).not.toContain('Di atas ambang')
  })
  it('L2/H1: peta dan grafik memakai DataState; tidak ada banner error halaman', () => {
    expect(mp).toContain('<DataState')
    expect(mp).not.toContain('ErrorState')
    expect(ov).not.toContain('ErrorState')
  })
  it('M6: ikon ekspor di ponsel punya tooltip', () => {
    expect(ov).toMatch(/<Tooltip content="Ekspor laporan">/)
  })
})

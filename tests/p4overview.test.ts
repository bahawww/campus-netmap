import { readFileSync } from 'node:fs'
const ov = readFileSync(new URL('../src/screens/Overview.tsx', import.meta.url), 'utf8')
// Grafik trafik dan tekanan infrastruktur pindah dari Ringkasan ke Pemantauan (twin-ui-overhaul 2026-12-11)
const np = readFileSync(new URL('../src/screens/NetworkPressure.tsx', import.meta.url), 'utf8')
const mp = readFileSync(new URL('../src/screens/MapPanel.tsx', import.meta.url), 'utf8')
const dummy = readFileSync(new URL('../server/metrics/dummy.ts', import.meta.url), 'utf8')

// P4 Ringkasan (H1-H3, L2, M6)
describe('P4: Ringkasan', () => {
  it('H2: arah trafik memakai segmented control Unduh/Unggah, bukan Masuk/Keluar', () => {
    expect(np).toMatch(/SegmentedControlItem value="in" label="Unduh"/)
    expect(np).toMatch(/SegmentedControlItem value="out" label="Unggah"/)
    expect(np).not.toMatch(/'Masuk'|'Keluar'/)
  })
  it('H3: ambang 85% ditulis sekali dan tidak diulang di catatan tiap link', () => {
    expect(np).toContain('LINK_WARN_PCT = 85')
    expect(dummy).not.toContain('Di atas ambang')
  })
  it('L2/H1: peta dan grafik memakai DataState; tidak ada banner error halaman', () => {
    expect(mp).toContain('<DataState')
    expect(mp).not.toContain('ErrorState')
    expect(ov).not.toContain('ErrorState')
    expect(np).toContain('<DataState')
    expect(np).not.toContain('ErrorState')
  })
  it('Ringkasan berfokus ke digital twin: tanpa grafik trafik, rentang waktu, atau ekspor; semua itu di Pemantauan', () => {
    for (const s of ['ThroughputCard', 'InfraPressureCard', 'RangeControl', '/laporan#ekspor']) expect(ov, s).not.toContain(s)
    const mon = readFileSync(new URL('../src/screens/Monitoring.tsx', import.meta.url), 'utf8')
    expect(mon).toContain('<TrafficSection />')
  })
  it('Ringkasan mengambil ringkasan jam saja; Pemantauan tetap memakai /api/nms lengkap', () => {
    expect(ov).toContain('loadNmsHours')
    expect(ov).not.toMatch(/\bloadNms\(/)
    const mon = readFileSync(new URL('../src/screens/Monitoring.tsx', import.meta.url), 'utf8')
    expect(mon).toContain('loadNms()')
    expect(mon).not.toContain('loadNmsHours')
    const live = readFileSync(new URL('../src/live.ts', import.meta.url), 'utf8')
    expect(live).toContain("/api/nms?hours=1")
    expect(live).toContain("fetch('/api/nms')")
  })
})

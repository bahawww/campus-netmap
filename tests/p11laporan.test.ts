import { readFileSync } from 'node:fs'
import { slaLevel, SLA_LEVEL } from '../src/slaLevel'

const src = readFileSync(new URL('../src/screens/Laporan.tsx', import.meta.url), 'utf8')

// P11 Laporan (H19, H20, H22); H21 backend ada di tests/sla.test.ts
describe('P11: Laporan', () => {
  it('H20: status tiga tingkat dengan warna berbeda', () => {
    expect(slaLevel(null, 99.5)).toBeNull()
    expect(slaLevel(99.5, 99.5)).toBe('ok')
    expect(slaLevel(99.0, 99.5)).toBe('warn')
    expect(slaLevel(98.5, 99.5)).toBe('warn')
    expect(slaLevel(98.49, 99.5)).toBe('crit')
    expect(slaLevel(32.88, 99.5)).toBe('crit')
    // Aturan berubah: satu kosakata status (Normal/Peringatan/Kritis), sama dengan Pemantauan
    expect(SLA_LEVEL.ok.label).toBe('Normal')
    expect(SLA_LEVEL.warn.label).toBe('Peringatan')
    expect(SLA_LEVEL.crit.label).toBe('Kritis')
    expect(new Set(Object.values(SLA_LEVEL).map((l) => l.dot)).size).toBe(3)
    expect(src).not.toContain('label="Di bawah target"')
  })
  it('H19: subjudul = cakupan, periode, dan target; ringkasan target ada di KPI', () => {
    // Hi-fi 18 Des: "SLA jaringan kampus · 19 Nov sampai 18 Des 2026 · target uptime 99,5%"; KPI "Di bawah target" (n dari m gedung)
    expect(src).toContain("'SLA jaringan kampus'")
    expect(src).toContain('target uptime {pct(rep.target, 1)}')
    expect(src).not.toContain('· ${below} gedung')
    expect(src).toMatch(/label[=:] ?['"]Di bawah target['"]/) // KPI lewat KpiTiles bersama (objek item, bukan prop JSX)
  })
  it('H22: unduhan hanya di Pusat ekspor; kepala hanya Cetak laporan dan Kirim terjadwal', () => {
    expect(src.match(/label="Ekspor CSV"/g)).toBeNull()
    // Mockup 1440: SLA per gedung di Pusat ekspor = CSV + Excel; cetak hanya lewat tombol kepala
    expect(src).toContain("key: 'sla-csv'")
    expect(src).toContain("key: 'sla-xlsx'")
    expect(src).not.toContain("key: 'print'")
    expect(src).toContain("runExport('print'")
    expect(src).toContain('label="Cetak laporan"')
    expect(src).toContain('onClick={doPrint}')
    expect(src).toContain('label="Kirim terjadwal"')
  })
})

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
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
  it('H19: subjudul halaman tetap, ringkasan target ada di KPI', () => {
    // Laporan E: target ikut disebut di subjudul (permintaan desain), KPI "Gedung di bawah target" menggantikan "Memenuhi target"
    expect(src).toContain('SLA, uptime, dan ekspor dokumen jaringan kampus.${rep ? ` Target uptime')
    expect(src).not.toContain('· ${below} gedung')
    expect(src).toMatch(/label[=:] ?['"]Gedung di bawah target['"]/) // KPI lewat KpiTiles bersama (objek item, bukan prop JSX)
  })
  it('H22: tombol ekspor hanya di Pusat ekspor', () => {
    expect(src.match(/label="Ekspor CSV"/g)).toBeNull()
    expect(src).toContain('label="Ke pusat ekspor"')
    expect(src).toContain("key: 'sla-csv'")
    expect(src).toContain("key: 'print'")
  })
})

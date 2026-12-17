// dihapus di Fase 4, pengganti: tests/tailwind/designSystem.test.ts aturan 9
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const src = (p: string) => readFileSync(new URL(`../src/screens/${p}`, import.meta.url), 'utf8')

// P3 (L8/H15/H19): setiap halaman punya satu h1, termasuk tampilan utama digital twin dan detail perangkat yang dibuka langsung.
describe('P3: satu h1 per halaman', () => {
  it('digital twin punya h1 di tampilan utama, bukan hanya saat memuat/gagal', () => {
    const s = src('DigitalTwin.tsx')
    expect(s.match(/<h1 \{\.\.\.stylex\.props\(u\.srOnly\)\}>Digital twin jaringan kampus<\/h1>/g)?.length ?? 0).toBeGreaterThanOrEqual(4)
  })
  it('detail perangkat (rute /perangkat/:id) memakai h1, pita daftar turun ke h2 saat detail terbuka', () => {
    expect(src('DeviceDetail.tsx')).not.toMatch(/as="h2"/)
    expect(src('Devices.tsx')).toMatch(/as=\{id \? 'h2' : 'h1'\}/)
  })
})

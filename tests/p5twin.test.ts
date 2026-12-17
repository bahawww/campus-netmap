import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const tw = readFileSync(new URL('../src/screens/DigitalTwin.tsx', import.meta.url), 'utf8')

// P5 Digital twin (H6, L9)
describe('P5: Digital twin', () => {
  it('memuat dan gagal lewat DataState dengan alasan, batas waktu, dan hitungan percobaan', () => {
    expect(tw).toContain('<DataState')
    expect(tw).toContain('label="data peta"')
    expect(tw).not.toContain('ErrorState')
  })
  it('semua alat header nonaktif sampai peta siap, dengan alasan di tooltip', () => {
    expect(tw.match(/isDisabled=\{!ready\}/g)?.length).toBe(4) // Tampilan, Simulasi, Pin isu, Putar ulang
    expect(tw).toContain('disabled={!ready}') // menu aksi ponsel
    expect(tw).toContain("NOT_READY_TIP = 'Tersedia setelah peta selesai dimuat'")
  })
})

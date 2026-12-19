import { readFileSync } from 'node:fs'
const tw = readFileSync(new URL('../src/screens/DigitalTwin.tsx', import.meta.url), 'utf8')

// P5 Digital twin (H6, L9)
describe('P5: Digital twin', () => {
  it('memuat dan gagal lewat DataState dengan alasan, batas waktu, dan hitungan percobaan', () => {
    expect(tw).toContain('<DataState')
    expect(tw).toContain('label="data peta"')
    expect(tw).not.toContain('ErrorState')
  })
  it('semua alat header nonaktif sampai peta siap, dengan alasan di tooltip', () => {
    expect(tw.match(/isDisabled=\{!ready\}/g)?.length).toBe(2) // Tampilan (Peta/Topologi), Edit peta di bilah atas
    expect(tw.match(/\sdisabled=\{!ready\}/g)?.length).toBe(2) // menu aksi peta (Pin isu, Putar ulang, Simulasi) dan sakelar tampilan ponsel
    expect(tw).toContain("NOT_READY_TIP = 'Tersedia setelah peta selesai dimuat'")
  })
})

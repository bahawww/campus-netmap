import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const an = readFileSync(new URL('../src/pages/Anomalies.tsx', import.meta.url), 'utf8')

// P7 Anomali AI (H11, H13)
describe('P7: Anomali AI', () => {
  it('H11: istilah model pindah ke tooltip, subjudul memakai bahasa sehari-hari', () => {
    expect(an).toContain('Perangkat yang perilakunya menyimpang dari kebiasaan')
    expect(an).not.toMatch(/subtitle=\{`Deteksi perilaku menyimpang per perangkat berbasis model isolation forest/)
    expect(an).toContain('<Tooltip content={MODEL_HINT}>')
  })
  it('H11: judul baris menyebut perangkat', () => {
    expect(an).toContain('title={`${a.title} di ${a.deviceName}`}')
    expect(an).toContain('title={`${x.title} di ${x.deviceName}`}')
  })
  it('H13: titik status di sebelah teks yang sama disembunyikan dari pembaca layar', () => {
    expect(an.match(/<span aria-hidden="true" className="inline-flex"><StatusDot/g)?.length).toBe(4)
  })
})

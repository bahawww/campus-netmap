import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Kunci perbaikan "chrome dan konten menyatu" (16 Des 2026): cacat yang dikeluhkan pemilik tidak boleh kembali
const read = (f: string) => readFileSync(f, 'utf8')
// Isi satu kunci stylex.create: dari `  key: ` sampai kunci berikutnya di indentasi yang sama
const block = (src: string, key: string) => {
  const i = src.indexOf(`\n  ${key}: `)
  expect(i, `${key} ada`).toBeGreaterThan(-1)
  const rest = src.slice(i + 1)
  const next = rest.slice(1).search(/\n {2}(\/\/|[a-zA-Z]+: )/)
  return next < 0 ? rest : rest.slice(0, next + 1)
}

describe('shell menyatu', () => {
  it('main tidak membulat di pojok kiri atas (dua tepi dengan garis sidebar)', () => {
    expect(read('src/index.css')).not.toMatch(/\[role='main'\]\s*\{[^}]*border-start-start-radius/)
  })
  it('pita SplitPane memakai permukaan panel, bukan latar halaman (pita dua warna)', () => {
    expect(read('src/components/SplitPane.tsx')).toMatch(/nm-band-tabs[^'"]*\bbg-split\b/)
  })
  it('bilah alat halaman penuh tidak berwarna latar halaman (pita hitam di twin)', () => {
    const row = /data-toprow className=\{cn\([^\n]*\)\}/.exec(read('src/shell/Shell.tsx'))?.[0] ?? ''
    expect(row).toContain('bg-bar')
    expect(row).not.toMatch(/\bbg-bg\b/)
  })
  it('avatar tanpa cincin aksen', () => {
    expect(read('src/shell/Shell.tsx')).not.toMatch(/0 0 0 2px var\(--color-accent\)/)
  })
  it('item sidebar melepas fokus setelah klik pointer (cincin di item aktif saat menekan j/k)', () => {
    const s = read('src/shell/Shell.tsx')
    expect(s).toMatch(/e\.detail > 0\) \(e\.currentTarget as HTMLElement\)\.blur\(\)/)
    const nav = s.slice(s.indexOf('function NavSections'), s.indexOf('function BrandToggle'))
    expect(nav).not.toMatch(/onClick=\{spa\}/)
  })
  it('twin tanpa bilah alat di atas peta: alat melayang di peta, bukan actions Shell', () => {
    const tw = read('src/screens/DigitalTwin.tsx')
    expect(tw.slice(tw.indexOf('export default function DigitalTwin'), tw.indexOf('function TwinBody'))).not.toMatch(/\bactions=/)
    expect(tw).toMatch(/cn\('nm-map-tools'/)
  })
  it('buka/tutup panel twin tidak menggeser peta; tombol Panel sebaris dengan pil judul', () => {
    expect(read('src/components/MapView.tsx')).toMatch(/m\.unproject\(\[\(padLeft \+ el\.clientWidth - padRight\) \/ 2/)
    const tw = read('src/screens/DigitalTwin.tsx')
    expect(tw).toMatch(/data-twin="panel-open" className=\{cn\('nm-map-tools', '(?:relative )?inline-flex pointer-events-auto/)
    expect(tw).not.toMatch(/data-twin="panel-open" className=\{cn\('nm-map-tools', '[^']*absolute/)
    expect(tw).not.toMatch(/pillBoxCenter/)
  })
  it('area peta berubah ukuran (lembar editor ponsel) tidak menggeser isi peta', () => {
    expect(read('src/components/MapView.tsx')).toMatch(/m\.panBy\(\[dw \/ 2, dh \/ 2\], \{ duration: 0 \}\)/)
  })
})

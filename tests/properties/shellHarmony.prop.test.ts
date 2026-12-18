import { readFileSync } from 'node:fs'
// Kunci perbaikan "chrome dan konten menyatu" (16 Des 2026): cacat yang dikeluhkan pemilik tidak boleh kembali
const read = (f: string) => readFileSync(f, 'utf8')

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
  it('twin varian bilah atas: Peta/Topologi, Edit peta, dan aksi peta lewat actions Shell (desktop), alat ponsel tetap melayang', () => {
    const tw = read('src/screens/DigitalTwin.tsx')
    expect(tw.slice(tw.indexOf('export default function DigitalTwin'), tw.indexOf('function TwinBody'))).toMatch(/\bactions=\{phone \|\| narrow \? undefined : <TwinTopActions \/>\}/)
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

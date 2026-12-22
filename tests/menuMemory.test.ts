import { forgetMenus, menuHref, registerTwinSnapshot, rememberView, savedScroll } from '../src/menuMemory'

describe('menuMemory: kembali lewat menu = tampilan terakhir', () => {
  beforeEach(forgetMenus)

  it('Laporan 7 hari bertahan; Pemantauan tidak membuka Laporan', () => {
    rememberView('/laporan', '?hari=7', 420)
    expect(menuHref('/laporan')).toBe('/laporan?hari=7')
    expect(savedScroll('/laporan')).toBe(420)
    expect(menuHref('/pemantauan', true)).toBe('/pemantauan')
  })

  it('kembali ke bawaan juga diingat; alamat dengan query eksplisit menang', () => {
    rememberView('/laporan', '?hari=7', 0)
    rememberView('/laporan', '', 0)
    expect(menuHref('/laporan')).toBe('/laporan')
    rememberView('/laporan', '?hari=7', 0)
    expect(menuHref('/laporan#ekspor')).toBe('/laporan#ekspor')
  })

  it('param sekali pakai tidak dipulihkan; detail mencatat filter daftar tanpa menimpa gulirnya', () => {
    rememberView('/perangkat', '?status=down&form=baru', 300)
    expect(menuHref('/perangkat')).toBe('/perangkat?status=down')
    rememberView('/perangkat/ap-1', '?status=down&tab=port', 0)
    expect(menuHref('/perangkat')).toBe('/perangkat?status=down')
    expect(savedScroll('/perangkat')).toBe(300)
  })

  it('Digital twin memakai potret peta; item sidebar tidak ikut membawa Topologi', () => {
    const off = registerTwinSnapshot(() => '?view=topologi&b=sb&z=18')
    rememberView('/digital-twin', '?node=x', 0)
    off()
    expect(menuHref('/digital-twin', true)).toBe('/digital-twin?view=topologi&b=sb&z=18')
    expect(menuHref('/digital-twin')).toBe('/digital-twin?b=sb&z=18')
  })
})

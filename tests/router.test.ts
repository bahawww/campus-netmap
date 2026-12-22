import { isMapMorph, motionFor, readQueryParam, reportPath, shouldTransition, userPath, writeQueryParam } from '../src/router'

describe('query string helpers (useQueryState)', () => {
  it('readQueryParam membaca nilai valid dan mengembalikan default saat kosong atau tidak valid', () => {
    expect(readQueryParam('', 'hari', '7', ['7', '30'] as const)).toBe('7')
    expect(readQueryParam('?hari=30', 'hari', '7', ['7', '30'] as const)).toBe('30')
    expect(readQueryParam('?hari=90', 'hari', '7', ['7', '30'] as const)).toBe('7')
    expect(readQueryParam('?hari=', 'hari', '7', ['7', '30'] as const)).toBe('7')
    expect(readQueryParam('?view=topologi&node=sw-1', 'view', 'peta', ['peta', 'topologi'] as const)).toBe('topologi')
    expect(readQueryParam('?q=core', 'q', '')).toBe('core')
  })

  it('writeQueryParam menulis param non-default dan menghapus param saat kembali ke default', () => {
    expect(writeQueryParam('', 'hari', '30', '7')).toBe('?hari=30')
    expect(writeQueryParam('?hari=30', 'hari', '7', '7')).toBe('')
    expect(writeQueryParam('?hari=30', 'hari', '', '7')).toBe('')
  })

  it('writeQueryParam mempertahankan parameter URL lain (mis. ?node= saat ganti ?view=)', () => {
    expect(writeQueryParam('?node=sw-1&b=gd-a', 'view', 'topologi', 'peta')).toBe('?node=sw-1&b=gd-a&view=topologi')
    expect(writeQueryParam('?node=sw-1&view=topologi&b=gd-a', 'view', 'peta', 'peta')).toBe('?node=sw-1&b=gd-a')
    expect(writeQueryParam('?view=topologi', 'view', 'peta', 'peta')).toBe('')
  })
})

describe('jalur seleksi panel terbelah', () => {
  it('titik ditulis %2E supaya server statis tidak menganggapnya ekstensi berkas (404), dan tetap kembali utuh saat didekode', () => {
    expect(userPath('rina.prasetyo')).toBe('/akses/rina%2Eprasetyo')
    expect(decodeURIComponent(userPath('rina.prasetyo').split('/')[2])).toBe('rina.prasetyo')
    expect(reportPath('gedung a/b')).toBe('/laporan/gedung%20a%2Fb')
    expect(reportPath('kampus')).toBe('/laporan/kampus')
  })
})

describe('pudar halaman (M1): hanya saat segmen pertama berganti', () => {
  it('ganti segmen memudar; detail di segmen yang sama, query saja, dan replace (J/K) tidak', () => {
    expect(shouldTransition('/', '/alarm')).toBe(true)
    expect(shouldTransition('/alarm/218', '/laporan')).toBe(true)
    expect(shouldTransition('/perangkat/AP-1', '/digital-twin?node=AP-1')).toBe(true)
    expect(shouldTransition('/alarm', '/alarm/218')).toBe(false)
    expect(shouldTransition('/alarm/218', '/alarm/219')).toBe(false)
    expect(shouldTransition('/alarm', '/alarm?tab=riwayat')).toBe(false)
    expect(shouldTransition('/laporan', '/laporan#ekspor')).toBe(false)
    expect(shouldTransition('/alarm/218', '/alarm/219', { replace: true })).toBe(false)
    expect(shouldTransition('/alarm', '/laporan', { replace: true })).toBe(false)
  })

  it('opsi transition eksplisit tetap menang (morf peta netmap-map, atau dimatikan)', () => {
    expect(shouldTransition('/perangkat/AP-1', '/perangkat/AP-2', { transition: true })).toBe(true)
    expect(shouldTransition('/', '/alarm', { transition: false })).toBe(false)
  })
})

describe('isMapMorph: View Transitions hanya untuk morf peta ke/dari digital twin', () => {
  it('Ringkasan atau detail perangkat <-> digital twin: morf', () => {
    expect(isMapMorph('/', '/digital-twin')).toBe(true)
    expect(isMapMorph('/perangkat/AP-1', '/digital-twin?node=AP-1')).toBe(true)
    expect(isMapMorph('/digital-twin', '/alarm')).toBe(true)
  })
  it('halaman lain: pudar masuk biasa', () => {
    expect(isMapMorph('/', '/alarm')).toBe(false)
    expect(isMapMorph('/alarm', '/perangkat')).toBe(false)
  })
})

describe('motionFor: jenis gerak per navigasi', () => {
  it('antar menu = page, ke/dari twin = morph', () => {
    expect(motionFor('/', '/alarm')).toBe('page')
    expect(motionFor('/perangkat/AP-1', '/digital-twin?node=AP-1', { transition: true })).toBe('morph')
  })
  it('buka dan tutup detail bergerak; pindah antar detail, replace, dan query tidak', () => {
    expect(motionFor('/perangkat', '/perangkat/AP-1')).toBe('detail-open')
    expect(motionFor('/perangkat/AP-1', '/perangkat?q=ap')).toBe('detail-close')
    expect(motionFor('/perangkat/AP-1', '/perangkat/AP-2')).toBeNull()
    expect(motionFor('/perangkat/AP-1', '/perangkat/AP-2', { transition: true })).toBeNull()
    expect(motionFor('/perangkat', '/perangkat/AP-1', { replace: true })).toBeNull()
    expect(motionFor('/alarm', '/alarm?tab=riwayat')).toBeNull()
  })
})

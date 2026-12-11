import { describe, expect, it } from 'vitest'
import { alarmKindLabel, deviceLabel, pageLabel, personName, statusLabel } from '../src/labels'

describe('peta label (F3)', () => {
  it('status dan jenis alarm mentah jadi bahasa pengguna', () => {
    expect(statusLabel('down')).toBe('Mati')
    expect(statusLabel('up')).toBe('Normal')
    expect(statusLabel('none')).toBe('Tidak diketahui')
    expect(statusLabel(undefined)).toBe('Tidak diketahui')
    expect(alarmKindLabel('down')).toBe('Mati')
    expect(alarmKindLabel('high_cpu')).toBe('High cpu')
  })
  it('path jadi nama halaman, termasuk subhalaman', () => {
    expect(pageLabel('/')).toBe('Ringkasan')
    expect(pageLabel('/digital-twin')).toBe('Digital twin')
    expect(pageLabel('/perangkat/RT-3')).toBe('Perangkat')
    expect(pageLabel('/alarm/344?tab=aktif')).toBe('Alarm')
    expect(pageLabel('/tidak-ada')).toBeNull()
  })
  it('handle akun jadi nama tampilan, nama orang tetap', () => {
    expect(personName('admin-noc')).toBe('Admin NOC')
    expect(personName('Rizky (NOC)')).toBe('Rizky (NOC)')
    expect(personName('bahar')).toBe('Bahar')
    expect(personName(undefined)).toBe('')
  })
  it('ID perangkat jadi nama perangkat', () => {
    const devs = [{ properties: { id: 'RT-3', name: 'Router 3' } }]
    expect(deviceLabel('RT-3', devs)).toBe('Router 3')
    expect(deviceLabel('X-1', devs)).toBe('X-1')
  })
})

import { describe, expect, it } from 'vitest'
import { dateTime, num, pct, relTime, time, unit } from '../src/format'

const THIN = ' '

describe('format helper (id-ID)', () => {
  it('angka: koma desimal, titik ribuan, digit tetap', () => {
    expect(num(12.5, 1)).toBe('12,5')
    expect(num(1234567)).toBe('1.234.567')
    expect(num(3, 2)).toBe('3,00')
  })
  it('persen memakai thin space dan input sudah dalam persen', () => {
    expect(pct(99.94)).toBe(`99,9${THIN}%`)
    expect(pct(100, 0)).toBe(`100${THIN}%`)
  })
  it('satuan memakai thin space', () => {
    expect(unit(12.5, 'Mbps', 1)).toBe(`12,5${THIN}Mbps`)
    expect(unit(24, 'ms')).toBe(`24${THIN}ms`)
  })
  it('waktu relatif memakai Intl.RelativeTimeFormat numeric auto', () => {
    const now = Date.UTC(2026, 11, 2, 12)
    expect(relTime(now, now)).toBe('sekarang')
    expect(relTime(now - 5 * 60_000, now)).toBe('5 menit yang lalu')
    expect(relTime(now - 2 * 3600_000, now)).toBe('2 jam yang lalu')
    expect(relTime(now - 86400_000, now)).toBe('kemarin')
  })
  it('tanggal dan jam absolut 24 jam', () => {
    const t = Date.UTC(2026, 11, 2, 7, 5)
    expect(time(t)).toMatch(/^\d{2}[.:]\d{2}$/)
    expect(dateTime(t, { day: 'numeric', month: 'short' })).toMatch(/2 Des/)
  })
})

import { describe, expect, it } from 'vitest'
import { dateTime, formatDuration, formatDurationMin, num, pct, relTime, time, unit } from '../src/format'

const THIN = ' '

describe('format helper (id-ID)', () => {
  it('angka: koma desimal, titik ribuan, digit tetap', () => {
    expect(num(12.5, 1)).toBe('12,5')
    expect(num(1234567)).toBe('1.234.567')
    expect(num(3, 2)).toBe('3,00')
  })
  it('persen menempel ke angka (tanpa spasi) dan input sudah dalam persen', () => {
    expect(pct(99.94)).toBe('99,9%')
    expect(pct(100, 0)).toBe('100%')
    expect(pct(32.88, 2)).toBe('32,88%')
  })
  it('durasi dalam kata lengkap, dua satuan terbesar', () => {
    expect(formatDuration(0)).toBe('0 menit')
    expect(formatDuration(20_000)).toBe('< 1 menit')
    expect(formatDuration(45 * 60_000)).toBe('45 menit')
    expect(formatDuration(3 * 3_600_000)).toBe('3 jam')
    expect(formatDuration(125 * 60_000)).toBe('2 jam 5 menit')
    expect(formatDuration((5 * 24 + 21) * 3_600_000)).toBe('5 hari 21 jam')
    expect(formatDuration(2 * 86_400_000)).toBe('2 hari')
    expect(formatDurationMin(1446)).toBe('1 hari')
    expect(formatDurationMin(1506)).toBe('1 hari 1 jam')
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

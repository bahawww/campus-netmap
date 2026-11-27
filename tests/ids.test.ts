import { describe, expect, it } from 'vitest'
import { deviceId, freeIp } from '../src/dataUtil'

describe('IP & ID perangkat baru', () => {
  it('IP: host bebas pertama, tidak bentrok setelah hapus + tambah', () => {
    const used = new Set(['10.0.1.10', '10.0.1.12']) // .11 baru dihapus
    expect(freeIp(used, 0)).toBe('10.0.1.11')
    expect(freeIp(used, 0)).toBe('10.0.1.13')
    expect(freeIp(used, 1)).toBe('10.0.2.10')
  })
  it('ID: beda tiap panggilan, berawalan prefix-nomor', () => {
    const ids = new Set(Array.from({ length: 50 }, () => deviceId('SW', 3)))
    expect(ids.size).toBeGreaterThan(45)
    expect([...ids].every((i) => /^SW-3-[a-z0-9]+$/.test(i))).toBe(true)
  })
})

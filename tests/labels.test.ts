import { describe, expect, it } from 'vitest'
import { alarmKindLabel } from '../src/labels'

describe('peta label (F3)', () => {
  it('jenis alarm mentah jadi bahasa pengguna', () => {
    expect(alarmKindLabel('down')).toBe('Mati')
    expect(alarmKindLabel('high_cpu')).toBe('High cpu')
  })
})

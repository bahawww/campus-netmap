import { describe, expect, it } from 'vitest'
import { effStatus, type LiveState } from '../src/live'

const L = (status: 'up' | 'down'): LiveState => ({ status, since: 1, last: 2 })
const dev = (o: { id?: string; status?: 'up' | 'down'; sim?: boolean } = {}) => ({ id: 'd1', status: 'up' as const, ...o })

describe('effStatus: satu model up | down | none', () => {
  it('live up/down dipakai apa adanya, mengabaikan status statis', () => {
    expect(effStatus(dev({ status: 'down' }), { d1: L('up') })).toBe('up')
    expect(effStatus(dev({ status: 'up' }), { d1: L('down') })).toBe('down')
  })
  it('tanpa data live = none, bukan status statis (default statis "up" tidak boleh bocor)', () => {
    expect(effStatus(dev(), {})).toBe('none')
    expect(effStatus(dev({ status: 'down' }), { lain: L('up') })).toBe('none')
  })
  it('sim memakai status manual walau ada data live', () => {
    expect(effStatus(dev({ sim: true, status: 'down' }), { d1: L('up') })).toBe('down')
    expect(effStatus(dev({ sim: true, status: 'up' }), {})).toBe('up')
  })
  it('ping dimatikan (live kosong): semua none kecuali sim', () => {
    expect(effStatus(dev(), {})).toBe('none')
    expect(effStatus(dev({ sim: true, status: 'down' }), {})).toBe('down')
  })
})

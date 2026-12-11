import { describe, expect, it } from 'vitest'
import type { Alarm } from '../src/alarms'
import { alarmStatusTone, anomalyStateLabel, dur, orderAlarms, sevDot, sevLabel } from '../src/alarmView'

const mk = (id: number, o: Partial<Alarm> = {}): Alarm => ({
  id, device: `d${id}`, name: `Perangkat ${id}`, kind: 'down', opened: id * 1000, state: 'open',
  ack_by: null, ack_at: null, resolved_at: null, note: null, suppressed: 0, parent: null, escalations: 0, ...o,
})

describe('orderAlarms', () => {
  it('akar berurutan menurut prioritas, anak langsung mengikuti induknya', () => {
    const rows = [
      mk(1, { state: 'ack' }),
      mk(2),
      mk(3, { parent: 2 }),
      mk(4, { escalations: 2 }),
      mk(5, { suppressed: 1 }),
      mk(6, { state: 'resolved' }),
    ]
    const out = orderAlarms(rows).map((r) => `${r.alarm.id}${r.child ? 'c' : ''}`)
    // 4 eskalasi, 2 punya dampak (+anak 3), lalu ditangani 1, diredam 5, selesai 6
    expect(out).toEqual(['4', '2', '3c', '1', '5', '6'])
  })

  it('anak yang induknya tersaring keluar tampil sebagai akar (tidak hilang)', () => {
    const out = orderAlarms([mk(3, { parent: 99 })])
    expect(out).toEqual([{ alarm: mk(3, { parent: 99 }), child: false }])
  })

  it('urutan sama prioritas: yang terbaru dibuka lebih dulu', () => {
    const out = orderAlarms([mk(1), mk(2)]).map((r) => r.alarm.id)
    expect(out).toEqual([2, 1])
  })
})

describe('alarmStatusTone & dur', () => {
  it('diredam menang atas state, resolved tampil Selesai', () => {
    expect(alarmStatusTone(mk(1, { suppressed: 1 })).label).toBe('Diredam')
    expect(alarmStatusTone(mk(1, { suppressed: 1, state: 'resolved' })).label).toBe('Selesai')
    expect(alarmStatusTone(mk(1)).label).toBe('Terbuka')
    expect(alarmStatusTone(mk(1, { state: 'ack' })).label).toBe('Ditangani')
  })

  it('dur: menit, jam, hari', () => {
    expect(dur(5 * 60_000)).toBe('5 menit')
    expect(dur(90 * 60_000)).toBe('1 jam 30 menit')
    expect(dur(26 * 3_600_000)).toBe('1 hari 2 jam')
    expect(dur(-5)).toBe('0 menit')
  })
})

describe('anomali: titik dan label tenang (S5)', () => {
  it('hanya anomali kritis yang aktif merah; sisanya tidak', () => {
    expect(sevDot('critical')).toBe('error')
    expect(sevDot('warning')).toBe('warning')
    expect(sevLabel('critical')).toBe('Kritis')
    expect(anomalyStateLabel('ditangani')).toBe('Ditangani')
    expect(anomalyStateLabel('ditutup')).toBe('Ditutup')
  })
})

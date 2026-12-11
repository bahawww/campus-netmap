import { describe, expect, it } from 'vitest'
import { CONNECTION, connectionState, type ConnectionInput } from '../src/connectionState'

const base: ConnectionInput = { summaryKnown: true, dummy: false, metricsError: false, liveEnabled: true, liveOk: true, liveStale: false, collab: 'online', waited: true }

describe('connectionState (F5)', () => {
  it('sehat dan data asli: Live', () => {
    expect(connectionState(base)).toMatchObject({ key: 'live', label: 'Live', tone: 'success' })
  })
  it('sumber dummy: Data contoh dengan penjelasan', () => {
    const s = connectionState({ ...base, dummy: true })
    expect(s.label).toBe('Data contoh')
    expect(s.description).toBe('Data contoh, tidak dari perangkat asli')
  })
  it('ping basi: Tertunda, bukan Data basi', () => {
    expect(connectionState({ ...base, liveStale: true }).label).toBe('Tertunda')
  })
  it('ping basi tapi saklar ping mati: tidak Tertunda', () => {
    expect(connectionState({ ...base, liveStale: true, liveEnabled: false }).key).toBe('live')
  })
  it('galat metrik, ping putus, atau sinkron tim putus: Offline', () => {
    expect(connectionState({ ...base, metricsError: true }).key).toBe('offline')
    expect(connectionState({ ...base, liveOk: false }).key).toBe('offline')
    expect(connectionState({ ...base, collab: 'offline' }).key).toBe('offline')
  })
  it('sumber belum diketahui: Memeriksa, lalu jatuh ke Live setelah batas tunggu', () => {
    expect(connectionState({ ...base, summaryKnown: false, waited: false }).label).toBe('Memeriksa')
    expect(connectionState({ ...base, summaryKnown: false, waited: true }).label).toBe('Live')
  })
  it('offline mengalahkan Memeriksa', () => {
    expect(connectionState({ ...base, summaryKnown: false, waited: false, metricsError: true }).key).toBe('offline')
  })
})

describe('M6: label pendek status untuk ponsel', () => {
  it('label pendek selalu bagian dari label penuh (nama aksesibel memuat teks terlihat)', () => {
    for (const c of Object.values(CONNECTION)) expect(c.label.toLowerCase()).toContain(c.short.toLowerCase())
    expect(CONNECTION.demo.short).toBe('Contoh')
  })
})

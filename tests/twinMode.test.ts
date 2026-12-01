import { beforeEach, describe, expect, it } from 'vitest'
import { setTwinMode, useAnalysis } from '../src/analysis'
import { useReplay } from '../src/live'

describe('setTwinMode', () => {
  beforeEach(() => {
    useAnalysis.setState({ sim: false, simDevices: [], simLinks: [], hl: null })
    useReplay.setState({ on: false, t: null, devices: {} })
  })

  it('masuk simulasi mematikan putar ulang dan mereset state historisnya', () => {
    useReplay.setState({ on: true, t: 12345, devices: { d1: { status: 'down', since: 10, last: 20 } } })
    setTwinMode('sim')
    expect(useAnalysis.getState().sim).toBe(true)
    expect(useReplay.getState()).toEqual({ on: false, t: null, devices: {} })
  })

  it('masuk putar ulang mematikan simulasi beserta pilihan dan sorotannya', () => {
    useAnalysis.getState().setSim(true)
    useAnalysis.getState().toggleSimDevice('d1')
    useAnalysis.getState().set({ kind: 'impact', devices: ['d1'], links: [] })

    setTwinMode('replay')
    expect(useAnalysis.getState()).toMatchObject({ sim: false, simDevices: [], simLinks: [], hl: null })
    expect(useReplay.getState().on).toBe(true)
  })

  it('kembali ke live mematikan simulasi maupun putar ulang', () => {
    setTwinMode('sim')
    setTwinMode('live')
    expect(useAnalysis.getState().sim).toBe(false)

    useReplay.setState({ on: true, t: 999, devices: { d1: { status: 'up', since: 1, last: 2 } } })
    setTwinMode('live')
    expect(useReplay.getState()).toEqual({ on: false, t: null, devices: {} })
  })

  it('kembali ke live saat tidak dalam mode simulasi tidak menghapus sorotan analisis lain', () => {
    const hl = { kind: 'path' as const, devices: ['a', 'b'], links: ['l1'] }
    useAnalysis.getState().set(hl)
    setTwinMode('live')
    expect(useAnalysis.getState().hl).toEqual(hl)
  })
})

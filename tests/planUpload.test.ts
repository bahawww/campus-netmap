import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Building } from '../src/types'

const h = vi.hoisted(() => ({ updateFloor: vi.fn(), uploadPlan: vi.fn() }))
vi.mock('../src/dataStore', () => ({ useDataStore: { getState: () => ({ updateFloor: h.updateFloor }) } }))
vi.mock('../src/plan', async (orig) => ({ ...(await orig<typeof import('../src/plan')>()), uploadPlan: h.uploadPlan }))

const { importPlan } = await import('../src/planActions')
const { dropPlanUpload, usePlanUpload } = await import('../src/plan')

const made: string[] = []
const revoke = vi.fn()
const leaked = () => made.filter((u) => !revoke.mock.calls.some((c) => c[0] === u))
const bld = { id: 'b1', outline: [[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001]], floors: [{ level: 0, name: 'L0' }] } as unknown as Building
const file = () => new File(['x'], 'denah.png', { type: 'image/png' })

beforeEach(() => {
  made.length = 0
  h.updateFloor.mockReset(); h.uploadPlan.mockReset(); revoke.mockClear()
  vi.stubGlobal('createImageBitmap', async () => ({ width: 100, height: 200, close() {} }))
  Object.assign(URL, { createObjectURL: vi.fn(() => { const u = `blob:${made.length + 1}`; made.push(u); return u }), revokeObjectURL: revoke })
  dropPlanUpload()
})
afterEach(() => { vi.unstubAllGlobals() })

describe('unggah denah: pratinjau lokal', () => {
  it('denah tampil dari berkas lokal sebelum upload selesai', async () => {
    let finish!: (v: { file: string; ratio: number }) => void
    h.uploadPlan.mockReturnValue(new Promise((ok) => { finish = ok }))
    const p = importPlan(bld, 0, file())
    await vi.waitFor(() => expect(usePlanUpload.getState().url).toBe('blob:1'))
    const s = usePlanUpload.getState()
    expect(s.bid).toBe('b1')
    expect(s.plan?.file).toBe('blob:1')
    expect(s.plan?.ratio).toBe(2) // rasio dari gambar lokal: 200 / 100
    expect(s.plan?.width).toBeGreaterThan(0)
    expect(h.updateFloor).not.toHaveBeenCalled()
    expect(revoke).not.toHaveBeenCalled()
    finish({ file: 'srv.png', ratio: 2 })
    await p
  })

  it('setelah upload: ditukar ke file server dan object URL dilepas', async () => {
    h.uploadPlan.mockResolvedValue({ file: 'srv.png', ratio: 2 })
    await importPlan(bld, 0, file())
    expect(h.updateFloor).toHaveBeenCalledWith('b1', 0, { plan: expect.objectContaining({ file: 'srv.png', ratio: 2 }) })
    expect(revoke).toHaveBeenCalledWith('blob:1')
    expect(usePlanUpload.getState().url).toBeUndefined()
    expect(leaked()).toEqual([])
  })

  it('gagal: pratinjau dilepas, alasan tersimpan untuk inline, object URL dilepas', async () => {
    h.uploadPlan.mockRejectedValue(new Error('Unggah gagal (500)'))
    await expect(importPlan(bld, 0, file())).rejects.toThrow('Unggah gagal (500)')
    expect(h.updateFloor).not.toHaveBeenCalled()
    expect(usePlanUpload.getState()).toMatchObject({ bid: 'b1', level: 0, error: 'Unggah gagal (500)' })
    expect(usePlanUpload.getState().plan).toBeUndefined()
    expect(leaked()).toEqual([])
  })

  it('unmount di tengah upload melepas pratinjau; upload yang selesai kemudian tidak melepas dua kali', async () => {
    let finish!: (v: { file: string; ratio: number }) => void
    h.uploadPlan.mockReturnValue(new Promise((ok) => { finish = ok }))
    const p = importPlan(bld, 0, file())
    await vi.waitFor(() => expect(usePlanUpload.getState().url).toBe('blob:1'))
    dropPlanUpload() // UnderlayLayer unmount
    expect(revoke).toHaveBeenCalledWith('blob:1')
    finish({ file: 'srv.png', ratio: 2 })
    await p
    expect(revoke).toHaveBeenCalledTimes(1)
    expect(leaked()).toEqual([])
  })

  it('berkas bukan gambar: gagal sebelum object URL dibuat', async () => {
    vi.stubGlobal('createImageBitmap', async () => { throw new Error('decode') })
    await expect(importPlan(bld, 0, file())).rejects.toThrow('File bukan gambar')
    expect(made).toEqual([])
    expect(usePlanUpload.getState().error).toContain('File bukan gambar')
  })

  it('denah terkunci: ditolak tanpa object URL', async () => {
    const locked = { ...bld, floors: [{ level: 0, name: 'L0', plan: { locked: true, ratio: 1, file: 'x', center: [0, 0], width: 1, rot: 0, opacity: 0.6 } }] } as unknown as Building
    await expect(importPlan(locked, 0, file())).rejects.toThrow('Denah terkunci')
    expect(made).toEqual([])
    expect(h.uploadPlan).not.toHaveBeenCalled()
  })
})

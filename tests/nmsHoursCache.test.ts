/** @jest-environment @happy-dom/jest-environment */
// Ringkasan dan Pemantauan berbagi sesi: cache jam tidak boleh menimpa peta perangkat /api/nms.
import { stubGlobal } from './helpers/jestCompat'

const hours = [{ t: 0, n: 8, up: 8, avg: 4 }]
const full = { now: 1, hours, devices: { d1: { up24: 1, up7: 1, rtt24: 4, series: hours } } }
const slim = { now: 1, hours }

stubGlobal('fetch', jest.fn((url: string) => {
  const u = String(url)
  if (u.includes('/api/nms?hours=1')) return Promise.resolve(new Response(JSON.stringify(slim), { status: 200 }))
  if (u.includes('/api/nms')) return Promise.resolve(new Response(JSON.stringify(full), { status: 200 }))
  return Promise.resolve(new Response('{}', { status: 404 }))
}))

const { lastNms, loadNms, lastNmsHours, loadNmsHours } = require('../src/screens/dashUi')

describe('cache NMS Ringkasan vs Pemantauan', () => {
  it('loadNmsHours tidak mengisi lastNms, dan loadNms tetap meminta payload lengkap', async () => {
    const slimGot = await loadNmsHours()
    expect(slimGot.hours).toEqual(hours)
    expect(slimGot.devices).toBeUndefined()
    expect(lastNmsHours()).toEqual(slim)
    expect(lastNms()).toBeNull()
    expect((fetch as unknown as jest.Mock).mock.calls.some(([u]) => String(u).includes('/api/nms?hours=1'))).toBe(true)

    const fullGot = await loadNms()
    expect(fullGot.devices.d1.up24).toBe(1)
    expect(lastNms()?.devices.d1.up24).toBe(1)
    expect((fetch as unknown as jest.Mock).mock.calls.some(([u]) => String(u) === '/api/nms')).toBe(true)
  })
})

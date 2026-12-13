import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Audit S4: flag Secure pada cookie sesi tidak boleh hanya bergantung pada header proxy
process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-cookie-'))
const { cookieSecure } = await import('../server/auth.ts')
const req = (h: Record<string, string> = {}) => ({ headers: h })
afterEach(() => { delete process.env.NETMAP_COOKIE_SECURE })

describe('cookieSecure (S4)', () => {
  it('tanpa env: mengikuti X-Forwarded-Proto', () => {
    expect(cookieSecure(req({ 'x-forwarded-proto': 'https' }))).toBe(true)
    expect(cookieSecure(req({ 'x-forwarded-proto': 'http' }))).toBe(false)
    expect(cookieSecure(req())).toBe(false)
  })
  it('NETMAP_COOKIE_SECURE=1: selalu Secure walau proxy tidak mengirim header', () => {
    process.env.NETMAP_COOKIE_SECURE = '1'
    expect(cookieSecure(req())).toBe(true)
    expect(cookieSecure(req({ 'x-forwarded-proto': 'http' }))).toBe(true)
  })
})

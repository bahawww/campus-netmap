/** @jest-environment @happy-dom/jest-environment */
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { stubGlobal, unstubAllGlobals } from '../helpers/jestCompat'
import { AUDIT_ACTION, AUDIT_VERB, auditAction, auditKind, auditVerb } from '../../src/auditLabels'

jest.mock('../../src/live', () => ({ authed: (r: Response) => r }))
jest.mock('../../src/shell/Shell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PhoneBack: () => null,
}))

const Access = require('../../src/screens/Access').default
const { useMe } = require('../../src/collab')
const { syncFromNext } = require('../../src/router')

const res = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  useMe.setState({ name: 'Admin', username: 'admin', role: 'admin' })
  window.history.replaceState({}, '', '/akses?tab=log')
  syncFromNext('/akses', '?tab=log')
})

afterEach(() => {
  cleanup()
  unstubAllGlobals()
  window.history.replaceState({}, '', '/')
  syncFromNext('/', '')
})

describe('auditLabels dan konsolidasi Access.tsx', () => {
  it('memetakan label, kata kerja, dan jenis audit dengan fallback aman', () => {
    expect(AUDIT_ACTION['alarm.ack']).toBe('Akui alarm')
    expect(AUDIT_VERB['maintenance.buat']).toBe('menjadwalkan pemeliharaan')
    expect(auditAction('aksi.baru')).toBe('aksi.baru')
    expect(auditVerb('aksi.baru')).toBe('aksi.baru')
    expect(auditKind('login.gagal')).toBe('Akses')
    expect(auditKind('alarm.catatan')).toBe('Alarm')
    expect(auditKind('maintenance.buat')).toBe('Alarm')
    expect(auditKind('peta.edit')).toBe('Peta')
    expect(auditKind('backup.gagal')).toBe('Backup')
    expect(auditKind('lain.x')).toBe('Lainnya')
  })

  it('Access.tsx mengimpor src/auditLabels tanpa duplikasi peta lokal, selaras 180 hari, dan menjaga landed()', () => {
    const src = readFileSync('src/screens/Access.tsx', 'utf8')
    expect(src).toMatch(/from '\.\.\/auditLabels'/)
    expect(src).not.toMatch(/const ACTION:\s*Record/)
    expect(src).not.toMatch(/const VERB:\s*Record/)
    expect(src).not.toMatch(/function kindOf\(/)
    expect(src).toContain('180 hari')
    expect(src).not.toContain('log aktivitas disimpan 1 tahun')
    expect(src).not.toContain("'365'")
    expect(src).toContain('Array.isArray(s?.users)')
  })

  it('mengirim parameter from/to ke /api/audit dan menampilkan retensi 180 hari serta label audit', async () => {
    const calls: string[] = []
    const now = Date.now()
    stubGlobal('fetch', jest.fn(async (url: string) => {
      calls.push(url)
      if (url.startsWith('/api/audit/users')) {
        return res({ users: [{ id: 1, username: 'admin', name: 'Admin', role: 'admin', disabled: 0, created: now - 86_400_000, last: now }], failed: 0 })
      }
      if (url.startsWith('/api/audit?')) {
        return res([{ seq: 10, t: now - 60_000, user: 'admin', action: 'maintenance.buat', target: 'SW-Core', detail: 'upgrade' }])
      }
      return res({})
    }))

    render(<Access />)
    await waitFor(() => expect(calls.some((u) => u.startsWith('/api/audit?'))).toBe(true))
    const auditUrl = calls.find((u) => u.startsWith('/api/audit?'))!
    expect(auditUrl).toMatch(/[?&]from=\d+/)
    expect(auditUrl).toMatch(/[?&]to=\d+/)

    expect(await screen.findByText(/log aktivitas disimpan 180 hari/)).toBeTruthy()
    expect(screen.getByText(/menjadwalkan pemeliharaan/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /menjadwalkan pemeliharaan/ }))
    expect(screen.getByText('Jadwalkan pemeliharaan')).toBeTruthy()
  })
})

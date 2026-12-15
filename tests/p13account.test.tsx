// @vitest-environment happy-dom
// P12 dan P13: istilah Kata sandi, tombol ganti aktif hanya bila isian valid, badge peran netral
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/shell/Shell', () => ({ default: ({ children }: { children: unknown }) => children }))
vi.mock('../src/live', () => ({ authed: (r: Response) => r }))
vi.mock('../src/collab', async (orig) => ({ ...(await orig<typeof import('../src/collab')>()), useMe: () => ({ name: 'Budi', username: 'budi', role: 'admin' }) }))
const { default: Account } = await import('../src/pages/Account')

const openPw = () => fireEvent.click(screen.getByRole('button', { name: 'Ganti' }))
const fill = (label: string, value: string) => { fireEvent.change(screen.getByLabelText(label), { target: { value } }) }
const submitBtn = () => screen.getByRole('button', { name: 'Ganti kata sandi' }) as HTMLButtonElement
const isOff = (b: HTMLButtonElement) => b.disabled || b.getAttribute('aria-disabled') === 'true'

beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => new Response('{}'))) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('P13: Akun', () => {
  it('H25: tombol ganti mati sampai ketiga isian valid', () => {
    render(<Account />)
    openPw()
    expect(isOff(submitBtn())).toBe(true)
    fill('Kata sandi sekarang', 'lama-sekali')
    fill('Kata sandi baru', 'baru-sekali')
    expect(isOff(submitBtn())).toBe(true)
    fill('Ulangi kata sandi baru', 'beda-sekali')
    expect(isOff(submitBtn())).toBe(true)
    fill('Ulangi kata sandi baru', 'baru-sekali')
    expect(isOff(submitBtn())).toBe(false)
  })
  it('H25: tidak ada lagi label "Sandi ..." tanpa kata', () => {
    for (const f of ['src/pages/Account.tsx', 'src/pages/Access.tsx', 'src/account/PasswordInput.tsx', 'src/account/validate.ts']) {
      const s = readFileSync(resolve(process.cwd(), f), 'utf8')
      expect(s).not.toMatch(/(label=|toast\.\w+\(|return )['"`]Sandi /)
      expect(s).not.toContain('Password diganti')
    }
  })
  it('L10: isian kata sandi memakai ukuran standar', () => {
    expect(readFileSync(resolve(process.cwd(), 'src/account/PasswordInput.tsx'), 'utf8')).toContain('size="md"')
  })
})

describe('P12: Akses', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/pages/Access.tsx'), 'utf8')
  it('H23: badge peran netral', () => {
    expect(src).not.toContain('toneVariant(ROLE[')
    expect(src.match(/<Badge variant="neutral" label=\{ROLE\[/g)?.length).toBe(3)
  })
  it('H24: placeholder sama dengan label, angka filter tidak tampil saat memuat', () => {
    expect(src).toContain('label="Cari pengguna"')
    expect(src).toContain('placeholder="Cari pengguna…"')
    // Segmen 'Semua' tanpa angka (total ada di kop daftar); setiap peran membawa angka (juga 0) setelah status ready
    expect(src).toContain("usersState.status === 'ready' ? `${ROLE[r].label} ${users.filter((u) => u.role === r).length}` : ROLE[r].label")
  })
  it('M8: Tambah pengguna tetap tampil saat memuat', () => {
    expect(src).toContain("actions={usersState.status !== 'denied' && (")
    expect(src).toContain("isDisabled={usersState.status !== 'ready'}")
  })
})

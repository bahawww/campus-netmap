/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal, unstubAllGlobals } from './helpers/jestCompat'
// P12 dan P13: istilah Kata sandi, tombol ganti aktif hanya bila isian valid, badge peran netral
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
jest.mock('../src/shell/Shell', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }))
jest.mock('../src/live', () => ({ authed: (r: Response) => r }))
jest.mock('../src/collab', () => ({ __esModule: true, ...jest.requireActual<typeof import('../src/collab')>('../src/collab'), useMe: () => ({ name: 'Budi', username: 'budi', role: 'admin' }) }))
const { default: Account } = require('../src/screens/Account')
const openPw = () => fireEvent.click(screen.getByRole('button', { name: 'Ganti' }))
const fill = (label: string, value: string) => { fireEvent.change(screen.getByLabelText(label), { target: { value } }) }
const submitBtn = () => screen.getByRole('button', { name: 'Ganti kata sandi' }) as HTMLButtonElement
const isOff = (b: HTMLButtonElement) => b.disabled || b.getAttribute('aria-disabled') === 'true'

beforeEach(() => { stubGlobal('fetch', jest.fn(async () => new Response('{}'))) })
afterEach(() => { cleanup(); unstubAllGlobals() })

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
    for (const f of ['src/screens/Account.tsx', 'src/screens/Access.tsx', 'src/account/PasswordInput.tsx', 'src/account/validate.ts']) {
      const s = readFileSync(resolve(process.cwd(), f), 'utf8')
      expect(s).not.toMatch(/(label=|toast\.\w+\(|return )['"`]Sandi /)
      expect(s).not.toContain('Password diganti')
    }
  })
  it('L10: isian kata sandi memakai ukuran dari pemanggil (aturan tingkat, docs/design-rules.md)', () => {
    expect(readFileSync(resolve(process.cwd(), 'src/account/PasswordInput.tsx'), 'utf8')).toContain('size={size}')
  })
})

describe('P12: Akses', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/screens/Access.tsx'), 'utf8')
  it('H23: tag peran netral (satu RoleTag tanpa nada per peran)', () => {
    expect(src).not.toContain('toneVariant(ROLE[')
    expect(src).toContain('function RoleTag(')
    expect(src).toContain('<RoleTag role={u.role}')
  })
  it('H24: placeholder sama dengan label, angka filter tidak tampil saat memuat', () => {
    expect(src).toContain('label="Cari nama atau username"')
    expect(src).toContain('placeholder="Cari nama atau username"')
    // Jumlah per peran di pilihan filter hanya setelah daftar termuat
    expect(src).toContain("const roleLabel = (r: Role) => (usersState.status === 'ready'")
  })
  it('M8: Tambah pengguna tetap tampil saat memuat', () => {
    expect(src).toContain("const addButton = usersState.status !== 'denied' && (")
    expect(src).toContain("isDisabled={usersState.status !== 'ready'}")
  })
})

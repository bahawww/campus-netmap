/** @jest-environment @happy-dom/jest-environment */
// Redesign Akses: pemilih peran kartu radio (name="role", terbaca FormData) dan hitungan izin per peran dari PERMS.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { RolePicker } from '../src/account/RolePicker'
import { ownPerms, permGroup, ROLE_GIST, ROLE_STEP } from '../src/account/rolePerms'
import { PERMS, ROLES } from '../src/account/roles'

afterEach(cleanup)

describe('ownPerms: izin yang mulai di tiap peran', () => {
  it('jumlah izin sendiri semua peran = jumlah PERMS (tiap izin mulai di tepat satu peran)', () => {
    expect(ROLES.reduce((n, r) => n + ownPerms(r).length, 0)).toBe(PERMS.length)
  })
  it('izin Viewer = izin yang dimiliki Viewer; izin Admin tidak dimiliki Editor', () => {
    expect(ownPerms('viewer')).toEqual(PERMS.filter((p) => p.roles.includes('viewer')))
    for (const p of ownPerms('admin')) expect(p.roles.includes('editor')).toBe(false)
  })
})

describe('rolePerms: teks peran dan bagian izin (hi-fi peran-d, kolom Bagian)', () => {
  it('tiap peran punya ringkasan dan langkah; tiap izin masuk bagian yang dikenal', () => {
    for (const r of ROLES) {
      expect(ROLE_GIST[r]).toBeTruthy()
      expect(ROLE_STEP[r]).toBeTruthy()
    }
    for (const p of PERMS) expect(permGroup(p.label)).not.toBe('Lainnya')
    expect(permGroup('izin tak dikenal')).toBe('Lainnya')
  })
})

describe('RolePicker', () => {
  it('tak terkontrol: radio name="role" terbaca FormData dan bisa diganti', () => {
    const { container } = render(<form><RolePicker defaultValue="viewer" label="Peran pengguna baru" /></form>)
    const form = container.querySelector('form')!
    expect(new FormData(form).get('role')).toBe('viewer')
    fireEvent.click(screen.getByRole('radio', { name: 'Editor' }))
    expect(new FormData(form).get('role')).toBe('editor')
    expect(screen.getByRole('radiogroup', { name: 'Peran pengguna baru' })).toBeTruthy()
  })
  it('terkontrol: onChange menerima peran terpilih', () => {
    const onChange = jest.fn()
    render(<RolePicker value="viewer" onChange={onChange} label="Peran x" />)
    fireEvent.click(screen.getByRole('radio', { name: 'Admin' }))
    expect(onChange).toHaveBeenCalledWith('admin')
  })
})

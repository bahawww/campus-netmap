// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Item Akses di kaki rail: peran dari /api/me selalu menang atas peran tersimpan tab ini; sebelum /api/me menjawab hanya slot kosong (CLS), tanpa tautan.
// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati, store tetap jalan lokal.
vi.stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { useMe, ROLE_CACHE_KEY } = await import('../src/collab')
const { default: Shell } = await import('../src/shell/Shell')

const setup = (role: 'viewer' | 'editor' | 'admin' | null, cached: string | null) => {
  if (cached) sessionStorage.setItem(ROLE_CACHE_KEY, cached)
  else sessionStorage.removeItem(ROLE_CACHE_KEY)
  useMe.setState({ role })
  render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
}
const aksesLinks = () => screen.queryAllByRole('link', { name: /^Akses/ })
const placeholders = () => document.querySelectorAll('[aria-hidden="true"][inert]')

afterEach(() => {
  cleanup()
  sessionStorage.removeItem(ROLE_CACHE_KEY)
  useMe.setState({ role: null })
})

describe('kaki rail: Akses mengikuti peran, tanpa geser saat /api/me tiba', () => {
  it('admin dari /api/me: tautan Akses tampil', () => {
    setup('admin', null)
    expect(aksesLinks()).toHaveLength(1)
    expect(placeholders()).toHaveLength(0)
  })
  it('viewer dari /api/me menang atas cache admin: tanpa Akses dan tanpa slot', () => {
    setup('viewer', 'admin')
    expect(aksesLinks()).toHaveLength(0)
    expect(placeholders()).toHaveLength(0)
  })
  it('peran belum diketahui, tanpa cache: hanya slot tersembunyi (aria-hidden, inert), tidak ada tautan', () => {
    setup(null, null)
    expect(aksesLinks()).toHaveLength(0)
    expect(placeholders()).toHaveLength(1)
  })
  it('peran belum diketahui, cache editor: tanpa Akses dan tanpa slot', () => {
    setup(null, 'editor')
    expect(aksesLinks()).toHaveLength(0)
    expect(placeholders()).toHaveLength(0)
  })
  it('nilai cache tak dikenal diabaikan (slot kosong, bukan Akses)', () => {
    setup(null, 'root')
    expect(aksesLinks()).toHaveLength(0)
    expect(placeholders()).toHaveLength(1)
  })
})

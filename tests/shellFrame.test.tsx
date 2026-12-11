// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Chrome dipasang sekali (ShellFrame di App): pindah halaman hanya mengganti isi, crumbs, dan actions; sidebar tidak dibongkar.
vi.stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: Shell, ShellFrame } = await import('../src/shell/Shell')

const A = () => <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Alarm' }]} actions={<button type="button">Ekspor A</button>}>isi A</Shell>
const B = () => <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Perangkat' }]}>isi B</Shell>
const nav = () => document.querySelector('nav')

afterEach(cleanup)

describe('ShellFrame: chrome bertahan antarhalaman', () => {
  it('ganti halaman: elemen navigasi sama, crumbs dan actions mengikuti halaman baru', () => {
    const { rerender } = render(<ShellFrame><A /></ShellFrame>)
    const before = nav()
    expect(before).not.toBeNull()
    expect(screen.getByText('isi A')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ekspor A' })).toBeTruthy()
    expect(document.title).toBe('Alarm · NetTwin Kampus')
    rerender(<ShellFrame><B /></ShellFrame>)
    expect(nav()).toBe(before)
    expect(screen.getByText('isi B')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Ekspor A' })).toBeNull()
    expect(document.title).toBe('Perangkat · NetTwin Kampus')
  })
  it('halaman dirender tanpa frame (tes, Storybook): Shell memasang frame sendiri', () => {
    render(<A />)
    expect(nav()).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Ekspor A' })).toBeTruthy()
  })
})

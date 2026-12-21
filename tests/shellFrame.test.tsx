/** @jest-environment @happy-dom/jest-environment */
import { useEffect } from 'react'
import { stubGlobal } from './helpers/jestCompat'
import { act, cleanup, render, screen } from '@testing-library/react'
// Chrome dipasang sekali (ShellFrame di App): pindah halaman hanya mengganti isi, crumbs, dan actions; sidebar tidak dibongkar.
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: Shell, ShellFrame } = require('../src/shell/Shell')
const { useRoute } = require('../src/router')
const A = () => <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Alarm' }]} actions={<button type="button">Ekspor A</button>}>isi A</Shell>
const B = () => <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Perangkat' }]}>isi B</Shell>
const nav = () => document.querySelector('nav')

afterEach(() => {
  cleanup()
  useRoute.setState({ path: '/', search: '', navSeq: 0 })
})

describe('ShellFrame: chrome bertahan antarhalaman', () => {
  it('ganti halaman: elemen navigasi sama, crumbs dan actions mengikuti halaman baru', () => {
    const { rerender } = render(<ShellFrame><A /></ShellFrame>)
    const before = nav()
    expect(before).not.toBeNull()
    expect(screen.getByText('isi A')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ekspor A' })).toBeTruthy()
    expect(document.title).toBe('Alarm - Campus NetMap')
    rerender(<ShellFrame><B /></ShellFrame>)
    expect(nav()).toBe(before)
    expect(screen.getByText('isi B')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Ekspor A' })).toBeNull()
    expect(document.title).toBe('Perangkat - Campus NetMap')
  })
  it('halaman dirender tanpa frame (tes, Storybook): Shell memasang frame sendiri', () => {
    render(<A />)
    expect(nav()).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Ekspor A' })).toBeTruthy()
  })
  it('pindah mode bleed dan rute sub tidak membongkar atau memasang ulang anak ShellFrame', () => {
    let mountCount = 0
    let unmountCount = 0
    function Probe({ bleed }: { bleed?: true | 'split' }) {
      useEffect(() => {
        mountCount += 1
        return () => { unmountCount += 1 }
      }, [])
      return <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Uji' }]} bleed={bleed}>probe</Shell>
    }
    const { rerender } = render(<ShellFrame><Probe /></ShellFrame>)
    expect(mountCount).toBe(1)
    expect(unmountCount).toBe(0)

    rerender(<ShellFrame><Probe bleed="split" /></ShellFrame>)
    rerender(<ShellFrame><Probe bleed /></ShellFrame>)
    act(() => { useRoute.setState({ path: '/pemantauan', search: '' }) })
    rerender(<ShellFrame><Probe /></ShellFrame>)
    act(() => { useRoute.setState({ path: '/', search: '' }) })
    rerender(<ShellFrame><Probe bleed="split" /></ShellFrame>)

    expect(mountCount).toBe(1)
    expect(unmountCount).toBe(0)
  })
})

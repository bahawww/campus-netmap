// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Button, IconButton } from '../src/components/editor/controls'

afterEach(cleanup)

describe('adapter kontrol editor di atas Astryx', () => {
  it('teks tombol dari node bersarang, ikon dilewati', () => {
    render(<Button onClick={() => {}}><span aria-hidden="true" />Ruangan <b>baru</b></Button>)
    expect(screen.getByRole('button', { name: 'Ruangan baru' })).toBeTruthy()
  })
  it('aria-label menggantikan nama tombol teks', () => {
    render(<Button aria-label="Perbaiki: SW1" onClick={() => {}}>Perbaiki</Button>)
    expect(screen.getByRole('button', { name: 'Perbaiki: SW1' })).toBeTruthy()
  })
  it('pressed menjadi tombol toggle dengan aria-pressed dan memanggil onClick', () => {
    const onClick = vi.fn()
    render(<Button pressed onClick={onClick}>Data</Button>)
    const btn = screen.getByRole('button', { name: 'Data' })
    expect(btn.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(btn)
    expect(onClick).toHaveBeenCalledTimes(1)
  })
  it('IconButton memakai label sebagai nama aksesibel', () => {
    render(<IconButton label="Kunci" icon={<span />} onClick={() => {}} />)
    expect(screen.getByRole('button', { name: 'Kunci' })).toBeTruthy()
  })
})

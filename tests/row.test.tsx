// @vitest-environment happy-dom
// Primitif baris (PLAN D4/D5/D10): Meta, NumCell, Ticker, ListRow, SplitEmpty.
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lucasmarkes/hairline/react', () => ({ Relay: () => <i data-figure="Relay" /> }))

const { ListRow, Meta, NumCell, Ticker } = await import('../src/components/Row')
const { SplitEmpty } = await import('../src/components/SplitPane')

afterEach(() => cleanup())

describe('Meta', () => {
  it('membuang item falsy; n-1 pemisah: aria-hidden di antara item, teks semu meta-sep di item terakhir', () => {
    const { container } = render(<Meta items={['Terbuka', null, '03 Des, 21.50', false, undefined, '', '3× Telegram']} />)
    const seps = container.querySelectorAll('[aria-hidden="true"]')
    expect(seps).toHaveLength(1)
    expect(seps[0].textContent).toBe('·')
    expect(container.firstElementChild!.lastElementChild!.className).toContain('meta-sep')
    expect(container.textContent).toBe('Terbuka·03 Des, 21.503× Telegram') // pemisah terakhir = teks semu, tidak masuk textContent
  })

  it('hanya item terakhir yang terpotong, dengan title teks penuhnya', () => {
    const { container } = render(<Meta items={['10.0.1.11', 'LTB', 'Lantai 1 ruang server utama']} />)
    const items = [...container.firstElementChild!.children].filter((e) => e.getAttribute('aria-hidden') !== 'true')
    expect(items.map((e) => e.className)).toEqual(['shrink-0 whitespace-nowrap', 'shrink-0 whitespace-nowrap', 'min-w-0 truncate meta-sep'])
    expect(items[2].getAttribute('title')).toBe('Lantai 1 ruang server utama')
  })

  it('pemisah item terakhir ikut di dalam elemen yang terpotong, jadi tidak pernah menggantung sendirian', () => {
    const { container } = render(<Meta items={['Terbuka', '03 Des, 21.50']} />)
    const last = container.firstElementChild!.lastElementChild!
    expect(last.className).toContain('truncate')
    expect(last.className).toContain('meta-sep')
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(0) // satu-satunya pemisah = teks semu di item terakhir
  })

  it('satu item: tanpa pemisah', () => {
    const { container } = render(<Meta items={['LTB']} />)
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(0)
    expect(container.firstElementChild!.lastElementChild!.className).not.toContain('meta-sep')
  })
})

describe('NumCell', () => {
  it('selalu merender slot ikon 16px di kiri angka, juga tanpa ikon', () => {
    const { container, rerender } = render(<NumCell value="16,63 %" />)
    const slot = container.querySelector('[data-slot="icon"]')!
    expect(slot).not.toBeNull()
    expect(slot.className).toContain('size-4')
    expect(slot.nextElementSibling?.textContent).toBe('16,63 %')
    rerender(<NumCell value="16,63 %" icon={<svg data-testid="warn" />} />)
    expect(container.querySelector('[data-slot="icon"] [data-testid="warn"]')).not.toBeNull()
  })
})

describe('Ticker', () => {
  it('span ber-key nilai: tanpa tick saat pasang, nilai baru memasang elemen baru dengan tick', () => {
    const { container, rerender } = render(<Ticker value={140} />)
    const first = container.firstElementChild
    expect(first?.className).not.toContain('tick')
    rerender(<Ticker value={140} />)
    expect(container.firstElementChild).toBe(first)
    expect(first?.className).not.toContain('tick')
    rerender(<Ticker value={141} />)
    expect(container.firstElementChild).not.toBe(first)
    expect(container.firstElementChild?.className).toContain('tick')
    expect(container.textContent).toBe('141')
  })

  it('data pertama yang menggantikan placeholder tidak memutar tick', () => {
    const { container, rerender } = render(<Ticker value="-" />)
    rerender(<Ticker value="32 %" />)
    expect(container.firstElementChild?.className).not.toContain('tick')
    rerender(<Ticker value="33 %" />)
    expect(container.firstElementChild?.className).toContain('tick')
  })
})

describe('ListRow', () => {
  it('grid lead | judul | trail dengan lebar lead tetap, judul terpotong ber-title', () => {
    const { container } = render(<ListRow lead={<i />} leadWidth="5rem" title="Switch 7" trail="12 ms" trailSub="latensi" />)
    const row = container.firstElementChild as HTMLElement
    expect(row.className).toContain('grid-cols-[var(--lead)_minmax(0,1fr)_auto]')
    expect(row.style.getPropertyValue('--lead')).toBe('5rem')
    expect(screen.getByText('Switch 7').getAttribute('title')).toBe('Switch 7')
    expect(screen.getByText('latensi')).toBeTruthy()
  })

  it('tree menambah siku dan indentasi; tanpa lead/trail kolom ikut menyusut', () => {
    const { container } = render(<ListRow as="li" tree="last" title={<b>AP 3</b>} titleText="AP 3" />)
    const row = container.firstElementChild as HTMLElement
    expect(row.tagName).toBe('LI')
    expect(row.className).toContain('tree-last')
    expect(row.className).toContain('grid-cols-[minmax(0,1fr)]')
    expect(row.querySelector('[title="AP 3"]')).not.toBeNull()
  })

  it('as="button" meneruskan type dan disabled ke tombol', () => {
    const { container } = render(<ListRow as="button" type="button" disabled title="Router 9" />)
    const row = container.firstElementChild as HTMLButtonElement
    expect(row.tagName).toBe('BUTTON')
    expect(row.type).toBe('button')
    expect(row.disabled).toBe(true)
  })
})

describe('SplitEmpty', () => {
  it('figur berlabel, judul, deskripsi, dan petunjuk J/K', () => {
    render(<SplitEmpty figure="Relay" label="Relay: pilih alarm" title="Pilih alarm" description="Rinciannya tampil di sini." />)
    expect(screen.getByRole('img', { name: 'Relay: pilih alarm' })).toBeTruthy()
    expect(screen.getByText('Pilih alarm')).toBeTruthy()
    expect(screen.getByText('Rinciannya tampil di sini.')).toBeTruthy()
    expect(screen.getByText(/atau panah untuk berpindah/)).toBeTruthy()
  })
})

// @vitest-environment happy-dom
// Primitif baris (PLAN D4/D5/D10): Meta, NumCell, Ticker, ListRow, SplitEmpty.
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lucasmarkes/hairline/react', () => ({ Relay: () => <i data-figure="Relay" /> }))

const { ListRow, Meta, NumCell, Ticker } = await import('../src/components/Row')
const { SplitEmpty } = await import('../src/components/SplitPane')

afterEach(() => cleanup())

// Kelas StyleX atomik tidak terbaca artinya di happy-dom: yang diuji = kelas tambahan muncul/hilang di kondisi yang tepat
const cls = (e: Element | null | undefined) => new Set((e?.getAttribute('class') ?? '').split(' ').filter(Boolean))
const extra = (a: Element | null | undefined, b: Element | null | undefined) => [...cls(a)].filter((k) => !cls(b).has(k)) // kelas di a yang tidak ada di b
const lastItemOf = (items: string[]) => { const host = document.body.appendChild(document.createElement('div')); const { unmount } = render(<Meta items={items} />, { container: host }); const k = cls(host.firstElementChild!.lastElementChild); unmount(); host.remove(); return k }

describe('Meta', () => {
  // Bug (gate pd-ap.d): wrapNarrow memberi titik · whiteSpace nowrap; Tailwind lama hanya [&>span]:shrink/whitespace-normal di ponsel,
  // jadi titik mewarisi white-space Meta. Titik boleh dapat shrink ponsel, tapi kelas white-space item tidak boleh ikut ke titik.
  it('wrapNarrow: titik hanya mendapat shrink ponsel, bukan white-space item', () => {
    const parts = (wrap: boolean) => {
      const { container, unmount } = render(<Meta wrapNarrow={wrap} items={['AP', 'LTB Lantai 1', 'R. 101']} />)
      const kids = [...container.firstElementChild!.children]
      const out = { dot: kids.find((e) => e.getAttribute('aria-hidden') === 'true')!.cloneNode() as Element, item: kids[0].cloneNode() as Element }
      unmount()
      return out
    }
    const plain = parts(false), wrap = parts(true)
    const dotExtra = extra(wrap.dot, plain.dot), itemExtra = extra(wrap.item, plain.item)
    expect(dotExtra.length).toBeGreaterThan(0)
    expect(itemExtra.length).toBeGreaterThan(dotExtra.length)
  })

  it('membuang item falsy; n-1 pemisah: aria-hidden di antara item, teks semu meta-sep di item terakhir', () => {
    const { container } = render(<Meta items={['Terbuka', null, '03 Des, 21.50', false, undefined, '', '3× Telegram']} />)
    const seps = container.querySelectorAll('[aria-hidden="true"]')
    expect(seps).toHaveLength(1)
    expect(seps[0].textContent).toBe('·')
    expect([...lastItemOf(['Terbuka', '3× Telegram'])].filter((k) => !lastItemOf(['3× Telegram']).has(k)).length).toBeGreaterThan(0) // meta-sep hanya bila ada item sebelumnya
    expect(container.textContent).toBe('Terbuka·03 Des, 21.503× Telegram') // pemisah terakhir = teks semu, tidak masuk textContent
  })

  it('hanya item terakhir yang terpotong, dengan title teks penuhnya', () => {
    const { container } = render(<Meta items={['10.0.1.11', 'LTB', 'Lantai 1 ruang server utama']} />)
    const items = [...container.firstElementChild!.children].filter((e) => e.getAttribute('aria-hidden') !== 'true')
    expect(items[0].className).toBe(items[1].className)
    expect(items[2].className).not.toBe(items[0].className)
    expect(cls(items[2]).size).toBeGreaterThan(cls(items[0]).size) // terpotong: min-w-0 + truncate + pemisah semu
    expect(items[2].getAttribute('title')).toBe('Lantai 1 ruang server utama')
  })

  it('pemisah item terakhir ikut di dalam elemen yang terpotong, jadi tidak pernah menggantung sendirian', () => {
    const { container } = render(<Meta items={['Terbuka', '03 Des, 21.50']} />)
    const last = container.firstElementChild!.lastElementChild!
    expect(extra(last, container.firstElementChild!.firstElementChild)).not.toHaveLength(0) // item pertama tidak ikut terpotong
    expect(last.getAttribute('title')).toBe('03 Des, 21.50')
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(0) // satu-satunya pemisah = teks semu di item terakhir
  })

  it('satu item: tanpa pemisah', () => {
    const { container } = render(<Meta items={['LTB']} />)
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(0)
    expect(cls(container.firstElementChild!.lastElementChild)).toEqual(lastItemOf(['LTB']))
    expect(cls(container.firstElementChild!.lastElementChild).size).toBeLessThan(lastItemOf(['A', 'LTB']).size)
  })
})

describe('NumCell', () => {
  it('selalu merender slot ikon 16px di kiri angka, juga tanpa ikon', () => {
    const { container, rerender } = render(<NumCell value="16,63 %" />)
    const slot = container.querySelector('[data-slot="icon"]')!
    expect(slot).not.toBeNull()
    expect(slot.className).not.toBe('')
    expect(slot.nextElementSibling?.textContent).toBe('16,63 %')
    rerender(<NumCell value="16,63 %" icon={<svg data-testid="warn" />} />)
    expect(container.querySelector('[data-slot="icon"] [data-testid="warn"]')).not.toBeNull()
  })
})

describe('Ticker', () => {
  it('span ber-key nilai: tanpa tick saat pasang, nilai baru memasang elemen baru dengan tick', () => {
    const { container, rerender } = render(<Ticker value={140} />)
    const first = container.firstElementChild
    const base = cls(first)
    rerender(<Ticker value={140} />)
    expect(container.firstElementChild).toBe(first)
    expect(cls(first)).toEqual(base)
    rerender(<Ticker value={141} />)
    expect(container.firstElementChild).not.toBe(first)
    expect(extra(container.firstElementChild, first).length).toBeGreaterThan(0) // kelas tick
    expect(container.textContent).toBe('141')
  })

  it('data pertama yang menggantikan placeholder tidak memutar tick', () => {
    const { container, rerender } = render(<Ticker value="-" />)
    rerender(<Ticker value="32 %" />)
    const first = container.firstElementChild
    rerender(<Ticker value="33 %" />)
    expect(extra(container.firstElementChild, first).length).toBeGreaterThan(0)
    expect(extra(first, container.firstElementChild)).toHaveLength(0)
  })
})

describe('ListRow', () => {
  it('grid lead | judul | trail dengan lebar lead tetap, judul terpotong ber-title', () => {
    const { container } = render(<ListRow lead={<i />} leadWidth="5rem" title="Switch 7" trail="12 ms" trailSub="latensi" />)
    const row = container.firstElementChild as HTMLElement
    const bare = render(<ListRow title="Bare" />).container.firstElementChild
    expect(row.style.gridTemplateColumns).not.toBe((bare as HTMLElement).style.gridTemplateColumns) // kolom lead + trail berbeda dari kolom tunggal
    expect(row.style.gridTemplateColumns).toBe('var(--lead) minmax(0,1fr) auto')
    expect(row.style.getPropertyValue('--lead')).toBe('5rem')
    expect(screen.getByText('Switch 7').getAttribute('title')).toBe('Switch 7')
    expect(screen.getByText('latensi')).toBeTruthy()
  })

  it('tree menambah siku dan indentasi; tanpa lead/trail kolom ikut menyusut', () => {
    const { container } = render(<ListRow as="li" tree="last" title={<b>AP 3</b>} titleText="AP 3" />)
    const row = container.firstElementChild as HTMLElement
    expect(row.tagName).toBe('LI')
    const flat = render(<ListRow as="li" title={<b>AP 3</b>} />).container.firstElementChild
    expect(extra(row, flat).length).toBeGreaterThan(0) // siku + indentasi
    expect(extra(flat, row)).toHaveLength(0)
    const mid = render(<ListRow as="li" tree="mid" title={<b>AP 3</b>} />).container.firstElementChild
    expect(mid?.className).not.toBe(row.className) // siku tengah beda dari siku akhir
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

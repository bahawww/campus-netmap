// @vitest-environment happy-dom
// Regresi a11y untuk dua perbaikan lama yang belum punya uji (lihat docs/bug-ledger.md).
// Kontras --color-muted/--color-subtle (bagian kedua dfaa1b4) dijaga tests/palette.test.ts.
import { readFileSync } from 'node:fs'
import { cleanup, render } from '@testing-library/react'
import fc from 'fast-check'
import { afterEach, describe, expect, it } from 'vitest'
import { PasswordInput } from '../src/account/PasswordInput'
import { Sparkline } from '../src/formwork/Sparkline'

afterEach(cleanup)

describe('regresi a11y', () => {
  it('dfaa1b4: Sparkline (role=img) tidak berisi elemen fokusable, berapa pun nilainya', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: -1e6, max: 1e6, noNaN: true }), { minLength: 2, maxLength: 40 }), (values) => {
        const { container } = render(<Sparkline values={values} label="tren" />)
        const img = container.querySelector('[role="img"]')
        expect(img).not.toBeNull()
        // tabindex=-1 bawaan recharts tidak masuk urutan Tab; accessibilityLayer menambah tabindex=0
        const tabbable = [...img!.querySelectorAll('[tabindex]')].filter((e) => Number(e.getAttribute('tabindex')) >= 0)
        expect(tabbable).toHaveLength(0)
        cleanup()
      }),
      { numRuns: 30 },
    )
  })

  it('169a576: tombol tampilkan sandi bisa diberi nama dan isian bertipe password', () => {
    const { container } = render(<PasswordInput label="Sandi" name="pass" />)
    expect(container.querySelector('button')!.getAttribute('aria-label')).toBe('Tampilkan kata sandi')
    expect(container.querySelector('input')!.getAttribute('type')).toBe('password')
  })

  it('169a576: wilayah gulir tab Peran/Log di Akses bisa difokus keyboard dan berlabel', () => {
    const src = readFileSync('src/pages/Access.tsx', 'utf8')
    const scroller = /<div\s+([^>]*overflow-y-auto[^>]*)>/g
    const tags = [...src.matchAll(scroller)].map((m) => m[1]).filter((a) => /aria-label=\{tab === 'peran'/.test(a))
    expect(tags).toHaveLength(1)
    expect(tags[0]).toMatch(/role="region"/)
    expect(tags[0]).toMatch(/tabIndex=\{0\}/)
  })
})

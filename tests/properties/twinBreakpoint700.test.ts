/** @jest-environment @happy-dom/jest-environment */
import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import { stubGlobal } from '../helpers/jestCompat'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/digital-twin', search: '', hash: '' })

const {
  VIEW_MQ,
  TABLET_MQ,
  SIDE_MIN,
  sideMax,
  clampSideWidth,
  shouldIgnoreTwinKey,
  shouldPetaConsumeEscape,
} = require('../../src/screens/DigitalTwin')

const css = readFileSync('app/globals.css', 'utf8')
const phoneVariant = /@custom-variant phone \(@media \(([^)]*)\)\);/.exec(css)?.[1]
const wideVariant = /@custom-variant wide \(@media \(([^)]*)\)\);/.exec(css)?.[1]

function matchesMaxMin(mq: string, px: number): boolean {
  const parts = mq.split(/\s+and\s+/)
  return parts.every((part) => {
    const m = /^\((max|min)-width:\s*([0-9.]+)px\)$/.exec(part.trim())
    if (!m) throw new Error(`Unsupported mq part: ${part}`)
    return m[1] === 'max' ? px <= Number(m[2]) : px >= Number(m[2])
  })
}

describe('DigitalTwin 700px breakpoint, resize clamp, and Escape guards', () => {
  it('VIEW_MQ selaras persis dengan varian phone/wide Tailwind di app/globals.css', () => {
    expect(VIEW_MQ).toBe('(max-width: 699.98px)')
    expect(phoneVariant).toBe('max-width: 699.98px')
    expect(wideVariant).toBe('min-width: 700px')

    fc.assert(
      fc.property(fc.integer({ min: 0, max: 4000 }), (w) => {
        expect(matchesMaxMin(VIEW_MQ, w)).toBe(matchesMaxMin(`(${phoneVariant})`, w))
        expect(matchesMaxMin(VIEW_MQ, w)).toBe(!matchesMaxMin(`(${wideVariant})`, w))
      }),
    )
  })

  it('TABLET_MQ hanya cocok pada rentang 700..1023 px', () => {
    expect(matchesMaxMin(TABLET_MQ, 699)).toBe(false)
    expect(matchesMaxMin(TABLET_MQ, 700)).toBe(true)
    expect(matchesMaxMin(TABLET_MQ, 900)).toBe(true)
    expect(matchesMaxMin(TABLET_MQ, 1023)).toBe(true)
    expect(matchesMaxMin(TABLET_MQ, 1024)).toBe(false)
  })

  it('clampSideWidth selalu berada dalam [SIDE_MIN, sideMax(vw)] untuk semua lebar', () => {
    fc.assert(
      fc.property(fc.integer({ min: -500, max: 4000 }), fc.integer({ min: 100, max: 4000 }), (w, vw) => {
        const clamped = clampSideWidth(w, vw)
        expect(clamped).toBeGreaterThanOrEqual(SIDE_MIN)
        expect(clamped).toBeLessThanOrEqual(sideMax(vw))
      }),
    )
  })

  it('mengizinkan Escape dari input type=range tetapi tetap menahan tombol lain dan input teks', () => {
    const range = document.createElement('input')
    range.type = 'range'
    const text = document.createElement('input')
    text.type = 'text'
    const textarea = document.createElement('textarea')
    const select = document.createElement('select')

    expect(shouldIgnoreTwinKey(range, 'Escape')).toBe(false)
    expect(shouldIgnoreTwinKey(range, '/')).toBe(true)
    expect(shouldIgnoreTwinKey(range, '[')).toBe(true)
    expect(shouldIgnoreTwinKey(text, 'Escape')).toBe(true)
    expect(shouldIgnoreTwinKey(textarea, 'Escape')).toBe(true)
    expect(shouldIgnoreTwinKey(select, 'Escape')).toBe(true)
    expect(shouldIgnoreTwinKey(document.body, 'Escape')).toBe(false)
  })

  it('pilihan Peta tersembunyi tidak menelan Escape saat tampilan Topologi aktif', () => {
    expect(shouldPetaConsumeEscape('topologi', true, 'd1')).toBe(false)
    expect(shouldPetaConsumeEscape('topologi', false, 'd1')).toBe(false)
    expect(shouldPetaConsumeEscape('peta', true, 'd1')).toBe(true)
    expect(shouldPetaConsumeEscape('peta', false, 'd1')).toBe(true)
    expect(shouldPetaConsumeEscape('peta', false, null)).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { DEFAULT_SECTION, type SectionRange, type SectionState } from '../../src/components/twin3dSection'
import { EXPLODE_MAX } from '../../src/links'
import {
  TWIN_COLOR_MODES,
  TWIN_VIEW_MODES,
  VIEW_ID_MAX,
  VIEW_LEVEL_MAX,
  VIEW_PITCH_MAX,
  VIEW_ZOOM_MAX,
  VIEW_ZOOM_MIN,
  decodeTwinView,
  encodeTwinView,
  mergeTwinViewQuery,
  normalizeTwinView,
  resolveTwinView,
  type TraceSel,
  type TwinViewState,
} from '../../src/twinView'

const safeIdArb = fc.stringMatching(/^[a-zA-Z0-9._-]{1,40}$/)
const traceArb: fc.Arbitrary<TraceSel | null> = fc.oneof(
  fc.constant(null),
  fc.record({ kind: fc.constantFrom('dev' as const, 'cable' as const), id: safeIdArb }),
)
const sectionRangeArb: fc.Arbitrary<SectionRange> = fc.record({
  on: fc.boolean(),
  min: fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
  max: fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
})
const sectionArb: fc.Arbitrary<SectionState> = fc.record({
  active: fc.boolean(),
  box: fc.boolean(),
  x: sectionRangeArb,
  y: sectionRangeArb,
  z: sectionRangeArb,
})
const viewStateArb: fc.Arbitrary<TwinViewState> = fc.record({
  bid: fc.oneof(fc.constant(''), safeIdArb),
  level: fc.integer({ min: 0, max: VIEW_LEVEL_MAX }),
  is3d: fc.boolean(),
  mode: fc.constantFrom(...TWIN_VIEW_MODES),
  explode: fc.double({ min: 0, max: EXPLODE_MAX, noNaN: true, noDefaultInfinity: true }),
  showCoverage: fc.boolean(),
  showLinks: fc.boolean(),
  traceSel: traceArb,
  center: fc.tuple(
    fc.double({ min: -180, max: 180, noNaN: true, noDefaultInfinity: true }),
    fc.double({ min: -90, max: 90, noNaN: true, noDefaultInfinity: true }),
  ),
  zoom: fc.double({ min: VIEW_ZOOM_MIN, max: VIEW_ZOOM_MAX, noNaN: true, noDefaultInfinity: true }),
  pitch: fc.double({ min: 0, max: VIEW_PITCH_MAX, noNaN: true, noDefaultInfinity: true }),
  bearing: fc.double({ min: -180, max: 180, noNaN: true, noDefaultInfinity: true }),
  colorMode: fc.constantFrom(...TWIN_COLOR_MODES),
  section: fc.oneof(fc.constant(DEFAULT_SECTION), sectionArb),
}).map(normalizeTwinView)

describe('properti kodek TwinView (src/twinView.ts)', () => {
  it('round-trip: resolveTwinView(decodeTwinView(encodeTwinView(v))) === v untuk semua state sah', () => {
    fc.assert(
      fc.property(viewStateArb, (v) => {
        const qs = encodeTwinView(v)
        const decoded = decodeTwinView(qs)
        expect(resolveTwinView(decoded)).toEqual(v)
        if (v.bid && v.traceSel) expect(decoded).toEqual(v)
      }),
      { numRuns: 200 },
    )
  })

  it('decodeTwinView tidak pernah melempar pada string acak dan semua hasil selalu dalam batas ketat', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), (raw) => {
        const d = decodeTwinView(raw)
        expect(typeof d).toBe('object')
        if (d.bid !== undefined) expect(d.bid.length).toBeGreaterThan(0)
        if (d.bid !== undefined) expect(d.bid.length).toBeLessThanOrEqual(VIEW_ID_MAX)
        if (d.level !== undefined) {
          expect(Number.isInteger(d.level)).toBe(true)
          expect(d.level).toBeGreaterThanOrEqual(0)
          expect(d.level).toBeLessThanOrEqual(VIEW_LEVEL_MAX)
        }
        if (d.mode !== undefined) expect(TWIN_VIEW_MODES).toContain(d.mode)
        if (d.explode !== undefined) {
          expect(d.explode).toBeGreaterThanOrEqual(0)
          expect(d.explode).toBeLessThanOrEqual(EXPLODE_MAX)
        }
        if (d.center !== undefined) {
          expect(d.center[0]).toBeGreaterThanOrEqual(-180)
          expect(d.center[0]).toBeLessThanOrEqual(180)
          expect(d.center[1]).toBeGreaterThanOrEqual(-90)
          expect(d.center[1]).toBeLessThanOrEqual(90)
        }
        if (d.zoom !== undefined) {
          expect(d.zoom).toBeGreaterThanOrEqual(VIEW_ZOOM_MIN)
          expect(d.zoom).toBeLessThanOrEqual(VIEW_ZOOM_MAX)
        }
        if (d.pitch !== undefined) {
          expect(d.pitch).toBeGreaterThanOrEqual(0)
          expect(d.pitch).toBeLessThanOrEqual(VIEW_PITCH_MAX)
        }
        if (d.bearing !== undefined) {
          expect(d.bearing).toBeGreaterThanOrEqual(-180)
          expect(d.bearing).toBeLessThanOrEqual(180)
        }
        if (d.colorMode !== undefined) expect(TWIN_COLOR_MODES).toContain(d.colorMode)
        if (d.section !== undefined) {
          for (const ax of [d.section.x, d.section.y, d.section.z]) {
            expect(ax.min).toBeGreaterThanOrEqual(0)
            expect(ax.max).toBeLessThanOrEqual(1)
            expect(ax.min).toBeLessThanOrEqual(ax.max)
          }
        }
      }),
      { numRuns: 300 },
    )
  })

  it('nilai asing atau di luar batas diabaikan (bukan dipercaya/diklem)', () => {
    const bad = '?b=' + 'a'.repeat(81) + '&floor=-1&3d=true&m=xray&ex=9&cov=yes&lnk=2&tr=x:123&lat=91&lng=181&z=25&p=86&br=181&cm=rgb&sec=1_0_1_0_1.5_0_0_1_0_0_1&asing=1'
    expect(decodeTwinView(bad)).toEqual({})
    expect(decodeTwinView('?floor=1.5&z=0&ex=-0.1&p=-1&br=-181&tr=d:&sec=1_0_1_0.8_0.2_0_0_1_0_0_1')).toEqual({})
    expect(decodeTwinView('?lat=-7.05')).toEqual({}) // tanpa lng → diabaikan
  })

  it('kompatibel mundur dengan URL lama (?b=&floor=&lat=&lng=&z=) dan mergeTwinViewQuery mempertahankan param lain', () => {
    expect(decodeTwinView('?b=gedung-a')).toEqual({ bid: 'gedung-a' })
    expect(decodeTwinView('?b=gedung-a&floor=2&lat=-7.05281&lng=110.43417&z=19')).toEqual({
      bid: 'gedung-a',
      level: 2,
      center: [110.43417, -7.05281],
      zoom: 19,
    })
    expect(decodeTwinView('?lat=-7.05&lng=110.43')).toEqual({ center: [110.43, -7.05] })
    const merged = mergeTwinViewQuery('?view=peta&node=sw-1&b=lama', { bid: 'gedung-a', is3d: true, mode: 'tembus' })
    const q = new URLSearchParams(merged)
    expect(q.get('view')).toBe('peta')
    expect(q.get('node')).toBe('sw-1')
    expect(q.get('b')).toBe('gedung-a')
    expect(q.get('3d')).toBe('1')
    expect(q.get('m')).toBe('tembus')
  })
})

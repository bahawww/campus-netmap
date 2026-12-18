// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bbox, type Pt } from '../../src/geo'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati agar komponen jalan lokal
vi.stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { campusBearing } = await import('../../src/screens/MapPanel')
const { AlarmSplit } = await import('../../src/screens/AlarmSplit')
type Alarm = import('../../src/alarms').Alarm
type AlarmState = import('../../src/alarms').AlarmState

afterEach(cleanup)

describe('regress-b: regresi peta & render alarm', () => {
  it('12cdf63: untuk himpunan bbox acak, rasio aspek tampilan >= rasio tanpa rotasi (dan memutar 90° saat memanjang utara-selatan)', () => {
    const footprintArb = fc.record({
      x0: fc.double({ min: -170, max: 170, noNaN: true }),
      y0: fc.double({ min: -60, max: 60, noNaN: true }),
      w: fc.double({ min: 1e-4, max: 0.05, noNaN: true }),
      h: fc.double({ min: 1e-4, max: 0.05, noNaN: true }),
      boxes: fc.array(
        fc.record({
          u0: fc.double({ min: 0, max: 0.9, noNaN: true }),
          v0: fc.double({ min: 0, max: 0.9, noNaN: true }),
          du: fc.double({ min: 0.01, max: 0.1, noNaN: true }),
          dv: fc.double({ min: 0.01, max: 0.1, noNaN: true }),
        }),
        { minLength: 1, maxLength: 6 },
      ),
    })

    fc.assert(
      fc.property(footprintArb, ({ x0, y0, w, h, boxes }) => {
        // Gabungkan himpunan bbox acak (termasuk 2 pojok footprint agar rasio aspek keseluruhan acak penuh)
        const pts: Pt[] = [
          [x0, y0],
          [x0 + w, y0 + h],
          ...boxes.flatMap((b): Pt[] => [
            [x0 + b.u0 * w, y0 + b.v0 * h],
            [x0 + Math.min(1, b.u0 + b.du) * w, y0 + Math.min(1, b.v0 + b.dv) * h],
          ]),
        ]
        const comb = bbox(pts)
        const bounds: [[number, number], [number, number]] = [
          [comb.minX, comb.minY],
          [comb.maxX, comb.maxY],
        ]
        const dx = (comb.maxX - comb.minX) * Math.cos((((comb.minY + comb.maxY) / 2) * Math.PI) / 180)
        const dy = comb.maxY - comb.minY
        const unrotated = dx / dy
        const bearing = campusBearing(bounds)
        const displayed = bearing === 90 ? dy / dx : dx / dy

        expect(displayed).toBeGreaterThanOrEqual(unrotated)
        if (dy > 1.4 * dx + 1e-12) {
          expect(bearing).toBe(90)
          expect(displayed).toBeGreaterThan(unrotated)
        } else if (dy < 1.4 * dx - 1e-12) {
          expect(bearing).toBe(0)
        }
      }),
      { numRuns: 200 },
    )
  })

  it('b8fd241: tidak ada text node "0" untuk kombinasi acak status alarm di AlarmSplit', () => {
    const stateArb = fc.constantFrom<AlarmState>('open', 'ack', 'resolved')
    const alarmCaseArb = fc.record({
      state: stateArb,
      suppressed: fc.constantFrom(0, 1),
      escalations: fc.integer({ min: 0, max: 5 }),
      edit: fc.boolean(),
      note: fc.constantFrom(null, '', 'Sedang ditangani'),
      hasParent: fc.boolean(),
      kidCount: fc.integer({ min: 0, max: 3 }),
      kind: fc.constantFrom('down', 'high_latency', 'packet_loss'),
    })

    fc.assert(
      fc.property(alarmCaseArb, ({ state, suppressed, escalations, edit, note, hasParent, kidCount, kind }) => {
        const main: Alarm = {
          id: 10,
          device: 'sw-core',
          name: 'SW-Core',
          kind,
          opened: 1_000_000,
          state,
          ack_by: state === 'ack' ? 'admin' : null,
          ack_at: state === 'ack' ? 1_060_000 : null,
          resolved_at: state === 'resolved' ? 1_120_000 : null,
          note,
          suppressed,
          parent: hasParent ? 1 : null,
          escalations,
        }
        const parentAlarm: Alarm[] = hasParent
          ? [{ ...main, id: 1, device: 'rt-1', name: 'RT-1', parent: null, suppressed: 0, escalations: 0 }]
          : []
        const kids: Alarm[] = Array.from({ length: kidCount }, (_, i) => ({
          ...main,
          id: 20 + i,
          device: `ap-${i + 1}`,
          name: `AP-${i + 1}`,
          parent: main.id,
          suppressed: 0,
          escalations: 0,
        }))
        const all = [...parentAlarm, main, ...kids]

        try {
          const { container } = render(
            <AlarmSplit
              rows={all}
              all={all}
              selectedId={main.id}
              edit={edit}
              now={1_200_000}
              search=""
              listHeader={null}
              listState={null}
              empty={null}
              loaded
              onDone={() => {}}
              onManageMaint={() => {}}
              onClose={() => {}}
            />,
          )

          const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
          const strayZeros: string[] = []
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const txt = node.textContent ?? ''
            if (txt.trim() === '0') strayZeros.push(txt)
          }
          expect(strayZeros).toEqual([])

          const hasMaintNotice = container.textContent?.includes('Diredam oleh jendela pemeliharaan') ?? false
          expect(hasMaintNotice).toBe(suppressed !== 0 && state !== 'resolved')
        } finally {
          cleanup()
        }
      }),
      { numRuns: 60 },
    )
  }, 30_000) // render halaman memuat seluruh pohon modul layar dan src/ui: ~4,5 dtk sendirian, lebih di bawah beban paralel
})

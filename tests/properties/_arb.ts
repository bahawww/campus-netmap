import fc from 'fast-check'
import { mPerDeg, rectRing, rotatePt, type Pt } from '../../src/geo'

// Generator bersama untuk uji properti campus-netmap (skala kampus dekat Jawa Tengah)
export const ORIGIN: Pt = [110.43, -7.05]

export const arbOrigin: fc.Arbitrary<Pt> = fc.tuple(
  fc.double({ min: 110.40, max: 110.46, noNaN: true }),
  fc.double({ min: -7.08, max: -7.02, noNaN: true }),
)

// Persegi panjang terorientasi sumbu dengan lebar & tinggi dalam meter
export const arbAxisRect = (minM = 2, maxM = 40): fc.Arbitrary<Pt[]> =>
  fc.tuple(
    arbOrigin,
    fc.double({ min: minM, max: maxM, noNaN: true }),
    fc.double({ min: minM, max: maxM, noNaN: true }),
  ).map(([c, w, h]) => {
    const m = mPerDeg(c[1])
    const dx = w / 2 / m.x
    const dy = h / 2 / m.y
    return rectRing([c[0] - dx, c[1] - dy], [c[0] + dx, c[1] + dy])
  })

// Persegi panjang dengan rotasi acak
export const arbRotatedRect = (minM = 2, maxM = 40): fc.Arbitrary<Pt[]> =>
  fc.tuple(
    arbAxisRect(minM, maxM),
    fc.double({ min: -180, max: 180, noNaN: true }),
  ).map(([r, deg]) => {
    const cx = (r[0][0] + r[2][0]) / 2
    const cy = (r[0][1] + r[2][1]) / 2
    const c: Pt = [cx, cy]
    return r.map((p) => rotatePt(p, c, deg))
  })

// Poligon bentuk-L sederhana dengan ukuran acak dalam meter
export const arbLShape = (): fc.Arbitrary<Pt[]> =>
  fc.tuple(
    arbOrigin,
    fc.double({ min: 6, max: 25, noNaN: true }),
    fc.double({ min: 6, max: 25, noNaN: true }),
    fc.double({ min: 0.25, max: 0.65, noNaN: true }),
    fc.double({ min: 0.25, max: 0.65, noNaN: true }),
  ).map(([o, W, H, fx, fy]) => {
    const m = mPerDeg(o[1])
    const w1 = W * fx
    const h1 = H * fy
    const P = (x: number, y: number): Pt => [o[0] + x / m.x, o[1] + y / m.y]
    return [P(0, 0), P(W, 0), P(W, h1), P(w1, h1), P(w1, H), P(0, H)]
  })

// Poligon bintang sederhana (konveks atau konkaf, bebas potong-diri)
export const arbStarPoly = (minPts = 4, maxPts = 10): fc.Arbitrary<Pt[]> =>
  fc.tuple(
    arbOrigin,
    fc.integer({ min: minPts, max: maxPts }),
  ).chain(([c, n]) =>
    fc.array(fc.double({ min: 2, max: 20, noNaN: true }), { minLength: n, maxLength: n }).map((radii) => {
      const m = mPerDeg(c[1])
      return radii.map((r, i): Pt => {
        const th = (i / n) * Math.PI * 2
        return [c[0] + (Math.cos(th) * r) / m.x, c[1] + (Math.sin(th) * r) / m.y]
      })
    }),
  )

// Gedung donat: kotak luar 40x40 m dengan lubang dalam yang tidak menyentuh tepi luar
export const arbHoleyBuilding = (): fc.Arbitrary<{ origin: Pt; outline: Pt[]; holes: Pt[][] }> =>
  fc.tuple(
    arbOrigin,
    fc.double({ min: 8, max: 18, noNaN: true }),
    fc.double({ min: 8, max: 18, noNaN: true }),
  ).map(([c, hw, hh]) => {
    const m = mPerDeg(c[1])
    const P = (x: number, y: number): Pt => [c[0] + x / m.x, c[1] + y / m.y]
    const outline = rectRing(P(-20, -20), P(20, 20))
    const hole = rectRing(P(-hw / 2, -hh / 2), P(hw / 2, hh / 2))
    return { origin: c, outline, holes: [hole] }
  })

export const closeRing = (pts: Pt[]): Pt[] => [...pts, pts[0]]

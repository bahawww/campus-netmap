// Tangga pintar: dari ukuran jejak (m) dan tinggi lantai ke lantai, hitung sendiri jumlah anak tangga, tinggi tanjakan (optrede),
// lebar injakan (antrede), bordes, dan bentuk yang paling nyaman. Pengguna tidak mengisi ukuran anak tangga.
// Modul murni tanpa impor: dipakai editor (src/stairs.ts) DAN server/MCP (server/mcpMap.ts), jadi hasilnya selalu sama.
//
// Acuan (lihat docs/stairs.md):
// - Permen PUPR 14/PRT/M/2017 Lampiran II: optrede 15–18 cm, antrede ≥ 30 cm, kemiringan ≤ 35°, bordes pada ketinggian tertentu.
// - Rumus Blondel 2R + G ≈ 63 cm (rentang nyaman 60–65 cm).
// - Bordes sedalam lebar lajur (minimal 0,9 m), satu lajur paling banyak 16 tanjakan sebelum perlu bordes.
// - Landai (ramp) maks. 1:12 (8,3%).

export type StairShape = 'straight' | 'landing' | 'u'
export type StairPref = StairShape | 'auto'

export const STAIR = {
  R_MAX: 0.18, R_MIN: 0.15, R_IDEAL: 0.17, // tanjakan (m)
  G_IDEAL: 0.3, G_MAX: 0.32, G_OK: 0.28, G_TIGHT: 0.22, // injakan (m): ideal PUPR, maks., masih nyaman, batas sangat curam
  LANE_OK: 1.0, LANE_MIN: 0.9, // lebar lajur (m)
  LANDING_MIN: 0.9, LANDING_MAX: 1.5, // kedalaman bordes (m) = lebar lajur, dibatasi
  FLIGHT_MAX: 16, // tanjakan per lajur sebelum perlu bordes
  WELL: 0.1, // celah tengah tangga U (m)
  RAMP_MAX: 1 / 12,
} as const

// Satu lajur anak tangga. t = posisi sepanjang jejak (0 = ujung bawah, 1 = ujung atas), w = posisi melintang (0..1).
// Jalan naik dari tA ke tB (tB bisa < tA untuk lajur kedua tangga U). risers tanjakan dari zA ke zB (m, relatif lantai bawah):
// injakan ke-j (1..risers−1) ada di [tA + (j−1)·g, tA + j·g] (searah jalan) dengan tinggi zA + j·r; tanjakan terakhir naik ke bordes/lantai di tB.
export interface Flight { tA: number; tB: number; w0: number; w1: number; risers: number; zA: number; zB: number }
// Bidang datar: bordes antara (mid) atau sisa jejak yang rata dengan lantai atas (top)
export interface Landing { t0: number; t1: number; w0: number; w1: number; z: number; kind: 'mid' | 'top' }
export type StairFit = 'ok' | 'compact' | 'tight'
export interface StairLayout {
  shape: StairShape; pref: StairPref; ramp: boolean
  rise: number; lenM: number; widthM: number; laneM: number
  risers: number; riser: number; tread: number // total tanjakan satu lantai, tinggi tanjakan, lebar injakan (m)
  flights: Flight[]; landings: Landing[]
  fit: StairFit // ok = nyaman; compact = agak curam tetapi layak; tight = jejak terlalu kecil (tawarkan perbesar)
  need: { lenM: number; widthM: number } // ukuran jejak minimal untuk bentuk ini supaya nyaman (injakan 30 cm)
  slope: number // kemiringan rata-rata (tanjakan/injakan atau landai)
}

// Jumlah tanjakan untuk satu lantai: tinggi tanjakan sedekat mungkin ke 17 cm, tidak lebih dari 18 cm
export function riserCount(rise: number): number {
  if (!(rise > 0.01)) return 0
  let n = Math.max(1, Math.round(rise / STAIR.R_IDEAL))
  while (rise / n > STAIR.R_MAX + 1e-9) n++
  while (n > 1 && rise / n < STAIR.R_MIN - 1e-9 && rise / (n - 1) <= STAIR.R_MAX + 1e-9) n--
  return n
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
// Bagi tanjakan ke dua lajur: lajur pertama mendapat sisa ganjil
const split2 = (n: number): [number, number] => (n <= 1 ? [Math.max(n, 1), 0] : [Math.ceil(n / 2), Math.floor(n / 2)])

function build(shape: StairShape, lenM: number, widthM: number, rise: number, ramp: boolean, wellM?: number): StairLayout {
  const L = Number.isFinite(lenM) ? Math.max(lenM, 0.01) : 0.01
  const W = Number.isFinite(widthM) ? Math.max(widthM, 0.01) : 0.01
  const H = Number.isFinite(rise) && rise > 0 ? rise : 0
  const n = ramp ? 0 : riserCount(H)
  const r = n ? H / n : 0
  const flights: Flight[] = [], landings: Landing[] = []
  const T = (m: number) => m / L // meter sepanjang jejak → pecahan
  let g = 0, laneM = W, needLen = 0, needW = 0
  if (shape === 'u') {
    const well = wellM !== undefined ? clamp(wellM, 0, W * 0.6) : Math.min(STAIR.WELL, W * 0.06), wl = (W - well) / 2
    laneM = wl
    const [n1, n2] = ramp ? [0, 0] : split2(n)
    const lane = W > 0 ? wl / W : 0.5
    const dMin = clamp(wl, STAIR.LANDING_MIN, STAIR.LANDING_MAX)
    const tr = Math.max(n1 - 1, 1)
    if (ramp) {
      const run = L > dMin + 0.02 ? L - dMin : Math.max(L * 0.5, 0.005)
      flights.push({ tA: 0, tB: T(run), w0: 0, w1: lane, risers: 0, zA: 0, zB: H / 2 }, { tA: T(run), tB: 0, w0: 1 - lane, w1: 1, risers: 0, zA: H / 2, zB: H })
      if (L - run > 1e-6) landings.push({ t0: T(run), t1: 1, w0: 0, w1: 1, z: H / 2, kind: 'mid' })
      needLen = (H / 2) / STAIR.RAMP_MAX + dMin
    } else {
      g = Math.min((L - dMin) / tr, STAIR.G_MAX)
      if (g <= 0) g = L / (tr + 1) // jejak sangat pendek: tetap berbentuk, bordes menyempit
      const run1 = (n1 - 1) * g, run2 = Math.max(n2 - 1, 0) * g
      flights.push({ tA: 0, tB: T(run1), w0: 0, w1: lane, risers: n1, zA: 0, zB: n1 * r })
      landings.push({ t0: T(run1), t1: 1, w0: 0, w1: 1, z: n1 * r, kind: 'mid' })
      if (n2 > 0) {
        flights.push({ tA: T(run1), tB: T(run1 - run2), w0: 1 - lane, w1: 1, risers: n2, zA: n1 * r, zB: H })
        if (run1 - run2 > 0.02) landings.push({ t0: 0, t1: T(run1 - run2), w0: 1 - lane, w1: 1, z: H, kind: 'top' })
      }
      needLen = (n1 - 1) * STAIR.G_IDEAL + Math.max(STAIR.LANE_OK, STAIR.LANDING_MIN)
    }
    needW = 2 * STAIR.LANE_OK + STAIR.WELL
  } else if (shape === 'landing') {
    const dMin = clamp(W, STAIR.LANDING_MIN, 1.2)
    if (ramp) {
      const run = L > dMin + 0.02 ? (L - dMin) / 2 : L * 0.4
      flights.push({ tA: 0, tB: T(run), w0: 0, w1: 1, risers: 0, zA: 0, zB: H / 2 }, { tA: T(L - run), tB: 1, w0: 0, w1: 1, risers: 0, zA: H / 2, zB: H })
      if (L - 2 * run > 1e-6) landings.push({ t0: T(run), t1: T(L - run), w0: 0, w1: 1, z: H / 2, kind: 'mid' })
      needLen = H / STAIR.RAMP_MAX + dMin
    } else {
      const [n1, n2] = split2(n)
      const tr = Math.max(n1 - 1 + Math.max(n2 - 1, 0), 1)
      g = Math.min((L - dMin) / tr, STAIR.G_MAX)
      if (g <= 0) g = L / (tr + 1)
      const run1 = (n1 - 1) * g, run2 = Math.max(n2 - 1, 0) * g
      const d = clamp(L - run1 - run2, 0, Math.max(dMin, 2)), top = L - run1 - d - run2
      flights.push({ tA: 0, tB: T(run1), w0: 0, w1: 1, risers: n1, zA: 0, zB: n1 * r })
      landings.push({ t0: T(run1), t1: T(run1 + d), w0: 0, w1: 1, z: n1 * r, kind: 'mid' })
      if (n2 > 0) flights.push({ tA: T(run1 + d), tB: T(run1 + d + run2), w0: 0, w1: 1, risers: n2, zA: n1 * r, zB: H })
      if (top > 0.02) landings.push({ t0: T(L - top), t1: 1, w0: 0, w1: 1, z: H, kind: 'top' })
      needLen = (n1 - 1 + Math.max(n2 - 1, 0)) * STAIR.G_IDEAL + Math.max(dMin, STAIR.LANE_OK)
    }
    needW = STAIR.LANE_OK
  } else {
    if (ramp) {
      flights.push({ tA: 0, tB: 1, w0: 0, w1: 1, risers: 0, zA: 0, zB: H })
      needLen = H / STAIR.RAMP_MAX
    } else {
      const tr = Math.max(n - 1, 1)
      g = Math.min(L / tr, STAIR.G_MAX)
      const run = (n - 1) * g
      flights.push({ tA: 0, tB: T(run), w0: 0, w1: 1, risers: Math.max(n, 1), zA: 0, zB: H })
      if (L - run > 0.02) landings.push({ t0: T(run), t1: 1, w0: 0, w1: 1, z: H, kind: 'top' })
      needLen = (n - 1) * STAIR.G_IDEAL
    }
    needW = STAIR.LANE_OK
  }
  const maxRun = flights.reduce((m, f) => Math.max(m, Math.abs(f.tB - f.tA) * L), 0)
  const slope = ramp ? (maxRun > 1e-6 ? (H / maxRun) * (flights.length > 1 ? 0.5 : 1) : 0) : g > 0 ? r / g : 0
  const fit: StairFit = ramp
    ? slope <= STAIR.RAMP_MAX + 1e-9 ? 'ok' : slope <= 1 / 8 ? 'compact' : 'tight'
    : g >= STAIR.G_OK - 1e-9 && laneM >= STAIR.LANE_MIN - 1e-9 && Math.max(...flights.map((f) => f.risers)) <= STAIR.FLIGHT_MAX ? 'ok'
      : g >= STAIR.G_TIGHT - 1e-9 && laneM >= 0.7 ? 'compact' : 'tight'
  return { shape, pref: shape, ramp, rise: H, lenM: L, widthM: W, laneM, risers: n, riser: r, tread: g, flights, landings, fit, need: { lenM: Math.max(needLen, 0), widthM: needW }, slope }
}

// Nilai kenyamanan (makin kecil makin baik): injakan < 30 cm, lajur < 1 m, lajur > 16 tanjakan tanpa bordes
function penalty(l: StairLayout): number {
  // kelas lebih dulu: nyaman (ok) selalu menang dari agak curam (compact), dan keduanya menang dari tidak layak (tight)
  return (l.fit === 'tight' ? 2e4 : l.fit === 'compact' ? 1e4 : 0) + penaltyIn(l)
}
function penaltyIn(l: StairLayout): number {
  if (l.ramp) return Math.max(0, l.slope - STAIR.RAMP_MAX) * 2000 + Math.max(0, STAIR.LANE_OK - l.laneM) * 400
  const maxFlight = Math.max(0, ...l.flights.map((f) => f.risers))
  return Math.max(0, STAIR.G_IDEAL - l.tread) * 1000 + Math.max(0, STAIR.LANE_OK - l.laneM) * 400 + Math.max(0, maxFlight - STAIR.FLIGHT_MAX) * 10
}
const ORDER: StairShape[] = ['u', 'landing', 'straight'] // seri: U paling hemat tempat dan menumpuk rapi antar lantai

// Tata letak satu lantai tangga. pref 'auto' = pilih bentuk dengan nilai kenyamanan terbaik.
// wellM = lebar celah tengah tangga U yang sudah digambar (tangga dirakit dari potongan, server/stairMerge.ts); kosong = celah 10 cm.
export function stairLayout(lenM: number, widthM: number, rise: number, pref: StairPref = 'auto', ramp = false, wellM?: number): StairLayout {
  if (pref !== 'auto') return build(pref, lenM, widthM, rise, ramp, wellM)
  let best: StairLayout | null = null, bp = Infinity
  for (const s of ORDER) {
    const l = build(s, lenM, widthM, rise, ramp, wellM), p = penalty(l)
    if (p < bp - 1e-6) { best = l; bp = p }
  }
  return { ...best!, pref: 'auto' }
}

// Ukuran jejak (panjang × lebar, m) yang disarankan untuk satu lantai setinggi `rise`: bentuk U, lajur 1,2 m, injakan 30 cm
export function idealFootprint(rise: number, pref: StairPref = 'auto', ramp = false): { lenM: number; widthM: number; shape: StairShape } {
  const shape: StairShape = pref === 'auto' ? 'u' : pref
  const n = ramp ? 0 : riserCount(rise)
  const lane = 1.2
  if (ramp) {
    const run = (shape === 'straight' ? rise : rise / 2) / STAIR.RAMP_MAX
    return shape === 'u' ? { lenM: run + lane, widthM: 2 * lane + STAIR.WELL, shape } : shape === 'landing' ? { lenM: 2 * run + lane, widthM: lane, shape } : { lenM: run, widthM: lane, shape }
  }
  const [n1, n2] = split2(n)
  if (shape === 'u') return { lenM: (n1 - 1) * STAIR.G_IDEAL + lane, widthM: 2 * lane + STAIR.WELL, shape }
  if (shape === 'landing') return { lenM: (n1 - 1 + Math.max(n2 - 1, 0)) * STAIR.G_IDEAL + lane, widthM: lane, shape }
  return { lenM: Math.max(n - 1, 1) * STAIR.G_IDEAL, widthM: lane, shape }
}

// Peringatan untuk agen MCP / validate_map: hanya bila jejak benar-benar tidak layak (injakan < 22 cm atau lajur < 70 cm).
// Editor tidak menampilkan peringatan; panel tangga menawarkan "Perbesar otomatis" saja.
export function stairNote(l: StairLayout): string {
  if (l.fit !== 'tight') return ''
  const f = (x: number) => x.toFixed(1).replace('.', ',')
  return `jejak ${f(l.lenM)} × ${f(l.widthM)} m terlalu kecil untuk ${l.ramp ? 'landai' : 'tangga'} setinggi ${f(l.rise)} m; disarankan minimal ${f(l.need.lenM)} × ${f(l.need.widthM)} m`
}

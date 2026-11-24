// Meredam peta dasar supaya data (gedung, status) yang menonjol: warna dikurangi saturasinya dan dicerahkan.
// Hanya string warna literal (#hex, rgb(), hsl()) yang disentuh, termasuk di dalam ekspresi dan stop.
const SAT = 0.8 // sisa saturasi
const LIGHT = 0.12 // porsi menuju putih
const TINT = 0.2 // porsi menuju biru dingin, supaya peta tidak krem/abu
const COOL = [214, 228, 255]

const hsl2rgb = (h: number, s: number, l: number): [number, number, number] => {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => { const k = (n + h / 30) % 12; return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255 }
  return [f(0), f(8), f(4)]
}
function parse(s: string): [number, number, number, number] | null {
  let m = /^#([0-9a-f]{3,8})$/i.exec(s)
  if (m) {
    let h = m[1]
    if (h.length < 6) h = [...h].map((c) => c + c).join('')
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1]
  }
  m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(s)
  if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]]
  m = /^hsla?\(\s*([\d.]+)[,\s]+([\d.]+)%[,\s]+([\d.]+)%(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(s)
  if (m) return [...hsl2rgb(+m[1], +m[2] / 100, +m[3] / 100), m[4] === undefined ? 1 : +m[4]]
  return null
}
const mute = (s: string) => {
  const c = parse(s)
  if (!c) return s
  const [r, g, b, a] = c
  const y = 0.299 * r + 0.587 * g + 0.114 * b
  const out = [r, g, b].map((v, i) => Math.round(((y + (v - y) * SAT) * (1 - LIGHT) + 255 * LIGHT) * (1 - TINT) + COOL[i] * TINT))
  return `rgba(${out[0]},${out[1]},${out[2]},${a})`
}
const walk = (v: unknown): unknown =>
  typeof v === 'string' ? mute(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v

export function muteStyleLayer<T extends { paint?: Record<string, unknown> }>(l: T): T {
  if (!l.paint) return l
  const paint = Object.fromEntries(Object.entries(l.paint).map(([k, v]) => [k, /color$/.test(k) ? walk(v) : v]))
  return { ...l, paint }
}

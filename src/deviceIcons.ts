import type { Map as MLMap } from 'maplibre-gl'
import type { MapPalette } from './mapPalette'

const SHAPES = ['router', 'switch', 'ap', 'server', 'firewall', 'other'] as const
type ShapeKind = (typeof SHAPES)[number]

// Kanvas 80×80 dengan margin 8px di tiap sisi untuk jarak SDF ±8px + stroke hollow 9px;
// bentuk utama ±56px tekstur / pixelRatio 2.5 = 22.4px logis -> icon-size 0.625 / 0.714 / 0.804 = 14 / 16 / 18px bentuk terlihat.
const INNER = 64
const PAD = 8
const SIZE = INNER + PAD * 2
const SDF_RADIUS = 8
const INF = 1e20

function traceShape(ctx: CanvasRenderingContext2D, kind: ShapeKind) {
  ctx.beginPath()
  if (kind === 'router') {
    ctx.arc(32, 32, 28, 0, Math.PI * 2)
  } else if (kind === 'switch') {
    ctx.roundRect(6, 6, 52, 52, 6)
  } else if (kind === 'ap') {
    ctx.moveTo(32, 4)
    ctx.lineTo(58, 57)
    ctx.quadraticCurveTo(32, 49, 6, 57)
    ctx.closePath()
  } else if (kind === 'server') {
    ctx.roundRect(12, 4, 40, 56, 5)
  } else if (kind === 'firewall') {
    ctx.moveTo(32, 4)
    ctx.lineTo(57, 13)
    ctx.lineTo(57, 30)
    ctx.quadraticCurveTo(55, 50, 32, 60)
    ctx.quadraticCurveTo(9, 50, 7, 30)
    ctx.lineTo(7, 13)
    ctx.closePath()
  } else {
    ctx.moveTo(32, 4)
    ctx.lineTo(60, 32)
    ctx.lineTo(32, 60)
    ctx.lineTo(4, 32)
    ctx.closePath()
  }
}

// Piktogram di dalam wadah (Ikon H, sama dengan DeviceIcon.tsx dalam kanvas 64×64); dipahat keluar dari bentuk padat
const PICTOGRAM: Record<ShapeKind, string> = {
  router: 'M18 26h26M37 19l7 7-7 7M46 40H20M27 33l-7 7 7 7',
  switch: 'M18 24v16M27 24v16M37 24v16M46 24v16',
  ap: 'M24 40q8-8 16 0M32 47v1',
  server: 'M24 19h16M24 30h16M32 47v1',
  firewall: 'M14 26h36M16 40h32M32 12v14M23 26v14M41 26v14M32 40v14',
  other: '',
}

// Transformasi jarak Euclidean 1D (Felzenszwalb & Huttenlocher)
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  v[0] = 0
  z[0] = -INF
  z[1] = INF
  let k = 0
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = INF
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    const dx = q - v[k]
    d[q] = dx * dx + f[v[k]]
  }
}

function edt2d(grid: Float64Array, n: number) {
  const f = new Float64Array(n)
  const d = new Float64Array(n)
  const v = new Int32Array(n)
  const z = new Float64Array(n + 1)
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) f[y] = grid[y * n + x]
    edt1d(f, n, d, v, z)
    for (let y = 0; y < n; y++) grid[y * n + x] = d[y]
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) f[x] = grid[y * n + x]
    edt1d(f, n, d, v, z)
    for (let x = 0; x < n; x++) grid[y * n + x] = Math.sqrt(d[x])
  }
}

function toSdf(img: ImageData): ImageData {
  const n = img.width
  const total = n * n
  const outer = new Float64Array(total)
  const inner = new Float64Array(total)
  for (let i = 0; i < total; i++) {
    const a = img.data[i * 4 + 3] / 255
    if (a >= 1) {
      outer[i] = 0
      inner[i] = INF
    } else if (a <= 0) {
      outer[i] = INF
      inner[i] = 0
    } else {
      const d = 0.5 - a
      outer[i] = d > 0 ? d * d : 0
      inner[i] = d < 0 ? d * d : 0
    }
  }
  edt2d(outer, n)
  edt2d(inner, n)
  const out = new ImageData(n, n)
  for (let i = 0; i < total; i++) {
    const signedDist = inner[i] - outer[i]
    const alpha = Math.max(0, Math.min(255, Math.round((0.75 + signedDist / SDF_RADIUS) * 255)))
    const p = i * 4
    out.data[p] = 255
    out.data[p + 1] = 255
    out.data[p + 2] = 255
    out.data[p + 3] = alpha
  }
  return out
}

function drawGlyph(kind: ShapeKind, variant: 'solid' | 'hollow' | 'notch'): ImageData {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })! // dibaca getImageData: tanpa ini tiap baca menunggu GPU
  ctx.clearRect(0, 0, SIZE, SIZE)
  ctx.translate(PAD, PAD)
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#ffffff'

  if (variant === 'hollow') {
    traceShape(ctx, kind)
    ctx.lineWidth = 9
    ctx.lineCap = 'butt'
    ctx.lineJoin = 'round'
    ctx.setLineDash([12, 8])
    ctx.stroke()
  } else {
    traceShape(ctx, kind)
    ctx.fill()
    if (PICTOGRAM[kind]) {
      ctx.save()
      ctx.globalCompositeOperation = 'destination-out'
      ctx.lineWidth = 6
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke(new Path2D(PICTOGRAM[kind]))
      ctx.restore()
    }
    if (variant === 'notch') {
      // Takik "!" di kanan atas agar peringatan terbaca tanpa warna (PLAN.md §3.2, §5)
      ctx.save()
      ctx.globalCompositeOperation = 'destination-out'
      ctx.beginPath()
      ctx.arc(50, 14, 13, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.roundRect(47.5, 5, 5, 11, 2.5)
      ctx.fill()
      ctx.beginPath()
      ctx.arc(50, 20, 2.7, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return toSdf(ctx.getImageData(0, 0, SIZE, SIZE))
}

function drawHatch(color: string, alpha: number): ImageData {
  const S = 16
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d', { willReadFrequently: true })! // dibaca getImageData: tanpa ini tiap baca menunggu GPU
  ctx.clearRect(0, 0, S, S)
  ctx.strokeStyle = color
  ctx.globalAlpha = alpha
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let o = -S; o <= S * 2; o += 8) {
    ctx.moveTo(o, S)
    ctx.lineTo(o + S, 0)
  }
  ctx.stroke()
  return ctx.getImageData(0, 0, S, S)
}

// Pelat label: persegi bulat warna halo, bisa direntang (icon-text-fit) agar kabel tampak berhenti di tepi label, bukan menembus huruf
function drawPlate(color: string): ImageData {
  const S = 48, R = 10
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d', { willReadFrequently: true })! // dibaca getImageData: tanpa ini tiap baca menunggu GPU
  ctx.clearRect(0, 0, S, S)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(0, 0, S, S, R)
  ctx.fill()
  return ctx.getImageData(0, 0, S, S)
}

export function ensureMapImages(map: MLMap, pal: MapPalette) {
  for (const kind of SHAPES) {
    const variants: ['solid' | 'hollow' | 'notch', string][] = [
      ['solid', `dev-${kind}`],
      ['hollow', `dev-${kind}-hollow`],
      ['notch', `dev-${kind}-notch`],
    ]
    for (const [v, id] of variants) {
      if (!map.hasImage(id)) map.addImage(id, drawGlyph(kind, v), { sdf: true, pixelRatio: 2.5 })
    }
  }
  const hatches: [string, string, number][] = [
    ['hatch-down', pal.sig.down, 0.35],
    ['hatch-unknown', pal.sig.unknown, 0.25],
  ]
  for (const [id, color, alpha] of hatches) {
    const img = drawHatch(color, alpha)
    if (map.hasImage(id)) map.updateImage(id, img)
    else map.addImage(id, img, { pixelRatio: 1 })
  }
  const plate = drawPlate(pal.room.halo)
  if (map.hasImage('label-plate')) map.updateImage('label-plate', plate)
  else map.addImage('label-plate', plate, { pixelRatio: 2, stretchX: [[12, 36]], stretchY: [[12, 36]], content: [8, 6, 40, 42] })
}

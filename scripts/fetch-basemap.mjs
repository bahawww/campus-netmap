// Unduh peta dasar OpenFreeMap sekitar kampus ke public/basemap/<versi>/ dan style-nya ke src/basemapStyle.json.
// Aplikasi hanya membaca salinan ini, jadi browser tidak meminta apa pun ke server peta luar. Jalankan ulang untuk memperbarui data OSM:
//   node scripts/fetch-basemap.mjs
// shortcut: hanya RADIUS tile z14 (~2,4 km per tile) di sekitar CENTER; ubah CENTER/RADIUS bila ada gedung di luar jangkauan itu.
import assert from 'node:assert/strict'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { gzipSync } from 'node:zlib'

const HOST = 'https://tiles.openfreemap.org'
const CENTER = [110.43417, -7.05281] // Politeknik Negeri Semarang, sama dengan MAX_BOUNDS di MapView.tsx
const RADIUS = 4
const MAX_Z = 14 // zoom data terdalam dari sumber; di atas itu MapLibre memperbesar tile z14
const OUT = 'public/basemap'

const get = async (url) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`)
  return r
}

// Tile MVT = deretan layer (field 3, tag 0x1a). Layer yang tidak digambar style (POI, nama jalan, nomor rumah) dibuang.
function varint(b, i) {
  let v = 0, mul = 1
  for (;;) { const c = b[i++]; v += (c & 127) * mul; mul *= 128; if (c < 128) return [v, i] }
}
function layerName(b, i, end) {
  while (i < end) {
    let tag, n
    ;[tag, i] = varint(b, i)
    ;[n, i] = varint(b, i)
    if (tag === 0x0a) return b.toString('utf8', i, i + n)
    if ((tag & 7) === 2) i += n
  }
  throw new Error('layer MVT tanpa nama')
}
function pruneTile(b, keep) {
  const out = []
  for (let i = 0; i < b.length;) {
    const start = i
    let tag, n
    ;[tag, i] = varint(b, i)
    assert.equal(tag, 0x1a, 'bukan tile MVT')
    ;[n, i] = varint(b, i)
    if (keep.has(layerName(b, i, i + n))) out.push(b.subarray(start, i + n))
    i += n
  }
  return Buffer.concat(out)
}

const style = await (await get(`${HOST}/styles/liberty`)).json()
const tilejson = await (await get(`${HOST}/planet`)).json()
const template = tilejson.tiles[0]
const version = template.split('/').at(-4)
assert.match(version, /^\w+$/)

// Label, bangunan 3D, raster Natural Earth (hanya z0-6), dan pola sprite tidak dipakai aplikasi
const layers = style.layers.filter((l) => !['symbol', 'fill-extrusion', 'raster'].includes(l.type) && !l.paint?.['fill-pattern'])
const keep = new Set(layers.map((l) => l['source-layer']).filter(Boolean))

const n = 2 ** MAX_Z, lat = (CENTER[1] * Math.PI) / 180
const cx = Math.floor(((CENTER[0] + 180) / 360) * n), cy = Math.floor(((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * n)
const x0 = cx - RADIUS, x1 = cx + RADIUS, y0 = cy - RADIUS, y1 = cy + RADIUS
const jobs = []
for (let z = 0; z <= MAX_Z; z++) {
  const d = 2 ** (MAX_Z - z)
  for (let x = Math.floor(x0 / d); x <= Math.floor(x1 / d); x++) for (let y = Math.floor(y0 / d); y <= Math.floor(y1 / d); y++) jobs.push([z, x, y])
}

// Semua tile diunduh dulu; salinan lama baru dihapus setelah lengkap
const tiles = [], total = jobs.length
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let j; (j = jobs.pop());) {
    const [z, x, y] = j
    const raw = Buffer.from(await (await get(template.replace('{z}', z).replace('{x}', x).replace('{y}', y))).arrayBuffer())
    tiles.push([`${OUT}/${version}/${z}/${x}/${y}.pbf`, gzipSync(pruneTile(raw, keep), { level: 9 })]) // disajikan dengan Content-Encoding: gzip (next.config.ts)
  }
}))
assert.equal(tiles.length, total)
rmSync(OUT, { recursive: true, force: true })
for (const [file, body] of tiles) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, body) }

// Disusutkan sedikit ke dalam supaya tepi bounds tidak memicu permintaan tile tetangga
const lng = (x) => (x / n) * 360 - 180, latOf = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI
const e = 1e-5
writeFileSync('src/basemapStyle.json', JSON.stringify({
  version: 8,
  sources: {
    openmaptiles: {
      type: 'vector',
      tiles: [`/basemap/${version}/{z}/{x}/{y}.pbf`],
      minzoom: 0,
      maxzoom: MAX_Z,
      bounds: [lng(x0) + e, latOf(y1 + 1) + e, lng(x1 + 1) - e, latOf(y0) - e],
      attribution: tilejson.attribution,
    },
  },
  layers,
}, null, 1) + '\n')
console.log(`${total} tile, ${(tiles.reduce((s, [, b]) => s + b.length, 0) / 1e6).toFixed(1)} MB, versi ${version}`)

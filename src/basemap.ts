import { useEffect, useMemo, useState } from 'react'
import type { StyleSpecification } from 'maplibre-gl'
import { MAP } from './mapPalette'

// Meredam peta dasar supaya data (gedung, status) yang menonjol: warna dikurangi saturasinya dan dicondongkan ke abu netral (--map-ground).
// Hanya string warna literal (#hex, rgb(), hsl()) yang disentuh, termasuk di dalam ekspresi dan stop.
const SAT = 0.3 // sisa saturasi (rendah agar basemap netral ala Apple Maps)
const LIGHT = 0.14
const TINT = 0.25
const WARM = MAP.light.groundRgb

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
function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2
  if (mx === mn) return [0, 0, l]
  const d = mx - mn, sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, sat, l]
}
// Mode gelap netral ala Apple Maps (selaras --map-ground #1A1A1C): daratan paling gelap, bangunan sedikit lebih terang, jalan abu
const darken = (s: string) => {
  const c = parse(s)
  if (!c) return s
  const [h, sat, l] = rgb2hsl(c[0], c[1], c[2])
  const neutral = sat < 0.15 || (h >= 15 && h <= 75)
  const [r, g, b] = hsl2rgb(neutral ? 240 : h, neutral ? 0.04 : Math.min(sat, 0.35) * 0.3, 0.075 + (1 - l) * 0.28)
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${c[3]})`
}
const ROAD = /road|highway|motorway|trunk|primary|secondary|tertiary|street|bridge|tunnel|service|path|link|ferry|aeroway/
const roadColor = (id: string, dark: boolean) => {
  const bm = (dark ? MAP.dark : MAP.light).basemap
  const major = /motorway|trunk|primary/.test(id)
  return /casing/.test(id) ? (major ? bm.roadMajorCasing : bm.roadMinorCasing) : major ? bm.roadMajor : bm.roadMinor
}
const mute = (s: string) => {
  const c = parse(s)
  if (!c) return s
  const [r, g, b, a] = c
  const y = 0.299 * r + 0.587 * g + 0.114 * b
  const out = [r, g, b].map((v, i) => Math.round(((y + (v - y) * SAT) * (1 - LIGHT) + 255 * LIGHT) * (1 - TINT) + WARM[i] * TINT))
  return `rgba(${out[0]},${out[1]},${out[2]},${a})`
}
const walk = (v: unknown, conv: (s: string) => string): unknown =>
  typeof v === 'string' ? conv(v) : Array.isArray(v) ? v.map((x) => walk(x, conv)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, conv)])) : v

// Detail peta dasar yang tidak dibutuhkan saat twin 3D aktif: jalan minor/layanan/jalur kaki/ramp (+casing), lapangan kecil, air kecil, batas admin tingkat rendah.
// Jalan utama, gedung, air besar, taman, dan rel tetap. Hanya dipakai di 3D; 2D tidak disentuh. Sumber draw call: K8 (basemap ~93% di 3D).
const DETAIL_3D = /^(road|bridge|tunnel)_(minor|street|service_track|path_pedestrian|link)(_casing)?$/
const DETAIL_3D_IDS = new Set(['landuse_pitch', 'landuse_track', 'waterway_other', 'boundary_3', 'boundary_disputed', 'road_area_pattern'])
// Dipanggil per layer non-background. Fokus gedung selalu menyembunyikan semua layer (perilaku lama).
export function basemapLayerHidden(id: string, mode: { focus: boolean; show3d: boolean }): boolean {
  if (mode.focus) return true
  return mode.show3d && (DETAIL_3D.test(id) || DETAIL_3D_IDS.has(id))
}

export function muteStyleLayer<T extends { paint?: Record<string, unknown> }>(l: T, dark = false): T {
  if (!l.paint) return l
  const conv = dark ? darken : mute
  const { id, type } = l as unknown as { id?: string; type?: string }
  const bm = (dark ? MAP.dark : MAP.light).basemap
  if (id === 'background') return { ...l, paint: { ...l.paint, 'background-color': bm.land } }
  if (id === 'building' && type === 'fill') {
    return { ...l, paint: { ...l.paint, 'fill-color': bm.building, 'fill-outline-color': bm.buildingOutline } }
  }
  // Jalan putih bertepi abu (terang) / abu di atas daratan gelap; air dan taman dari palet, sisanya diredam
  const road = type === 'line' && !!id && ROAD.test(id) && !/rail|boundary|oneway|arrow|label/.test(id)
  const fixed = type === 'fill' && !!id ? (/^water/.test(id) ? bm.water : /park|grass|wood|forest/.test(id) ? bm.park : null) : null
  const paint = Object.fromEntries(Object.entries(l.paint).map(([k, v]) => [k, road && k === 'line-color' ? roadColor(id!, dark) : fixed && k === 'fill-color' ? fixed : /color$/.test(k) ? walk(v, conv) : v]))
  return { ...l, paint }
}

// Glyph SDF Plus Jakarta Sans Bold di-host sendiri (public/fonts/glyphs, dibuat dari font fontsource dengan build_pbf_glyphs).
// Absolut karena MapLibre me-resolve URL glyph di worker.
const glyphsUrl = () => `${window.location.origin}/fonts/glyphs/{fontstack}/{range}.pbf`

// Cahaya 3D: dinding terarah supaya sisi gedung berbeda tingkat terang (anchor map = tetap saat peta diputar)
const styleLight = (dark: boolean) => { const l = (dark ? MAP.dark : MAP.light).b3d.light; return { anchor: 'map' as const, ...l } }
// Langit dan kabut horizon pada pitch miring (MapLibre sky)
export function styleSky(dark: boolean): StyleSpecification['sky'] {
  return dark
    ? { 'sky-color': '#0A0A0C', 'sky-horizon-blend': 0.55, 'horizon-color': '#1C1C20', 'horizon-fog-blend': 0.8, 'fog-color': '#141416', 'fog-ground-blend': 0.65 }
    : { 'sky-color': '#D6E4F2', 'sky-horizon-blend': 0.5, 'horizon-color': '#EEF2F7', 'horizon-fog-blend': 0.75, 'fog-color': '#F2F2F4', 'fog-ground-blend': 0.65 }
}
// Cadangan kalau style vektor gagal dimuat: raster OSM tipis
const makeFallbackStyle = (dark: boolean): StyleSpecification => {
  const pal = dark ? MAP.dark : MAP.light
  return {
    version: 8,
    glyphs: glyphsUrl(),
    sources: {
      osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© OpenStreetMap' },
    },
    light: styleLight(dark),
    sky: styleSky(dark),
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': pal.ground } },
      { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-opacity': pal.basemap.rasterOpacity } },
    ],
  }
}

// Basemap vektor OpenFreeMap: semua label dibuang (nama jalan, nama bangunan, POI, ikon, label lain) dan bangunan 3D dibuang
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
const STYLE_TIMEOUT_MS = 4_000
const KEEP_LABELS: string[] = [] // semua nama jalan disembunyikan; isi id layer (mis. 'highway-name-major') untuk menampilkan lagi
let cachedRawStyle: StyleSpecification | null = null
export function useBaseStyle(dark: boolean) {
  const [raw, setRaw] = useState<StyleSpecification | null>(() => cachedRawStyle)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (cachedRawStyle) {
      setRaw(cachedRawStyle)
      setFailed(false)
      return
    }
    let active = true
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), STYLE_TIMEOUT_MS)
    fetch(STYLE_URL, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        const j = (await r.json()) as Partial<StyleSpecification> | null
        if (!j || !Array.isArray(j.layers)) throw new Error('Style basemap tidak valid')
        return j as StyleSpecification
      })
      .then((style) => {
        cachedRawStyle = style
        if (active) setRaw(style)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
      .finally(() => {
        clearTimeout(timer)
      })
    return () => {
      active = false
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [])
  // Bangunan 3D (fill-extrusion) dibuang; bangunan 2D dipertahankan di semua zoom (aslinya hanya sampai zoom 14)
  return useMemo(() => {
    if (failed) return makeFallbackStyle(dark)
    const bm = (dark ? MAP.dark : MAP.light).basemap
    return raw && ({
      ...raw,
      light: styleLight(dark),
      sky: styleSky(dark),
      glyphs: glyphsUrl(), // label basemap dibuang; label kita memakai Plus Jakarta Sans
      layers: raw.layers
        .filter((l) => l.type !== 'fill-extrusion' && (l.type !== 'symbol' || KEEP_LABELS.includes(l.id)))
        .map((l) => muteStyleLayer(l.id === 'building' ? ({ ...l, maxzoom: 24, paint: { ...l.paint, 'fill-outline-color': bm.buildingOutline } } as typeof l) : l, dark)),
    } as StyleSpecification)
  }, [raw, failed, dark])
}

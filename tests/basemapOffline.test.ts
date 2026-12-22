import { existsSync, readFileSync } from 'node:fs'
import style from '../src/basemapStyle.json'

const src = style.sources.openmaptiles
const file = (z: number, x: number, y: number) => new URL(`../public${src.tiles[0].replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`)}`, import.meta.url)
const tx = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z)
const ty = (lat: number, z: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z)

describe('peta dasar offline', () => {
  it('style tidak menunjuk ke server luar dan tidak butuh sprite', () => {
    expect(src.tiles.every((t) => t.startsWith('/basemap/'))).toBe(true)
    expect(style).not.toHaveProperty('sprite')
    expect(JSON.stringify(style.layers)).not.toMatch(/https?:|"fill-pattern"|"icon-image"/)
    expect(readFileSync(new URL('../src/basemap.ts', import.meta.url), 'utf8')).not.toMatch(/https?:\/\//)
  })

  it('setiap tile di dalam bounds ada di public/basemap', () => {
    const [w, s, e, n] = src.bounds
    const missing: string[] = []
    for (let z = src.minzoom; z <= src.maxzoom; z++) {
      for (let x = tx(w, z); x <= tx(e, z); x++) for (let y = ty(n, z); y <= ty(s, z); y++) if (!existsSync(file(z, x, y))) missing.push(`${z}/${x}/${y}`)
    }
    expect(missing).toEqual([])
  })

  it('kampus ada di dalam bounds', () => {
    const [w, s, e, n] = src.bounds
    expect(110.43417 > w && 110.43417 < e && -7.05281 > s && -7.05281 < n).toBe(true)
  })
})

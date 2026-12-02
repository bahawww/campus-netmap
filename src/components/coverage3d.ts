import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import { COVERAGE_3D_OFF, type Coverage } from '../coverage'
import type { Pt } from '../geo'
import { EXPLODE_DEFAULT, explodeFactor } from '../links'
import type { MapPalette } from '../mapPalette'
import { EXPLODE_GLSL, localFrame } from './twin3dGeom'
import { acquireRenderer, beginFrame, releaseRenderer } from './twin3dRenderer'
import type { PlaneSpec } from './twin3dSection'

// Heatmap 3D halus (Mesh + DataTexture) memakai EXPLODE_GLSL agar mengikuti slider terurai tanpa bangun ulang geometri.
export const COVERAGE_3D_LAYER_ID = 'coverage-3d'
const HEATMAP_ALPHA = 165 // ~0.65 opasitas agar pelat lantai tetap terbaca

export interface Coverage3dLayer extends CustomLayerInterface {
  setCoverage: (cov: Coverage | null, z0: number, level: number, anchor: Pt | null, pal: MapPalette) => void
  setExplode: (k: number) => void
  setSection: (planes: readonly PlaneSpec[]) => void
}

function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rssiColor(rssi: number, stops: readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]]): [number, number, number] {
  const lerp = (a: readonly [number, number, number], b: readonly [number, number, number], t: number): [number, number, number] => [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ]
  if (rssi >= -55) return [stops[0][0], stops[0][1], stops[0][2]]
  if (rssi >= -65) return lerp(stops[0], stops[1], (-55 - rssi) / 10)
  if (rssi >= -72.5) return lerp(stops[1], stops[2], (-65 - rssi) / 7.5)
  if (rssi >= -82.5) return lerp(stops[2], stops[3], (-72.5 - rssi) / 10)
  return [stops[3][0], stops[3][1], stops[3][2]]
}

export interface CoverageTextureData {
  width: number
  height: number
  data: Uint8Array
  lng0: number
  lat0: number
  lng1: number
  lat1: number
}

/** Bangun buffer RGBA DataTexture untuk grid coverage + dilasi RGB 1 langkah ke sel kosong agar interpolasi bilinear tidak menghitam di tepi. */
export function buildCoverageTextureData(cov: Coverage, rssiPalette: readonly [string, string, string, string]): CoverageTextureData | null {
  if (!cov.grid.length) return null
  let minRow = Infinity, maxRow = -Infinity, minCol = Infinity, maxCol = -Infinity
  let minX = Infinity, minY = Infinity
  for (const c of cov.grid) {
    if (c.row < minRow) minRow = c.row
    if (c.row > maxRow) maxRow = c.row
    if (c.col < minCol) minCol = c.col
    if (c.col > maxCol) maxCol = c.col
    if (c.x < minX) minX = c.x
    if (c.y < minY) minY = c.y
  }
  const width = maxCol - minCol + 1
  const height = maxRow - minRow + 1
  const data = new Uint8Array(width * height * 4)
  const stops = [hexRgb(rssiPalette[0]), hexRgb(rssiPalette[1]), hexRgb(rssiPalette[2]), hexRgb(rssiPalette[3])] as const

  for (const cell of cov.grid) {
    const idx = ((cell.row - minRow) * width + (cell.col - minCol)) * 4
    const [r, g, b] = rssiColor(cell.rssi, stops)
    data[idx] = r
    data[idx + 1] = g
    data[idx + 2] = b
    data[idx + 3] = HEATMAP_ALPHA
  }

  // Isi RGB sel transparan dari tetangga terdekat supaya LinearFilter tidak memudarkan tepi ke hitam
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const idx = (row * width + col) * 4
      if (data[idx + 3] > 0) continue
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = row + dr, nc = col + dc
        if (nr < 0 || nr >= height || nc < 0 || nc >= width) continue
        const nIdx = (nr * width + nc) * 4
        if (data[nIdx + 3] > 0) {
          data[idx] = data[nIdx]
          data[idx + 1] = data[nIdx + 1]
          data[idx + 2] = data[nIdx + 2]
          break
        }
      }
    }
  }

  return {
    width,
    height,
    data,
    lng0: minX,
    lat0: minY,
    lng1: minX + width * cov.sx,
    lat1: minY + height * cov.sy,
  }
}

const VERTEX_SHADER = `
attribute vec4 aExp;
attribute vec2 aMeta;
uniform float uF;
varying vec2 vUv;
varying vec3 vLocalPos;
void main() {
  vUv = uv;
  vec3 transformed = position;
  transformed.z = ${EXPLODE_GLSL};
  vLocalPos = transformed;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
}
`

const FRAGMENT_SHADER = `
uniform sampler2D uTex;
uniform int uPlaneCount;
uniform vec4 uPlanes[6];
varying vec2 vUv;
varying vec3 vLocalPos;
void main() {
  for (int i = 0; i < 6; i++) {
    if (i >= uPlaneCount) break;
    if (dot(vLocalPos, uPlanes[i].xyz) + uPlanes[i].w < 0.0) discard;
  }
  vec4 c = texture2D(uTex, vUv);
  if (c.a < 0.02) discard;
  gl_FragColor = c;
}
`

export function createCoverage3dLayer(minZoom: number, id = COVERAGE_3D_LAYER_ID): Coverage3dLayer {
  const camera = new THREE.Camera()
  const scene = new THREE.Scene()
  const origin = new THREE.Matrix4(), lastMatrix = new THREE.Matrix4()
  const uF = { value: explodeFactor(EXPLODE_DEFAULT) }
  const uTex: { value: THREE.DataTexture | null } = { value: null }
  const uPlaneCount = { value: 0 }
  const uPlanes = { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }
  const mat = new THREE.ShaderMaterial({
    uniforms: { uF, uTex, uPlaneCount, uPlanes },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })

  let renderer: THREE.WebGLRenderer | null = null, gl0: WebGLRenderingContext | WebGL2RenderingContext | null = null
  let map: MaplibreMap | null = null
  let mesh: THREE.Mesh | null = null
  let tex: THREE.DataTexture | null = null
  let pending: { cov: Coverage | null; z0: number; level: number; anchor: Pt | null; pal: MapPalette } | null = null

  const clearMesh = () => {
    if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); mesh = null }
    if (tex) { tex.dispose(); tex = null }
    uTex.value = null
  }

  const rebuild = () => {
    clearMesh()
    if (!pending || !pending.cov || !pending.anchor) return
    const built = buildCoverageTextureData(pending.cov, pending.pal.rssi)
    if (!built) return

    const o = MercatorCoordinate.fromLngLat(pending.anchor, 0)
    const mercPerM = o.meterInMercatorCoordinateUnits()
    origin.makeTranslation(o.x, o.y, 0).multiply(new THREE.Matrix4().makeScale(mercPerM, -mercPerM, mercPerM))
    const toLocal = localFrame(pending.anchor)
    const [x0, y0] = toLocal([built.lng0, built.lat0])
    const [x1, y1] = toLocal([built.lng1, built.lat1])

    const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0, 1, 1)
    geo.translate((x0 + x1) / 2, (y0 + y1) / 2, 0)
    const count = geo.attributes.position.count
    const exp = new Float32Array(count * 4)
    const meta = new Float32Array(count * 2)
    for (let i = 0; i < count; i++) {
      exp.set([pending.z0, COVERAGE_3D_OFF, 0, 0], i * 4)
      meta[i * 2] = pending.level
    }
    geo.setAttribute('aExp', new THREE.BufferAttribute(exp, 4))
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 2))

    tex = new THREE.DataTexture(built.data, built.width, built.height, THREE.RGBAFormat, THREE.UnsignedByteType)
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearFilter
    tex.wrapS = THREE.ClampToEdgeWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    tex.needsUpdate = true
    uTex.value = tex

    mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    scene.add(mesh)
  }

  return {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m
      gl0 = gl
      renderer = acquireRenderer(m.getCanvas(), gl)
      rebuild()
    },
    render(gl, args) {
      if (!renderer || !map || !mesh || !tex || map.getZoom() < minZoom) return
      lastMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(origin)
      camera.projectionMatrix.copy(lastMatrix)
      beginFrame(renderer, gl)
      renderer.render(scene, camera)
    },
    onRemove() {
      clearMesh()
      mat.dispose()
      if (gl0) releaseRenderer(gl0)
      renderer = null; map = null; gl0 = null
    },
    setCoverage(cov, z0, level, anchor, pal) {
      pending = { cov, z0, level, anchor, pal }
      if (renderer) rebuild()
      map?.triggerRepaint()
    },
    setExplode(nk) {
      uF.value = explodeFactor(nk)
      map?.triggerRepaint()
    },
    setSection(planes) {
      const n = Math.min(planes.length, 6)
      uPlaneCount.value = n
      for (let i = 0; i < n; i++) uPlanes.value[i].set(planes[i].nx, planes[i].ny, planes[i].nz, planes[i].c)
      map?.triggerRepaint()
    },
  }
}

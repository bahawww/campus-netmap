import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Pt } from '../geo'
import { EXPLODE_DEFAULT, explodeFactor } from '../links'
import type { MapPalette } from '../mapPalette'
import type { StoreyFeature } from './storeys3d'
import { acquireRenderer, beginFrame, releaseRenderer } from './twin3dRenderer'
import { EXPLODE_GLSL, localFrame, prismGeometry, softDisc, type ToLocal } from './twin3dGeom'
import { CAMERA_GLIDE_MS, NEIGHBOR_FADE } from '../twinLevel'

// Balok massing semua gedung (zoom jauh, ringkasan, gedung lain) di three.js: garis tepi + garis per lantai, atap berwarna status,
// bayangan kontak lembut di tanah. Klik tetap lewat layer fill-extrusion bld-3d-mass(-sel) yang opacity-nya 0 (tak tergambar, tetap ter-query).
export const MASSING_3D_LAYER_ID = 'massing-3d'
export type MassHealth = 'ok' | 'warn' | 'down' | string
export interface MassBuilding { id: string; mass: StoreyFeature; floorZ0: number[] } // floorZ0 = elevasi alas tiap lantai di atas lantai dasar
export interface Massing3dLayer extends CustomLayerInterface {
  setBuildings: (list: MassBuilding[]) => void
  setStatus: (health: ReadonlyMap<string, MassHealth>, selId: string | null) => void
  setExplode: (k: number, instant?: boolean) => void
  /**
   * Paksa opasitas gedung lain (0..1) saat ada gedung terpilih; null = kembali otomatis (neighborAlpha).
   * Otomatis: begitu setStatus(_, id) pindah dari null ke id, gedung lain memudar 1 → NEIGHBOR_FADE selama CAMERA_GLIDE_MS,
   * lalu turun ke NEIGHBOR_ALPHA mengikuti zoom di atas lodZoom (rentang FADE_Z).
   */
  setNeighborAlpha: (a: number | null) => void
  /** Level Kampus: gedung yang dipilih satu klik (kartu status terbuka) diberi garis tepi aksen pal.sig.select. null = tanpa sorotan. Tidak tergambar selama ada gedung yang dimasuki (setStatus sel). */
  setSelectedCampus: (id: string | null) => void
}

export const FADE_Z = 0.8 // rentang zoom pudar silang massing terpilih → twin detail di atas lodZoom
export const NEIGHBOR_ALPHA = 0.08
export const NEIGHBOR_SHADOW_SCALE = 0.25
// Alpha balok terpilih: pekat di bawah lodZoom, memudar mulus sampai lodZoom + FADE_Z (twin detail sudah tergambar di baliknya)
export function selAlpha(zoom: number, lodZoom: number): number {
  const t = Math.min(Math.max((zoom - lodZoom) / FADE_Z, 0), 1)
  return 1 - t * t * (3 - 2 * t)
}

const smooth = (t: number) => { const x = Math.min(Math.max(t, 0), 1); return x * x * (3 - 2 * x) }
/**
 * Opasitas gedung lain saat satu gedung dimasuki. elapsedMs = waktu sejak gedung terpilih (Infinity = langsung).
 * Tahap 1 (kamera meluncur): 1 → NEIGHBOR_FADE selama CAMERA_GLIDE_MS. Tahap 2 (zoom gedung): NEIGHBOR_FADE → NEIGHBOR_ALPHA
 * mengikuti zoom dari lodZoom sampai lodZoom + FADE_Z. Deterministik, tanpa state.
 */
export function neighborAlpha(elapsedMs: number, zoom: number, lodZoom: number): number {
  const glide = 1 + (NEIGHBOR_FADE - 1) * smooth(elapsedMs / CAMERA_GLIDE_MS)
  return glide + (NEIGHBOR_ALPHA - glide) * (1 - selAlpha(zoom, lodZoom))
}

/**
 * Opasitas material massing. `transparent` ikut diubah (pekat saat a >= 0.999), dan three.js memasukkannya ke kunci program
 * (define OPAQUE memaksa alpha 1), jadi program harus dikompilasi ulang saat nilainya berganti; tanpa itu gedung lain
 * tidak pernah memudar setelah dirender pekat di ringkasan.
 */
export function applyMassAlpha(m: THREE.Material, a: number): void {
  const opaque = a >= 0.999
  if (m.transparent === opaque) { m.transparent = !opaque; m.needsUpdate = true }
  m.depthWrite = opaque
  m.opacity = a
}

// Warna verteks: dinding redup ke bawah (gradasi vertikal) + sedikit beda per arah hadap; atap = warna status bila warn/down
const LIGHT = new THREE.Vector2(-0.45, 0.89) // arah cahaya horizontal (lokal: +y utara)
export function shadeMass(g: THREE.BufferGeometry, ranges: { start: number; count: number; body: THREE.Color; roof: THREE.Color }[]): void {
  const nrm = g.getAttribute('normal'), meta = g.getAttribute('aMeta'), n = nrm.count
  const existing = g.getAttribute('color') as THREE.BufferAttribute | undefined
  const reuse = existing && existing.itemSize === 3 && existing.count === n && existing.array instanceof Float32Array
  const col = reuse ? (existing.array as Float32Array) : new Float32Array(n * 3)
  const c = new THREE.Color()
  for (const r of ranges) for (let i = r.start; i < r.start + r.count; i++) {
    const nz = nrm.getZ(i), top = meta.getY(i) > 0.5
    if (nz > 0.9) c.copy(r.roof)
    else if (nz < -0.9) c.copy(r.body).multiplyScalar(0.5)
    else c.copy(r.body).multiplyScalar((top ? 1 : 0.72) + 0.08 * (nrm.getX(i) * LIGHT.x + nrm.getY(i) * LIGHT.y))
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
  }
  if (reuse) existing.needsUpdate = true
  else g.setAttribute('color', new THREE.BufferAttribute(col, 3))
}

const ring = (ft: StoreyFeature, toLocal: ToLocal): Pt[] => {
  const r = (ft.geometry.coordinates[0] as Pt[]).map(toLocal)
  const [a, b] = [r[0], r[r.length - 1]]
  return a && b && a[0] === b[0] && a[1] === b[1] ? r.slice(0, -1) : r
}
// Garis: cincin atas & alas balok, rusuk tegak di tiap sudut, cincin tiap lantai. aExp/aMeta sama dengan prisma → ikut terurai di shader
export function massEdges(list: MassBuilding[], toLocal: ToLocal): THREE.BufferGeometry | null {
  const xyz: number[] = [], exp: number[] = [], meta: number[] = []
  const push = (q: Pt, e: [number, number, number, number], top: boolean) => { xyz.push(q[0], q[1], 0); exp.push(...e); meta.push(0, top ? 1 : 0) }
  for (const b of list) {
    const r = ring(b.mass, toLocal), p = b.mass.properties, m: [number, number, number, number] = [p.z0, p.off, p.offTop, p.fh]
    for (let i = 0; i < r.length; i++) {
      const a = r[i], c = r[(i + 1) % r.length]
      push(a, m, true); push(c, m, true) // atap
      push(a, m, false); push(c, m, false) // alas
      push(a, m, false); push(a, m, true) // rusuk tegak
      for (const z of b.floorZ0) { const e: [number, number, number, number] = [z, 0, 0, 0]; push(a, e, true); push(c, e, true) }
    }
  }
  if (!xyz.length) return null
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  g.setAttribute('aExp', new THREE.Float32BufferAttribute(exp, 4))
  g.setAttribute('aMeta', new THREE.Float32BufferAttribute(meta, 2))
  return g
}

function explodeShader<M extends THREE.Material>(m: M, uF: { value: number }): M {
  m.onBeforeCompile = (s) => {
    s.uniforms.uF = uF
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aExp;\nattribute vec2 aMeta;\nuniform float uF;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.z = ${EXPLODE_GLSL};`)
  }
  return m
}

export function createMassing3dLayer(pal: MapPalette, dark: boolean, lodZoom: number, id = MASSING_3D_LAYER_ID): Massing3dLayer {
  const camera = new THREE.Camera(), scene = new THREE.Scene()
  const origin = new THREE.Matrix4(), uF = { value: explodeFactor(EXPLODE_DEFAULT) }
  const b = pal.b3d
  const mk = () => ({
    mesh: explodeShader(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.FrontSide }), uF),
    edge: explodeShader(new THREE.LineBasicMaterial({ color: b.edge, transparent: true, depthWrite: false }), uF),
  })
  const sets = { rest: { ...mk(), g: new THREE.Group() }, sel: { ...mk(), g: new THREE.Group() } }
  // Sorotan level Kampus: garis tepi aksen gedung yang dipilih satu klik
  const campusMat = explodeShader(new THREE.LineBasicMaterial({ color: pal.sig.select, transparent: true, depthWrite: false, depthTest: false }), uF)
  const campusG = new THREE.Group()
  campusG.renderOrder = 6
  const softTex = softDisc()
  const shadowGeo = new THREE.CircleGeometry(1, 24)
  const baseShadow = dark ? 0.42 : 0.22
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, alphaMap: softTex, opacity: baseShadow })
  const shadowG = new THREE.Group()
  scene.add(shadowG, sets.rest.g, sets.sel.g, campusG)

  let renderer: THREE.WebGLRenderer | null = null, gl0: WebGLRenderingContext | WebGL2RenderingContext | null = null, map: MaplibreMap | null = null
  let list: MassBuilding[] = [], health: ReadonlyMap<string, MassHealth> = new Map(), selId: string | null = null, builtSel: string | null | undefined
  let toLocal: ToLocal | null = null
  let campusId: string | null = null, forcedNeighbor: number | null = null, selSince = 0
  let currentK = EXPLODE_DEFAULT, targetK = EXPLODE_DEFAULT, lastFrameMs = 0
  const tmpBody = new THREE.Color(), tmpRoof = new THREE.Color()
  const ranges = { rest: [] as { id: string; start: number; count: number }[], sel: [] as { id: string; start: number; count: number }[] }
  const reducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const clear = () => {
    for (const s of [sets.rest, sets.sel]) { for (const o of s.g.children) (o as THREE.Mesh).geometry.dispose(); s.g.clear() }
    for (const o of shadowG.children) (o as THREE.InstancedMesh).dispose()
    shadowG.clear()
    clearCampus()
  }
  function clearCampus() {
    for (const o of campusG.children) (o as THREE.LineSegments).geometry.dispose()
    campusG.clear()
  }
  const buildCampus = () => {
    clearCampus()
    if (!toLocal || !campusId) return
    const x = list.find((m) => m.id === campusId)
    const eg = x && massEdges([x], toLocal)
    if (!eg) return
    const l = new THREE.LineSegments(eg, campusMat)
    l.frustumCulled = false
    l.renderOrder = 6
    campusG.add(l)
  }
  const colorOf = (bid: string, isSel: boolean) => {
    tmpBody.set(isSel ? b.massSel : b.mass)
    const h = health.get(bid)
    if (h === 'down') tmpRoof.set(pal.bld.outlineDown)
    else if (h === 'warn') tmpRoof.set(pal.bld.outlineWarn)
    else tmpRoof.copy(tmpBody).multiplyScalar(1.12)
    return { body: tmpBody.clone(), roof: tmpRoof.clone() }
  }
  const recolor = () => {
    for (const k of ['rest', 'sel'] as const) {
      const mesh = sets[k].g.children.find((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh | undefined
      if (mesh) shadeMass(mesh.geometry, ranges[k].map((r) => ({ ...r, ...colorOf(r.id, k === 'sel') })))
    }
  }
  const build = () => {
    clear()
    builtSel = selId
    if (!list.length) { toLocal = null; return }
    const anchor = list[0].mass.geometry.coordinates[0][0] as Pt
    const o = MercatorCoordinate.fromLngLat(anchor, 0), mpm = o.meterInMercatorCoordinateUnits()
    origin.makeTranslation(o.x, o.y, 0).multiply(new THREE.Matrix4().makeScale(mpm, -mpm, mpm))
    toLocal = localFrame(anchor)
    for (const k of ['rest', 'sel'] as const) {
      const part = list.filter((x) => (x.id === selId) === (k === 'sel'))
      ranges[k] = []
      const geos: THREE.BufferGeometry[] = []
      let start = 0
      for (const x of part) {
        const g = prismGeometry([x.mass], toLocal)
        if (!g) continue
        g.deleteAttribute('uv')
        const count = g.getAttribute('position').count
        ranges[k].push({ id: x.id, start, count })
        start += count
        geos.push(g)
      }
      if (!geos.length) continue
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false)
      if (geos.length > 1) for (const g of geos) g.dispose()
      if (!merged) continue
      const mesh = new THREE.Mesh(merged, sets[k].mesh)
      mesh.frustumCulled = false
      mesh.renderOrder = k === 'sel' ? 3 : 2
      sets[k].g.add(mesh)
      const eg = massEdges(part, toLocal)
      if (eg) { const l = new THREE.LineSegments(eg, sets[k].edge); l.frustumCulled = false; l.renderOrder = mesh.renderOrder + 0.5; sets[k].g.add(l) }
    }
    const sh = new THREE.InstancedMesh(shadowGeo, shadowMat, list.length), m = new THREE.Matrix4()
    list.forEach((x, i) => {
      const r = ring(x.mass, toLocal!)
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
      for (const [px, py] of r) { x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py) }
      const pad = 2 + 0.06 * x.mass.properties.fh // gedung tinggi → bayangan lebih melebar
      m.makeTranslation((x0 + x1) / 2, (y0 + y1) / 2, 0.04).multiply(new THREE.Matrix4().makeScale((x1 - x0) / 2 * 1.35 + pad, (y1 - y0) / 2 * 1.35 + pad, 1))
      sh.setMatrixAt(i, m)
    })
    sh.frustumCulled = false
    sh.renderOrder = 1
    shadowG.add(sh)
    recolor()
    buildCampus()
  }
  // Alpha per set tiap frame: lain = pekat di ringkasan, saat ada gedung terpilih memudar lewat neighborAlpha (1 → NEIGHBOR_FADE → NEIGHBOR_ALPHA); terpilih = pudar silang di atas lodZoom
  const setAlpha = (k: 'rest' | 'sel', a: number) => {
    const s = sets[k]
    s.g.visible = a > 0.001
    applyMassAlpha(s.mesh, a)
    s.edge.opacity = a * (dark ? 0.45 : 0.55)
  }

  return {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m
      gl0 = gl
      renderer = acquireRenderer(m.getCanvas(), gl)
      build()
    },
    render(gl, args) {
      if (!renderer || !map || !toLocal) return
      let animating = false
      if (Math.abs(targetK - currentK) > 1e-4) {
        if (reducedMotion()) {
          currentK = targetK
          lastFrameMs = 0
        } else {
          const now = performance.now()
          const dt = lastFrameMs > 0 ? Math.min(0.1, Math.max(0, (now - lastFrameMs) / 1000)) : 1 / 60
          lastFrameMs = now
          const alpha = 1 - Math.exp(-dt * 12)
          currentK += (targetK - currentK) * alpha
          if (Math.abs(targetK - currentK) <= 1e-3) {
            currentK = targetK
            lastFrameMs = 0
          } else {
            animating = true
          }
        }
        uF.value = explodeFactor(currentK)
      } else {
        lastFrameMs = 0
      }
      let restA = 1
      if (selId) {
        if (forcedNeighbor != null) restA = forcedNeighbor
        else {
          const elapsed = reducedMotion() ? Infinity : performance.now() - selSince
          restA = neighborAlpha(elapsed, map.getZoom(), lodZoom)
          if (elapsed < CAMERA_GLIDE_MS) animating = true
        }
      }
      setAlpha('rest', restA)
      campusG.visible = !selId && campusG.children.length > 0
      setAlpha('sel', selAlpha(map.getZoom(), lodZoom))
      shadowMat.opacity = selId ? baseShadow * NEIGHBOR_SHADOW_SCALE : baseShadow
      camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(origin)
      beginFrame(renderer, gl)
      renderer.render(scene, camera)
      if (animating && !(typeof document !== 'undefined' && document.hidden)) map.triggerRepaint()
    },
    onRemove() {
      clear()
      for (const s of [sets.rest, sets.sel]) { s.mesh.dispose(); s.edge.dispose() }
      campusMat.dispose()
      shadowGeo.dispose(); shadowMat.dispose(); softTex.dispose()
      if (gl0) releaseRenderer(gl0)
      renderer = null; map = null; gl0 = null
    },
    setBuildings(next) {
      list = next
      if (renderer) build()
      map?.triggerRepaint()
    },
    setStatus(h, sel) {
      health = h
      if (sel && !selId) selSince = typeof performance !== 'undefined' ? performance.now() : 0
      selId = sel
      if (renderer) { if (sel !== builtSel) build(); else recolor() }
      map?.triggerRepaint()
    },
    setNeighborAlpha(a) {
      forcedNeighbor = a == null ? null : Math.min(Math.max(a, 0), 1)
      map?.triggerRepaint()
    },
    setSelectedCampus(next) {
      if (next === campusId) return
      campusId = next
      if (renderer) buildCampus()
      map?.triggerRepaint()
    },
    setExplode(k, instant = false) {
      targetK = k
      if (instant || !renderer || reducedMotion() || Math.abs(targetK - currentK) <= 1e-4) {
        currentK = k
        lastFrameMs = 0
        uF.value = explodeFactor(k)
      }
      map?.triggerRepaint()
    },
  }
}

import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Pt } from '../geo'
import { EXPLODE_DEFAULT, explodeFactor } from '../links'
import type { MapPalette } from '../mapPalette'
import type { DeviceType } from '../types'
import { deviceGeometries } from './deviceModels3d'
import type { StoreyFeature } from './storeys3d'
import { acquireRenderer, beginFrame, releaseRenderer } from './twin3dRenderer'
import { EXPLODE_GLSL, deviceBox, deviceXform, edgeGeometry, localFrame, pickPolys, pickTwin, prismGeometry, pxPerMeter, slabTopSegments, type PickPoly, type ToLocal, type TwinDevice, type TwinHit } from './twin3dGeom'
import { DEFAULT_SECTION, buildPlanes, computeSectionBounds, sectionGuideSegments, type PlaneSpec, type SectionState } from './twin3dSection'

// Gedung terpilih (lantai detail) + perangkat dalam SATU custom layer three.js: pelat kaca kopong, garis tepi, perangkat instanced.
// Terurai, lantai aktif, mode tampilan, dan kesehatan lantai = uniform saja (tanpa bangun ulang geometri).
export const TWIN_3D_LAYER_ID = 'twin-3d'
export type FloorHealth = 0 | 1 | 2 // biasa / sebagian mati / semua mati
export interface FloorState { tier: number; health: FloorHealth } // tier = floorTier (twin3d.ts): 0 biasa, 1 aktif, 2 hantu, 3 tersembunyi
export interface Twin3dLayer extends CustomLayerInterface {
  setBuilding: (storeys: StoreyFeature[], anchor: Pt | null) => void
  setDevices: (devs: TwinDevice[]) => void
  setFloors: (cur: number, floors: Map<number, FloorState>) => void
  setExplode: (k: number) => void
  setSection: (s: SectionState) => void
  pick: (point: { x: number; y: number }, devicesOnly?: boolean) => TwinHit | null
}

// shortcut: tier/kesehatan per lantai di array uniform 32 slot; lantai ≥ 32 memakai slot terakhir. Naikkan bila ada gedung > 32 lantai.
const MAX_LV = 32
const LINE_PX = 2 // garis tebal lantai aktif
// alpha per tier [biasa, aktif, hantu]
const A_SLAB: [number, number, number] = [0.2, 0.28, 0.06], A_WALL: [number, number, number] = [0.32, 0.42, 0.08], A_STEP: [number, number, number] = [0.6, 0.75, 0.12], A_EDGE: [number, number, number] = [0.55, 0.9, 0.3]

const V_HEAD = 'attribute vec4 aExp;\nattribute vec2 aMeta;\nuniform float uF;\nuniform float uLv[' + MAX_LV + '];\nvarying float vTier;\nvarying float vHealth;\n'
const V_BODY = `#include <begin_vertex>
transformed.z = ${EXPLODE_GLSL};
float lvCode = uLv[int(clamp(aMeta.x, 0.0, ${MAX_LV - 1}.0))];
vTier = mod(lvCode, 4.0);
vHealth = floor(lvCode / 4.0 + 0.01);`
const F_HEAD = 'uniform vec3 uCur;\nuniform vec3 uGhost;\nuniform vec3 uWarn;\nuniform vec3 uDown;\nuniform vec3 uAlpha;\nuniform float uHealthOn;\nvarying float vTier;\nvarying float vHealth;\n'
const F_BODY = `#include <color_fragment>
if (vTier > 2.5) discard;
if (uHealthOn > 0.5 && vHealth > 1.5) diffuseColor.rgb = uDown;
else if (uHealthOn > 0.5 && vHealth > 0.5) diffuseColor.rgb = uWarn;
else if (vTier > 1.5) diffuseColor.rgb = uGhost;
else if (vTier > 0.5) diffuseColor.rgb = uCur;
diffuseColor.a = vTier > 1.5 ? uAlpha.z : vTier > 0.5 ? uAlpha.y : uAlpha.x;`

type Shared = { uF: { value: number }; uLv: { value: Float32Array }; uCurLv: { value: number } }
// Material kaca/garis dengan terurai di vertex shader. GLSL sama untuk semua instans (beda hanya uniform), jadi cache program three aman.
function explodeMat<M extends THREE.MeshStandardMaterial | THREE.LineBasicMaterial>(m: M, shared: Shared, c: { cur: string; ghost: string; warn?: string; down?: string; alpha: [number, number, number] }, order: number) {
  const u = { uCur: { value: new THREE.Color(c.cur) }, uGhost: { value: new THREE.Color(c.ghost) }, uWarn: { value: new THREE.Color(c.warn ?? c.cur) }, uDown: { value: new THREE.Color(c.down ?? c.cur) }, uAlpha: { value: new THREE.Vector3(...c.alpha) }, uHealthOn: { value: c.warn ? 1 : 0 } }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + V_HEAD).replace('#include <begin_vertex>', V_BODY)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + F_HEAD).replace('#include <color_fragment>', F_BODY)
  }
  return { m, order }
}

export function createTwin3dLayer(pal: MapPalette, dark: boolean, minZoom: number, id = TWIN_3D_LAYER_ID): Twin3dLayer {
  const camera = new THREE.Camera()
  const scene = new THREE.Scene()
  const bld = new THREE.Group(), devGroup = new THREE.Group()
  scene.add(bld, devGroup)
  const origin = new THREE.Matrix4(), lastMatrix = new THREE.Matrix4(), inv = new THREE.Matrix4()
  const shared: Shared = { uF: { value: explodeFactor(EXPLODE_DEFAULT) }, uLv: { value: new Float32Array(MAX_LV) }, uCurLv: { value: -1 } }
  const b = pal.b3d
  const mats = {
    slab: explodeMat(new THREE.MeshStandardMaterial({ color: b.slab, roughness: 0.6, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide }), shared, { cur: b.curSlab, ghost: b.ghostSlab, alpha: A_SLAB }, 1),
    wall: explodeMat(new THREE.MeshStandardMaterial({ color: b.wall, roughness: 0.6, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide }), shared, { cur: b.curWall, ghost: b.ghostWall, alpha: A_WALL }, 2),
    step: explodeMat(new THREE.MeshStandardMaterial({ color: b.step, roughness: 0.5, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide }), shared, { cur: b.step, ghost: b.ghostWall, alpha: A_STEP }, 3),
    edge: explodeMat(new THREE.LineBasicMaterial({ color: b.edge, transparent: true, depthWrite: false }), shared, { cur: b.curEdge, ghost: b.ghostWall, warn: pal.bld.outlineWarn, down: pal.bld.outlineDown, alpha: A_EDGE }, 4),
  }
  // Garis tebal (LineSegments2) hanya untuk lantai aktif: semua tepi atas pelat ada di buffer, selain lantai aktif dibuang di fragment
  const fat = new LineMaterial({ color: b.curEdge, linewidth: LINE_PX, transparent: true, depthWrite: false })
  fat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared)
    s.vertexShader = 'attribute vec3 aSeg;\nuniform float uF;\nuniform float uCurLv;\nvarying float vOn;\n' + s.vertexShader
      .replace('vec4 start = modelViewMatrix * vec4( instanceStart, 1.0 );', 'float zS = aSeg.x * uF + aSeg.y;\nvOn = abs(aSeg.z - uCurLv) < 0.5 ? 1.0 : 0.0;\nvec4 start = modelViewMatrix * vec4( instanceStart.xy, zS, 1.0 );')
      .replace('vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );', 'vec4 end = modelViewMatrix * vec4( instanceEnd.xy, zS, 1.0 );')
      // Matriks MVP MapLibre tidak terdeteksi 'perspective' oleh LineMaterial → ruas yang menembus bidang dekat tidak dipangkas dan melesat
      // melintasi layar. Pangkas sendiri di ruang klip (w linear sepanjang ruas); ruas yang seluruhnya di belakang kamera dibuang
      .replace('vec4 clipEnd = projectionMatrix * end;', 'vec4 clipEnd = projectionMatrix * end;\nif (clipStart.w <= 0.0 && clipEnd.w <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }\nfloat nearW = 1e-4 * max(clipStart.w, clipEnd.w);\nif (clipStart.w < nearW) clipStart = mix(clipStart, clipEnd, (nearW - clipStart.w) / (clipEnd.w - clipStart.w));\nelse if (clipEnd.w < nearW) clipEnd = mix(clipEnd, clipStart, (nearW - clipEnd.w) / (clipStart.w - clipEnd.w));')
    s.fragmentShader = 'varying float vOn;\n' + s.fragmentShader.replace('void main() {', 'void main() {\nif (vOn < 0.5) discard;')
  }
  const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide, vertexColors: true }) // warna per bagian dari deviceModels3d × instanceColor
  const ledMat = new THREE.MeshBasicMaterial({ toneMapped: false }) // warna putih bawaan × instanceColor
  const guideBuf = new Float32Array(24 * 3)
  const guideGeo = new THREE.BufferGeometry()
  const guideAttr = new THREE.BufferAttribute(guideBuf, 3)
  guideGeo.setAttribute('position', guideAttr)
  guideGeo.setDrawRange(0, 0)
  const guideMat = new THREE.LineBasicMaterial({ color: b.curEdge, transparent: true, opacity: 0.9, depthWrite: false })
  const guideLine = new THREE.LineSegments(guideGeo, guideMat)
  guideLine.frustumCulled = false
  guideLine.renderOrder = 6
  guideLine.visible = false
  scene.add(guideLine)

  let renderer: THREE.WebGLRenderer | null = null, gl0: WebGLRenderingContext | WebGL2RenderingContext | null = null
  let map: MaplibreMap | null = null
  let envRT: THREE.WebGLRenderTarget | null = null // PMREM: render target-nya yang dibuang, bukan hanya teksturnya
  let geos: ReturnType<typeof deviceGeometries> | null = null
  let toLocal: ToLocal | null = null, mercPerM = 0, hasMatrix = false
  let k = EXPLODE_DEFAULT
  let section: SectionState = DEFAULT_SECTION
  let planeSpecs: PlaneSpec[] = []
  let threePlanes: THREE.Plane[] = []
  let polys: PickPoly[] = [], devs: TwinDevice[] = [], floors = new Map<number, FloorState>()
  let pendingBld: { storeys: StoreyFeature[]; anchor: Pt | null } = { storeys: [], anchor: null }
  let devKey = '' // zoom + f terakhir saat matriks perangkat dihitung
  let devShape = '' // id|tipe|lantai|titik: sama = cukup ganti warna (polling status), beda = bangun ulang instance
  let boxes: { key: string; list: { id: string; level: number; box: ReturnType<typeof deviceBox> }[] } = { key: '', list: [] }

  const disposeGroup = (g: THREE.Group) => { for (const o of g.children) (o as THREE.Mesh).geometry?.dispose(); g.clear() }
  const add = (g: THREE.Group, o: THREE.Object3D, order: number) => { o.frustumCulled = false; o.renderOrder = order; g.add(o) } // z buffer bukan z tampil: bounding box CPU salah, jangan di-cull

  const applySection = () => {
    const bounds = toLocal ? computeSectionBounds(pendingBld.storeys, toLocal, explodeFactor(k)) : null
    planeSpecs = bounds ? buildPlanes(section, bounds) : []
    if (threePlanes.length !== planeSpecs.length) {
      threePlanes = planeSpecs.map((p) => new THREE.Plane(new THREE.Vector3(p.nx, p.ny, p.nz), p.c))
    } else {
      for (let i = 0; i < planeSpecs.length; i++) {
        const p = planeSpecs[i]
        threePlanes[i].normal.set(p.nx, p.ny, p.nz)
        threePlanes[i].constant = p.c
      }
    }
    const cp = threePlanes.length ? threePlanes : null
    for (const x of [mats.slab.m, mats.wall.m, mats.step.m, mats.edge.m, fat, bodyMat, ledMat]) x.clippingPlanes = cp
    if (bounds) {
      const { count } = sectionGuideSegments(section, bounds, guideBuf)
      guideAttr.needsUpdate = true
      guideGeo.setDrawRange(0, count)
      guideLine.visible = count > 0
    } else {
      guideGeo.setDrawRange(0, 0)
      guideLine.visible = false
    }
  }

  const buildBuilding = () => {
    disposeGroup(bld)
    polys = []
    const { storeys, anchor } = pendingBld
    if (!anchor || !storeys.length) { toLocal = null; applySection(); return }
    const o = MercatorCoordinate.fromLngLat(anchor, 0)
    mercPerM = o.meterInMercatorCoordinateUnits()
    origin.makeTranslation(o.x, o.y, 0).multiply(new THREE.Matrix4().makeScale(mercPerM, -mercPerM, mercPerM))
    toLocal = localFrame(anchor)
    const of = (kind: string) => storeys.filter((f) => f.properties.kind === kind)
    for (const [kind, mat] of [['slab', mats.slab], ['wall', mats.wall], ['step', mats.step]] as const) {
      const g = prismGeometry(of(kind), toLocal)
      if (g) add(bld, new THREE.Mesh(g, mat.m), mat.order)
    }
    const eg = edgeGeometry([...of('slab'), ...of('wall')], toLocal)
    if (eg) add(bld, new THREE.LineSegments(eg, mats.edge.m), mats.edge.order)
    const seg = slabTopSegments(of('slab'), toLocal)
    if (seg.pos.length) {
      const lg = new LineSegmentsGeometry().setPositions(seg.pos)
      lg.setAttribute('aSeg', new THREE.InstancedBufferAttribute(seg.seg, 3))
      add(bld, new LineSegments2(lg, fat), 5)
    }
    polys = pickPolys(storeys, toLocal)
    devKey = ''
    boxes = { key: '', list: [] } // jangkar baru → kotak lama di bingkai lokal lama
    applySection()
  }

  const buildDevices = () => {
    for (const o of devGroup.children) (o as THREE.InstancedMesh).dispose() // buang buffer instance saja; geometri model `geos` dibagi, dibuang di onRemove
    devGroup.clear()
    if (!geos) return
    const byType = new Map<DeviceType, TwinDevice[]>()
    for (const d of devs) byType.set(d.type, [...(byType.get(d.type) ?? []), d])
    const c = new THREE.Color()
    for (const [type, list] of byType) {
      const body = new THREE.InstancedMesh(geos[type].body, bodyMat, list.length), led = new THREE.InstancedMesh(geos[type].led, ledMat, list.length)
      list.forEach((d, i) => { body.setColorAt(i, c.set(d.body)); led.setColorAt(i, c.set(d.led)) })
      body.userData.list = list
      add(devGroup, body, 0)
      add(devGroup, led, 0)
    }
    devKey = ''
  }
  // Urutan devs sama dengan saat buildDevices (shape sama) → indeks instance per tipe tetap
  const recolor = () => {
    const c = new THREE.Color(), byId = new Map(devs.map((d) => [d.id, d]))
    const meshes = devGroup.children as THREE.InstancedMesh[]
    for (let j = 0; j < meshes.length; j += 2) {
      const list = (meshes[j].userData.list as TwinDevice[]).map((d) => byId.get(d.id) ?? d)
      meshes[j].userData.list = list
      list.forEach((d, i) => { meshes[j].setColorAt(i, c.set(d.body)); meshes[j + 1].setColorAt(i, c.set(d.led)) })
      meshes[j].instanceColor!.needsUpdate = meshes[j + 1].instanceColor!.needsUpdate = true
    }
  }
  const ROT = new THREE.Matrix4().makeRotationX(Math.PI / 2) // model +Y ke atas → lokal +Z
  const placeDevices = () => {
    if (!map || !toLocal) return
    const zoom = map.getZoom(), f = explodeFactor(k), key = zoom.toFixed(3) + ':' + f
    if (key === devKey) return
    devKey = key
    const ppm = pxPerMeter(zoom, mercPerM), m = new THREE.Matrix4(), sc = new THREE.Matrix4()
    const meshes = devGroup.children as THREE.InstancedMesh[]
    for (let j = 0; j < meshes.length; j += 2) {
      const list = meshes[j].userData.list as TwinDevice[]
      list.forEach((d, i) => {
        const { x, y, z, s } = deviceXform(d, toLocal!, f, ppm)
        m.makeTranslation(x, y, z).multiply(ROT).multiply(sc.makeScale(s, s, s))
        meshes[j].setMatrixAt(i, m)
        meshes[j + 1].setMatrixAt(i, m)
      })
      meshes[j].instanceMatrix.needsUpdate = meshes[j + 1].instanceMatrix.needsUpdate = true
    }
  }
  const writeFloors = () => {
    const lv = shared.uLv.value
    lv.fill(0)
    for (const [l, s] of floors) if (l >= 0) lv[Math.min(l, MAX_LV - 1)] = s.tier + 4 * s.health
    const h = floors.get(shared.uCurLv.value)?.health ?? 0
    fat.color.set(h === 2 ? pal.bld.outlineDown : h === 1 ? pal.bld.outlineWarn : b.curEdge)
  }

  return {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m
      gl0 = gl
      renderer = acquireRenderer(m.getCanvas(), gl)
      geos = deviceGeometries()
      buildBuilding()
      buildDevices()
    },
    render(gl, args) {
      if (!renderer || !map || !toLocal || map.getZoom() < minZoom) return
      if (!envRT) { // cahaya prosedural RoomEnvironment+PMREM, dibuat sekali di dalam render (state GL dibereskan MapLibre sesudahnya)
        const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment()
        envRT = pmrem.fromScene(room, 0.04)
        room.dispose()
        pmrem.dispose()
        scene.environment = envRT.texture
        scene.environmentRotation.x = Math.PI / 2 // RoomEnvironment Y-atas → bingkai lokal Z-atas (diuji: normal +Z = terang langit-langit, −Z = lantai)
        scene.environmentIntensity = dark ? 0.55 : 1
      }
      lastMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(origin)
      camera.projectionMatrix.copy(lastMatrix)
      hasMatrix = true
      placeDevices()
      fat.resolution.set(gl.drawingBufferWidth, gl.drawingBufferHeight)
      fat.linewidth = LINE_PX * (window.devicePixelRatio || 1)
      beginFrame(renderer, gl)
      renderer.render(scene, camera)
    },
    onRemove() {
      disposeGroup(bld)
      for (const o of devGroup.children) (o as THREE.InstancedMesh).dispose()
      devGroup.clear()
      for (const g of Object.values(geos ?? {})) { g.body.dispose(); g.led.dispose() }
      for (const x of [...Object.values(mats).map((v) => v.m), fat, bodyMat, ledMat, guideMat]) x.dispose()
      guideGeo.dispose()
      envRT?.dispose()
      if (gl0) releaseRenderer(gl0)
      renderer = null; map = null; envRT = null; scene.environment = null; devShape = ''; geos = null; gl0 = null; hasMatrix = false
    },
    setBuilding(storeys, anchor) {
      pendingBld = { storeys, anchor }
      if (renderer) buildBuilding()
      map?.triggerRepaint()
    },
    setDevices(list) {
      devs = list
      const shape = list.map((d) => `${d.id}|${d.type}|${d.level}|${d.pt[0]},${d.pt[1]}|${d.z0}|${d.ceil}`).join(';')
      if (renderer && shape === devShape) recolor()
      else if (renderer) { buildDevices(); devShape = shape }
      map?.triggerRepaint()
    },
    setFloors(cur, fl) {
      floors = fl
      shared.uCurLv.value = cur
      writeFloors()
      map?.triggerRepaint()
    },
    setExplode(nk) {
      k = nk
      shared.uF.value = explodeFactor(nk)
      applySection()
      map?.triggerRepaint()
    },
    setSection(s) {
      section = s
      applySection()
      map?.triggerRepaint()
    },
    pick(point, devicesOnly = false) {
      if (!hasMatrix || !map || !toLocal || map.getZoom() < minZoom) return null
      const cv = map.getCanvas(), w = cv.clientWidth, h = cv.clientHeight
      if (!w || !h) return null
      // Sinar manual: unproject NDC dekat/jauh lewat invers (mainMatrix·origin) → langsung di meter lokal (setFromCamera tidak berlaku untuk matriks MVP MapLibre)
      const nx = (point.x / w) * 2 - 1, ny = 1 - (point.y / h) * 2
      inv.copy(lastMatrix).invert()
      const a = new THREE.Vector3(nx, ny, -1).applyMatrix4(inv), dir = new THREE.Vector3(nx, ny, 1).applyMatrix4(inv).sub(a).normalize()
      const f = explodeFactor(k), ppm = pxPerMeter(map.getZoom(), mercPerM), tl = toLocal
      const key = devShape + ':' + f + ':' + map.getZoom() // shortcut: cache kotak per (perangkat, zoom, terurai); mousemove tanpa gerak kamera tidak alokasi ulang
      if (boxes.key !== key) boxes = { key, list: devs.map((d) => ({ id: d.id, level: d.level, box: deviceBox(d, tl, f, ppm) })) }
      return pickTwin(new THREE.Ray(a, dir), boxes.list, devicesOnly ? [] : polys, (lv) => floors.get(lv)?.tier ?? 0, f, planeSpecs)
    },
  }
}

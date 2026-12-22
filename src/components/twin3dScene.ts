import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { useDataStore } from '../dataStore'
import { useEditor } from '../editorStore'
import type { Pt } from '../geo'
import { EXPLODE_DEFAULT, explodeFactor } from '../links'
import type { MapPalette } from '../mapPalette'
import { useMapStore } from '../store'
import type { DeviceType } from '../types'
import { DEVICE_SIZE, releaseDeviceGeometries, retainDeviceGeometries, type deviceGeometries } from './deviceModels3d'
import { SLAB_H, type StoreyFeature } from './storeys3d'
import { acquireRenderer, beginFrame, releaseRenderer } from './twin3dRenderer'
import { A_COLUMN, A_DOOR, A_EDGE, A_ROOF, A_SLAB, A_STEP, A_WALL, A_WALL_EDGE, EXPLODE_GLSL, ROOM_ALPHA, depthFogRange, roomFloorGeometryWithSpans, softDisc, deviceBox, deviceXform, edgeGeometry, fromLocal, localFrame, localInto, pickPolys, pickTwin, pickTwinAt, prismGeometry, slabLevelOnRay, pxPerMeter, slabTopSegments, writeLine, zAt, type PickPoly, type RoomFloorSpan, type RoomHealth, type ToLocal, type TwinDevice, type TwinHit, type TwinRoomFloor } from './twin3dGeom'
export { A_COLUMN, A_DOOR, A_EDGE, A_ROOF, A_SLAB, A_STEP, A_WALL, A_WALL_EDGE }
import { DEFAULT_SECTION, buildPlanes, clipRayToPlanes, computeSectionBounds, sectionGuideSegments, type PlaneSpec, type SectionBounds, type SectionState } from './twin3dSection'
import { rulerRenderZ, type RulerPt3d } from './twin3dRuler'

// Gedung terpilih (lantai detail) + perangkat dalam SATU custom layer three.js: pelat kaca kopong, garis tepi, perangkat instanced.
// Terurai, lantai aktif, mode tampilan, dan kesehatan lantai = uniform saja (tanpa bangun ulang geometri).
export const TWIN_3D_LAYER_ID = 'twin-3d'
export type FloorHealth = 0 | 1 | 2 // biasa / sebagian mati / semua mati
export interface FloorState { tier: number; health: FloorHealth } // tier = floorTier (twin3d.ts): 0 biasa, 1 aktif, 2 hantu, 3 tersembunyi
export interface TwinPickResult extends RulerPt3d { hit: TwinHit }
export interface DragPreview3d { ids: string[]; pts: Pt[]; valid: boolean; level?: number } // level = lantai tujuan (pindah lantai)
export interface Twin3dLayer extends CustomLayerInterface {
  setBuilding: (storeys: StoreyFeature[], anchor: Pt | null) => void
  setRoomFloors: (rooms: TwinRoomFloor[]) => void
  setDevices: (devs: TwinDevice[]) => void
  setFloors: (cur: number, floors: Map<number, FloorState>) => void
  setExplode: (k: number) => void
  setSection: (s: SectionState) => void
  setRuler: (pts: RulerPt3d[] | null) => void
  setImpact: (impact: ReadonlyMap<string, number> | null) => void
  setHoverId: (id: string | null) => void
  setDragPreview: (preview: DragPreview3d | null) => void
  // Garis bantu snap (lng/lat) di atas pelat `level`; drop = garis jatuh tegak dari lantai asal ke `level` di titik pt
  setEditGuides: (guides: readonly { line: readonly Pt[] }[] | null, level: number, drop?: { pt: Pt; from: number } | null) => void
  slabLevelAt: (point: { x: number; y: number }, prefer: number) => number | null // lantai yang pelatnya di bawah kursor; `prefer` menang bila ikut kena
  pick: (point: { x: number; y: number }, devicesOnly?: boolean) => TwinHit | null
  pickAt: (point: { x: number; y: number }) => TwinPickResult | null
  pickPlane: (point: { x: number; y: number }, level: number) => Pt | null
}

// shortcut: tier/kesehatan per lantai di array uniform 32 slot; lantai ≥ 32 memakai slot terakhir. Naikkan bila ada gedung > 32 lantai.
const MAX_LV = 32
const LINE_PX = 2.2 // garis tebal lantai aktif
const MAX_EDIT = 32 // ruas garis bantu seret 3D
// shortcut: garis tepi ruangan terpilih dibatasi 512 ruas (sisanya tidak tergambar). Naikkan bila pilihan massal ruangan rumit jadi umum.
const MAX_OUT = 512
const LIFT = 0.03 // m di atas pelat supaya garis tidak berkedip dengan kaca

const makeVHead = (isMesh: boolean) =>
  'attribute vec4 aExp;\nattribute vec2 aMeta;\nuniform float uF;\nuniform float uLv[' + MAX_LV + '];\nvarying float vTier;\nvarying float vHealth;\nvarying vec2 vWorldXY;\nvarying float vTop;\nvarying float vClipW;\n' + (isMesh ? 'varying vec3 vLocalNorm;\n' : '')
const makeVBody = (isMesh: boolean) => `#include <begin_vertex>
vWorldXY = position.xy;
vTop = aMeta.y;
${isMesh ? 'vLocalNorm = normal;\n' : ''}transformed.z = ${EXPLODE_GLSL};
float lvCode = uLv[int(clamp(aMeta.x, 0.0, ${MAX_LV - 1}.0))];
vTier = mod(lvCode, 4.0);
vHealth = floor(lvCode / 4.0 + 0.01);`
const makeFHead = (isMesh: boolean) =>
  'uniform vec3 uCur;\nuniform vec3 uGhost;\nuniform vec3 uWarn;\nuniform vec3 uDown;\nuniform vec3 uAlpha;\nuniform float uHealthOn;\nuniform float uGrid;\nuniform vec3 uGridColor;\nuniform vec2 uFog;\nuniform vec3 uFogColor;\nuniform float uPass;\nuniform float uAo;\nuniform float uShade;\nuniform float uTopOn;\nuniform vec3 uTopColor;\nvarying float vTier;\nvarying float vHealth;\nvarying vec2 vWorldXY;\nvarying float vTop;\nvarying float vClipW;\n' + (isMesh ? 'varying vec3 vLocalNorm;\n' : '')
const makeFBody = (isMesh: boolean) => `#include <color_fragment>
if (vTier > 2.5) discard;
if (uPass > 0.5 && uPass < 1.5 && vTier > 1.5) discard;
if (uPass > 1.5 && vTier < 1.5) discard;
if (vTier > 1.5) diffuseColor.rgb = uGhost;
else if (vTier > 0.5) diffuseColor.rgb = uCur;
${isMesh ? `if (uTopOn > 0.5 && vLocalNorm.z > 0.5 && vTier < 1.5) {
  diffuseColor.rgb = vTier > 0.5 ? mix(uCur, uTopColor, 0.45) : uTopColor;
}
` : ''}if (uHealthOn > 0.5 && vHealth > 0.5) {
  vec3 hCol = vHealth > 1.5 ? uDown : uWarn;
  diffuseColor.rgb = abs(vTier - 1.0) < 0.1 ? hCol : mix(diffuseColor.rgb, hCol, 0.32);
}
if (uAo > 0.5) {
  diffuseColor.rgb *= mix(0.66, 1.0, smoothstep(0.0, 0.58, vTop));
}
${isMesh ? `if (uShade > 0.5) {
  if (vLocalNorm.z < -0.5) {
    diffuseColor.rgb *= 0.62;
  } else if (abs(vLocalNorm.z) < 0.5) {
    diffuseColor.rgb *= 0.86;
  } else {
    vec2 tc = vWorldXY / 1.2;
    vec2 fw = max(fwidth(tc), vec2(1e-4));
    float fade = 1.0 - smoothstep(0.15, 0.7, max(fw.x, fw.y));
    vec2 cell = floor(tc);
    float rnd = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
    vec2 seam = abs(fract(tc - 0.5) - 0.5) / fw;
    float gl = 1.0 - min(min(seam.x, seam.y), 1.0);
    diffuseColor.rgb *= 1.0 + ((rnd - 0.5) * 0.06 - gl * 0.045) * fade;
  }
}\n` : ''}diffuseColor.a = vTier > 1.5 ? uAlpha.z : vTier > 0.5 ? uAlpha.y : uAlpha.x;
if (uGrid > 0.5 && abs(vTier - 1.0) < 0.1 && vTop > 0.5) {
  vec2 fw = max(fwidth(vWorldXY), vec2(1e-4));
  vec2 g = abs(fract(vWorldXY - 0.5) - 0.5) / fw;
  float gl = 1.0 - min(min(g.x, g.y), 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, uGridColor, gl * 0.35);
  diffuseColor.a = mix(diffuseColor.a, max(diffuseColor.a, 0.42), gl * 0.45);
}
if (uFog.y > uFog.x && abs(vTier - 1.0) > 0.1) {
  float ft = clamp((vClipW - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);
  if (uPass > 0.5 && uPass < 1.5) {
    diffuseColor.rgb = mix(diffuseColor.rgb, uFogColor, ft * 0.22);
  } else {
    float fogMin = vTier > 1.5 ? 0.72 : 0.6;
    diffuseColor.a *= mix(1.0, fogMin, ft);
  }
}`

type Shared = { uF: { value: number }; uLv: { value: Float32Array }; uCurLv: { value: number }; uFog: { value: THREE.Vector2 } }
// Material padat/kaca/garis dengan terurai di vertex shader. GLSL sama untuk semua instans sejenis (beda hanya uniform), jadi cache program three aman.
function explodeMat<M extends THREE.MeshStandardMaterial | THREE.LineBasicMaterial>(m: M, shared: Shared, c: { cur: string; ghost: string; warn?: string; down?: string; grid?: string; top?: string; fogColor: string; pass: 0 | 1 | 2; ao?: boolean; shade?: boolean; alpha: [number, number, number] }, order: number) {
  const isMesh = m instanceof THREE.MeshStandardMaterial
  const u = { uCur: { value: new THREE.Color(c.cur) }, uGhost: { value: new THREE.Color(c.ghost) }, uWarn: { value: new THREE.Color(c.warn ?? c.cur) }, uDown: { value: new THREE.Color(c.down ?? c.cur) }, uAlpha: { value: new THREE.Vector3(...c.alpha) }, uHealthOn: { value: c.warn ? 1 : 0 }, uGrid: { value: c.grid ? 1 : 0 }, uGridColor: { value: new THREE.Color(c.grid ?? c.cur) }, uFogColor: { value: new THREE.Color(c.fogColor) }, uPass: { value: c.pass }, uAo: { value: c.ao ? 1 : 0 }, uShade: { value: c.shade ? 1 : 0 }, uTopOn: { value: c.top ? 1 : 0 }, uTopColor: { value: new THREE.Color(c.top ?? c.cur) } }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, u)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + makeVHead(isMesh))
      .replace('#include <begin_vertex>', makeVBody(isMesh))
      .replace('#include <project_vertex>', '#include <project_vertex>\nvClipW = gl_Position.w;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + makeFHead(isMesh)).replace('#include <color_fragment>', makeFBody(isMesh))
  }
  return { m, order }
}

const FACADE_VERT = `
attribute vec4 aExp;
attribute vec2 aMeta;
uniform float uF;
uniform float uLv[${MAX_LV}];
varying float vTier;
varying float vTop;
varying vec3 vNorm;
varying vec3 vLocalPos;
varying vec2 vWorldXY;
varying float vClipW;
void main() {
  vTop = aMeta.y;
  vNorm = normal;
  vWorldXY = position.xy;
  vec3 pos = position;
  pos.z = ${EXPLODE_GLSL};
  vLocalPos = pos;
  float lvCode = uLv[int(clamp(aMeta.x, 0.0, ${MAX_LV - 1}.0))];
  vTier = mod(lvCode, 4.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  vClipW = gl_Position.w;
}`
const FACADE_FRAG = `
uniform vec3 uGlass;
uniform vec3 uSpec;
uniform vec3 uViewDir;
uniform vec2 uFog;
uniform float uShowCur;
uniform int uPlaneCount;
uniform vec4 uPlanes[6];
varying float vTier;
varying float vTop;
varying vec3 vNorm;
varying vec3 vLocalPos;
varying vec2 vWorldXY;
varying float vClipW;
void main() {
  for (int i = 0; i < 6; i++) {
    if (i >= uPlaneCount) break;
    if (dot(vLocalPos, uPlanes[i].xyz) + uPlanes[i].w < 0.0) discard;
  }
  if (abs(vNorm.z) > 0.5) discard;
  if ((uShowCur < 0.5 && abs(vTier - 1.0) < 0.1) || vTier > 2.5) discard;
  vec3 n = normalize(vNorm);
  float fresnel = pow(1.0 - clamp(abs(dot(n, uViewDir)), 0.0, 1.0), 2.1);
  float coord = abs(n.x) > abs(n.y) ? vWorldXY.y : vWorldXY.x;
  float mc = coord / 2.4;
  float mfw = max(fwidth(mc), 1e-4);
  float mf = 1.0 - smoothstep(0.12, 0.55, mfw);
  float mul = (1.0 - min(abs(fract(mc - 0.5) - 0.5) / mfw, 1.0)) * mf;
  float spandrel = (vTop < 0.08 || vTop > 0.92) ? 1.0 : 0.0;
  float baseA = vTier > 1.5
    ? mix(0.04, 0.13, fresnel) + mul * 0.08
    : abs(vTier - 1.0) < 0.1
      ? mix(0.16, 0.38, fresnel) + mul * 0.16 + spandrel * 0.08
      : mix(0.08, 0.24, fresnel) + mul * 0.14 + spandrel * 0.10;
  if (uFog.y > uFog.x) {
    float ft = clamp((vClipW - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);
    baseA *= mix(1.0, vTier > 1.5 ? 0.72 : 0.65, ft);
  }
  vec3 col = mix(uGlass, uSpec, clamp(fresnel * 0.45 + mul * 0.25, 0.0, 1.0));
  gl_FragColor = vec4(col, clamp(baseA, 0.0, 0.45));
}`

const RIPPLE_VERT = `
attribute float aHop;
varying vec2 vUv;
varying float vHop;
varying vec3 vLocalPos;
void main() {
  vUv = uv;
  vHop = aHop;
  vec4 wp = instanceMatrix * vec4(position, 1.0);
  vLocalPos = wp.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * wp;
}`
const RIPPLE_FRAG = `
uniform float uTime;
uniform vec3 uColor;
uniform vec3 uSourceColor;
uniform int uPlaneCount;
uniform vec4 uPlanes[6];
varying vec2 vUv;
varying float vHop;
varying vec3 vLocalPos;
void main() {
  for (int i = 0; i < 6; i++) {
    if (i >= uPlaneCount) break;
    if (dot(vLocalPos, uPlanes[i].xyz) + uPlanes[i].w < 0.0) discard;
  }
  float r = length(vUv * 2.0 - 1.0);
  if (r > 1.0) discard;
  float wave = fract(uTime * 0.85 - vHop * 0.22);
  float ring = smoothstep(0.16, 0.0, abs(r - wave)) * (1.0 - wave);
  float core = vHop < 0.5 ? (1.0 - smoothstep(0.0, 0.45, r)) * 0.65 : 0.0;
  vec3 col = mix(uColor, uSourceColor, vHop < 0.5 ? 0.55 : ring * 0.4);
  float alpha = clamp(ring * 0.9 + core, 0.0, 0.92);
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(col, alpha);
}`
const reducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function createTwin3dLayer(pal: MapPalette, dark: boolean, minZoom: number, id = TWIN_3D_LAYER_ID): Twin3dLayer {
  const camera = new THREE.Camera()
  camera.matrixAutoUpdate = false
  const scene = new THREE.Scene()
  const keyLight = new THREE.DirectionalLight(0xffffff, dark ? 0.85 : 1.1)
  keyLight.position.set(-40, 60, 80)
  keyLight.castShadow = true
  keyLight.shadow.mapSize.set(1024, 1024)
  keyLight.shadow.bias = -0.0005
  keyLight.shadow.normalBias = 0.04
  keyLight.shadow.radius = 2.5
  const fillLight = new THREE.DirectionalLight(0xb8c8f0, dark ? 0.25 : 0.35)
  fillLight.position.set(45, -50, 35)
  const groundShadowGeo = new THREE.PlaneGeometry(1, 1)
  const groundShadowMat = new THREE.ShadowMaterial({ opacity: dark ? 0.42 : 0.24, depthWrite: false })
  const groundShadowMesh = new THREE.Mesh(groundShadowGeo, groundShadowMat)
  groundShadowMesh.receiveShadow = true
  groundShadowMesh.frustumCulled = false
  groundShadowMesh.renderOrder = 0.5
  groundShadowMesh.visible = false
  const bld = new THREE.Group(), roomGroup = new THREE.Group(), devGroup = new THREE.Group(), shadowGroup = new THREE.Group(), haloGroup = new THREE.Group(), rippleGroup = new THREE.Group(), rulerGroup = new THREE.Group()
  scene.add(keyLight, keyLight.target, fillLight, groundShadowMesh, bld, roomGroup, shadowGroup, haloGroup, rippleGroup, devGroup, rulerGroup)
  const origin = new THREE.Matrix4(), lastMatrix = new THREE.Matrix4(), inv = new THREE.Matrix4()
  const shared: Shared = { uF: { value: explodeFactor(EXPLODE_DEFAULT) }, uLv: { value: new Float32Array(MAX_LV) }, uCurLv: { value: -1 }, uFog: { value: new THREE.Vector2(0, 0) } }
  const b = pal.b3d
  const solidOpts = { roughness: 0.6, metalness: 0, transparent: false, depthWrite: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 } as const
  const ghostOpts = { roughness: 0.6, metalness: 0, transparent: true, depthWrite: false, side: THREE.FrontSide } as const
  const mats = {
    slab: explodeMat(new THREE.MeshStandardMaterial({ color: b.slab, ...solidOpts, roughness: 0.68 }), shared, { cur: b.curSlab, ghost: b.ghostSlab, grid: b.curEdge, fogColor: pal.ground, pass: 1, shade: true, alpha: A_SLAB }, 1),
    roof: explodeMat(new THREE.MeshStandardMaterial({ color: b.roof, ...solidOpts, roughness: 0.72 }), shared, { cur: b.roof, ghost: b.roof, fogColor: pal.ground, pass: 1, shade: true, alpha: A_ROOF }, 1.1),
    wall: explodeMat(new THREE.MeshStandardMaterial({ color: b.wall, ...solidOpts }), shared, { cur: b.curWall, ghost: b.ghostWall, top: b.wallTop, fogColor: pal.ground, pass: 1, ao: true, alpha: A_WALL }, 2),
    column: explodeMat(new THREE.MeshStandardMaterial({ color: b.column, ...solidOpts, roughness: 0.58 }), shared, { cur: b.curWall, ghost: b.ghostWall, fogColor: pal.ground, pass: 1, ao: true, alpha: A_COLUMN }, 2.2),
    door: explodeMat(new THREE.MeshStandardMaterial({ color: b.door, ...solidOpts, roughness: 0.55 }), shared, { cur: b.door, ghost: b.ghostWall, fogColor: pal.ground, pass: 1, ao: true, alpha: A_DOOR }, 2.5),
    step: explodeMat(new THREE.MeshStandardMaterial({ color: b.step, ...solidOpts, roughness: 0.5 }), shared, { cur: b.step, ghost: b.ghostWall, fogColor: pal.ground, pass: 1, ao: true, alpha: A_STEP }, 3),
    slabGhost: explodeMat(new THREE.MeshStandardMaterial({ color: b.slab, ...ghostOpts }), shared, { cur: b.curSlab, ghost: b.ghostSlab, fogColor: pal.ground, pass: 2, alpha: A_SLAB }, 3.2),
    roofGhost: explodeMat(new THREE.MeshStandardMaterial({ color: b.roof, ...ghostOpts, roughness: 0.72 }), shared, { cur: b.roof, ghost: b.roof, fogColor: pal.ground, pass: 2, alpha: A_ROOF }, 3.25),
    wallGhost: explodeMat(new THREE.MeshStandardMaterial({ color: b.wall, ...ghostOpts }), shared, { cur: b.curWall, ghost: b.ghostWall, fogColor: pal.ground, pass: 2, alpha: A_WALL }, 3.3),
    columnGhost: explodeMat(new THREE.MeshStandardMaterial({ color: b.column, ...ghostOpts, roughness: 0.58 }), shared, { cur: b.curWall, ghost: b.ghostWall, fogColor: pal.ground, pass: 2, alpha: A_COLUMN }, 3.32),
    doorGhost: explodeMat(new THREE.MeshStandardMaterial({ color: b.door, ...ghostOpts, roughness: 0.55 }), shared, { cur: b.door, ghost: b.ghostWall, fogColor: pal.ground, pass: 2, alpha: A_DOOR }, 3.35),
    stepGhost: explodeMat(new THREE.MeshStandardMaterial({ color: b.step, ...ghostOpts, roughness: 0.5 }), shared, { cur: b.step, ghost: b.ghostWall, fogColor: pal.ground, pass: 2, alpha: A_STEP }, 3.4),
    edge: explodeMat(new THREE.LineBasicMaterial({ color: b.edge, transparent: true, depthWrite: false }), shared, { cur: b.curEdge, ghost: b.ghostWall, warn: pal.bld.outlineWarn, down: pal.bld.outlineDown, fogColor: pal.ground, pass: 0, alpha: A_EDGE }, 4),
    wallEdge: explodeMat(new THREE.LineBasicMaterial({ color: b.edge, transparent: true, depthWrite: false }), shared, { cur: b.edge, ghost: b.ghostWall, fogColor: pal.ground, pass: 0, alpha: A_WALL_EDGE }, 4.1),
  }
  // Depth shader kustom untuk bayangan real-time (mengikuti explode & membuang lantai hantu/tersembunyi)
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
  depthMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aExp;\nattribute vec2 aMeta;\nuniform float uF;\nuniform float uLv[${MAX_LV}];\nvarying float vTier;\n`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.z = ${EXPLODE_GLSL};\nvTier = mod(uLv[int(clamp(aMeta.x, 0.0, ${MAX_LV - 1}.0))], 4.0);`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTier;\n')
      .replace('#include <clipping_planes_fragment>', 'if (vTier > 1.5) discard;\n#include <clipping_planes_fragment>')
  }
  const makeGlassMat = (showCur: number) => new THREE.ShaderMaterial({
    vertexShader: FACADE_VERT,
    fragmentShader: FACADE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uF: shared.uF,
      uLv: shared.uLv,
      uFog: shared.uFog,
      uShowCur: { value: showCur },
      uGlass: { value: new THREE.Color(b.glass).convertLinearToSRGB() },
      uSpec: { value: new THREE.Color(b.curEdge).convertLinearToSRGB() },
      uViewDir: { value: new THREE.Vector3(0, -0.7, 0.7) },
      uPlaneCount: { value: 0 },
      uPlanes: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
    },
  })
  const facadeMat = makeGlassMat(0)
  const glassWallMat = makeGlassMat(1)
  // Lantai ruangan tipis di atas pelat: warna verteks = status perangkat, ikut terurai, tier lantai, bidang potong, dan kabut kedalaman
  const roomColors = { up: pal.sig.normal, warn: pal.sig.warn, down: pal.sig.down, unknown: pal.sig.unknown }
  const roomMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  roomMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aExp;\nattribute vec2 aMeta;\nattribute float aAlpha;\nuniform float uF;\nuniform float uLv[' + MAX_LV + '];\nvarying float vTier;\nvarying float vRoomAlpha;\nvarying float vClipW;\n')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.z = ${EXPLODE_GLSL};\nvTier = mod(uLv[int(clamp(aMeta.x, 0.0, ${MAX_LV - 1}.0))], 4.0);\nvRoomAlpha = aAlpha;`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvClipW = gl_Position.w;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uFog;\nvarying float vTier;\nvarying float vRoomAlpha;\nvarying float vClipW;\n')
      .replace('#include <color_fragment>', `#include <color_fragment>
if (vTier > 2.5) discard;
diffuseColor.a = vRoomAlpha * (vTier > 1.5 ? 0.45 : vTier > 0.5 ? 1.0 : 0.85);
if (uFog.y > uFog.x && abs(vTier - 1.0) > 0.1) {
  float ft = clamp((vClipW - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);
  float fogMin = vTier > 1.5 ? 0.72 : 0.6;
  diffuseColor.a *= mix(1.0, fogMin, ft);
}`)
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
  const bodyGhostMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide, vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false })
  const ledGhostMat = new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.35, depthWrite: false })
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
  // Garis bantu seret + garis tepi ruangan terpilih: masing-masing satu LineSegments dengan buffer prealokasi (+2 draw call)
  const lineSet = (max: number, order: number) => {
    const buf = new Float32Array(max * 6), geo = new THREE.BufferGeometry(), attr = new THREE.BufferAttribute(buf, 3)
    geo.setAttribute('position', attr)
    geo.setDrawRange(0, 0)
    const mat = new THREE.LineBasicMaterial({ color: pal.sig.select, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false })
    const line = new THREE.LineSegments(geo, mat)
    line.frustumCulled = false
    line.renderOrder = order
    line.visible = false
    scene.add(line)
    const show = (n: number) => { attr.needsUpdate = true; geo.setDrawRange(0, n * 2); line.visible = n > 0 }
    return { buf, geo, mat, show }
  }
  const editSet = lineSet(MAX_EDIT, 9), outSet = lineSet(MAX_OUT, 8), hoverSet = lineSet(12, 11)
  const _p: Pt = [0, 0]
  const shadowGeo = new THREE.CircleGeometry(1, 16)
  // Tepi lembut di material saja (bayangan kontak + halo LED): renderer dibagi dengan konteks GL MapLibre, jadi tidak ada pass pascaproses
  const softTex = softDisc()
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, alphaMap: softTex, opacity: dark ? 0.5 : 0.32 })
  const haloMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, alphaMap: softTex, toneMapped: false, opacity: dark ? 0.6 : 0.4, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending })
  haloMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vAlpha;\n')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAlpha;\n')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAlpha;')
  }
  const rippleMat = new THREE.ShaderMaterial({
    vertexShader: RIPPLE_VERT,
    fragmentShader: RIPPLE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(pal.sig.down).convertLinearToSRGB() },
      uSourceColor: { value: new THREE.Color(pal.sig.warn).convertLinearToSRGB() },
      uPlaneCount: { value: 0 },
      uPlanes: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
    },
  })
  const rulerDotGeo = new THREE.SphereGeometry(0.14, 12, 8)
  const rulerDotMat = new THREE.MeshBasicMaterial({ color: pal.sig.select, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false })
  const rulerLineMat = new LineMaterial({ color: pal.sig.select, linewidth: 2.5, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false })
  rulerLineMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      'vec4 clipEnd = projectionMatrix * end;',
      'vec4 clipEnd = projectionMatrix * end;\nif (clipStart.w <= 0.0 && clipEnd.w <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }\nfloat nearW = 1e-4 * max(clipStart.w, clipEnd.w);\nif (clipStart.w < nearW) clipStart = mix(clipStart, clipEnd, (nearW - clipStart.w) / (clipEnd.w - clipStart.w));\nelse if (clipEnd.w < nearW) clipEnd = mix(clipEnd, clipStart, (nearW - clipEnd.w) / (clipStart.w - clipEnd.w));',
    )
  }
  const rulerDots = [new THREE.Mesh(rulerDotGeo, rulerDotMat), new THREE.Mesh(rulerDotGeo, rulerDotMat)]
  const rulerLineGeo = new LineSegmentsGeometry().setPositions([0, 0, 0, 0, 0, 0])
  const rulerLine = new LineSegments2(rulerLineGeo, rulerLineMat)
  for (const m of [...rulerDots, rulerLine]) { m.visible = false; m.frustumCulled = false; m.renderOrder = 10; rulerGroup.add(m) }
  const rulerBuf = new Float32Array(6)

  let renderer: THREE.WebGLRenderer | null = null, gl0: WebGLRenderingContext | WebGL2RenderingContext | null = null
  let map: MaplibreMap | null = null
  let envRT: THREE.WebGLRenderTarget | null = null // PMREM: render target-nya yang dibuang, bukan hanya teksturnya
  let geos: ReturnType<typeof deviceGeometries> | null = null
  let toLocal: ToLocal | null = null, toLngLat: ToLocal | null = null, toInto: ((p: Pt, out: Pt) => Pt) | null = null, mercPerM = 0, hasMatrix = false
  let unsubs: (() => void)[] = []
  let k = EXPLODE_DEFAULT
  let section: SectionState = DEFAULT_SECTION
  let bldBounds: SectionBounds | null = null
  let planeSpecs: PlaneSpec[] = []
  let threePlanes: THREE.Plane[] = []
  let polys: PickPoly[] = [], devs: TwinDevice[] = [], floors = new Map<number, FloorState>(), prevFloors = new Map<number, FloorState>(), prevCurLv = -1, rulerPts: RulerPt3d[] | null = null
  let shadowMesh: THREE.InstancedMesh | null = null, haloMesh: THREE.InstancedMesh | null = null, rippleMesh: THREE.InstancedMesh | null = null
  let haloGeo: THREE.BufferGeometry | null = null
  let impactMap: ReadonlyMap<string, number> | null = null
  let impactKey = ''
  let shadowDirty = true
  let pendingBld: { storeys: StoreyFeature[]; anchor: Pt | null } = { storeys: [], anchor: null }
  let pendingRooms: TwinRoomFloor[] = []
  let roomShape = '', roomSpans: RoomFloorSpan[] = [], roomMesh: THREE.Mesh | null = null
  const roomColMap: Record<RoomHealth, THREE.Color> = {
    up: new THREE.Color(roomColors.up),
    warn: new THREE.Color(roomColors.warn),
    down: new THREE.Color(roomColors.down),
    unknown: new THREE.Color(roomColors.unknown),
  }
  let devKey = '' // zoom + f terakhir saat matriks perangkat dihitung
  let devShape = '' // id|tipe|lantai|titik: sama = cukup ganti warna (polling status), beda = bangun ulang instance
  let prevDevTierKey = ''
  let boxes: { key: string; list: { id: string; level: number; z0: number; box: ReturnType<typeof deviceBox> }[] } = { key: '', list: [] }
  let hoverId: string | null = null
  let dragPreview: DragPreview3d | null = null
  const _col = new THREE.Color(), _m = new THREE.Matrix4(), _sc = new THREE.Matrix4()
  const _vA = new THREE.Vector3(), _vDir = new THREE.Vector3(), _camA = new THREE.Vector3(), _camB = new THREE.Vector3(), _camPos = new THREE.Vector4(), _ray = new THREE.Ray()
  const deviceShapeOf = (list: TwinDevice[]) => list.map((d) => `${d.id}|${d.type}|${d.level}|${d.pt[0]},${d.pt[1]}|${d.z0}|${d.ceil}`).join(';')
  const devTierKeyOf = (list: TwinDevice[]) => list.map((d) => { const t = floors.get(d.level)?.tier ?? 0; return t === 3 ? 'h' : t === 2 ? 'g' : 's' }).join('')
  const roomShapeOf = (list: TwinRoomFloor[]) => list.map((r) => `${r.level}|${r.z0}|${r.ring.map(([x, y]) => `${x},${y}`).join(':')}`).join(';')

  const disposeGroup = (g: THREE.Group) => {
    const seen = new Set<THREE.BufferGeometry>()
    for (const o of g.children) {
      const geo = (o as THREE.Mesh).geometry
      if (geo && !seen.has(geo)) { seen.add(geo); geo.dispose() }
    }
    g.clear()
  }
  const add = (g: THREE.Group, o: THREE.Object3D, order: number) => { o.frustumCulled = false; o.renderOrder = order; g.add(o) } // z buffer bukan z tampil: bounding box CPU salah, jangan di-cull

  const applySection = () => {
    const bounds = toLocal ? computeSectionBounds(pendingBld.storeys, toLocal, explodeFactor(k)) : null
    bldBounds = bounds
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
    for (const x of [...Object.values(mats).map((v) => v.m), depthMat, groundShadowMat, roomMat, fat, bodyMat, ledMat, bodyGhostMat, ledGhostMat, shadowMat, haloMat, rulerDotMat, rulerLineMat, outSet.mat, hoverSet.mat]) x.clippingPlanes = cp
    const rn = Math.min(planeSpecs.length, 6)
    rippleMat.uniforms.uPlaneCount.value = rn
    const rArr = rippleMat.uniforms.uPlanes.value as THREE.Vector4[]
    for (let i = 0; i < rn; i++) rArr[i].set(planeSpecs[i].nx, planeSpecs[i].ny, planeSpecs[i].nz, planeSpecs[i].c)
    for (const gm of [facadeMat, glassWallMat]) {
      gm.uniforms.uPlaneCount.value = rn
      const fArr = gm.uniforms.uPlanes.value as THREE.Vector4[]
      for (let i = 0; i < rn; i++) fArr[i].set(planeSpecs[i].nx, planeSpecs[i].ny, planeSpecs[i].nz, planeSpecs[i].c)
    }
    if (bounds) {
      const { count } = sectionGuideSegments(section, bounds, guideBuf)
      guideAttr.needsUpdate = true
      guideGeo.setDrawRange(0, count)
      guideLine.visible = count > 0
    } else {
      guideGeo.setDrawRange(0, 0)
      guideLine.visible = false
    }
    shadowDirty = true
  }
  const updateShadowBounds = () => {
    if (!bldBounds) { groundShadowMesh.visible = false; return }
    const cx = (bldBounds.minX + bldBounds.maxX) / 2
    const cy = (bldBounds.minY + bldBounds.maxY) / 2
    const cz = (bldBounds.minZ + bldBounds.maxZ) / 2
    const rad = Math.hypot(bldBounds.maxX - bldBounds.minX, bldBounds.maxY - bldBounds.minY, bldBounds.maxZ - bldBounds.minZ) * 0.65 + 4
    keyLight.target.position.set(cx, cy, cz)
    keyLight.position.set(cx - rad * 0.7, cy + rad * 0.9, cz + rad * 1.4)
    keyLight.target.updateMatrixWorld()
    keyLight.updateMatrixWorld()
    const sc = keyLight.shadow.camera
    sc.left = -rad
    sc.right = rad
    sc.top = rad
    sc.bottom = -rad
    sc.near = 1
    sc.far = rad * 4.5
    sc.updateProjectionMatrix()
    groundShadowMesh.position.set(cx, cy, 0.02)
    groundShadowMesh.scale.set(bldBounds.maxX - bldBounds.minX + 40, bldBounds.maxY - bldBounds.minY + 40, 1)
    groundShadowMesh.visible = true
  }
  const updateRuler = () => {
    if (!toLocal || !rulerPts?.length) { for (const m of [...rulerDots, rulerLine]) m.visible = false; return }
    for (let i = 0; i < 2; i++) {
      const p = rulerPts[i]
      if (!p) { rulerDots[i].visible = false; continue }
      const [x, y] = toLocal(p.pt), z = rulerRenderZ(p, k)
      rulerDots[i].position.set(x, y, z)
      rulerDots[i].visible = true
      rulerBuf[i * 3] = x; rulerBuf[i * 3 + 1] = y; rulerBuf[i * 3 + 2] = z
    }
    if (rulerPts.length >= 2) {
      rulerLineGeo.setPositions(rulerBuf)
      rulerLine.visible = true
    } else rulerLine.visible = false
  }

  const slabOf = (level: number) => { for (const q of polys) if (q.kind === 'slab' && q.level === level) return q; return null }
  const slabZ = (level: number) => { const q = slabOf(level); return q ? zAt(q.p, true, explodeFactor(k)) + LIFT : null }
  // Garis tepi ruangan terpilih (gedung aktif, mode edit) di atas pelat lantainya; dibangun ulang saat pilihan/data/lantai/terurai berubah
  const updateOutline = () => {
    let n = 0
    const { editing, selectedIds } = useEditor.getState(), d = useDataStore.getState().data, bid = useMapStore.getState().buildingId
    if (editing && selectedIds.length && d && toInto) for (const f of d.rooms.features) {
      const { id: rid, building, level } = f.properties
      if (building !== bid || (floors.get(level)?.tier ?? 0) === 3 || !selectedIds.includes(rid)) continue
      const z = slabZ(level)
      if (z !== null) n = writeLine(f.geometry.coordinates[0] as Pt[], toInto, z, outSet.buf, n, MAX_OUT)
    }
    outSet.show(n)
    map?.triggerRepaint()
  }

  const recolorRoomFloors = () => {
    if (!roomMesh || roomSpans.length !== pendingRooms.length) return false
    const colAttr = roomMesh.geometry.getAttribute('color') as THREE.BufferAttribute | undefined
    const alphaAttr = roomMesh.geometry.getAttribute('aAlpha') as THREE.BufferAttribute | undefined
    if (!colAttr || !alphaAttr) return false
    const colArr = colAttr.array as Float32Array
    const alphaArr = alphaAttr.array as Float32Array
    for (let i = 0; i < pendingRooms.length; i++) {
      const span = roomSpans[i]
      if (!span.count) continue
      const h = pendingRooms[i].health
      const c = roomColMap[h], a = ROOM_ALPHA[h]
      for (let v = span.start; v < span.start + span.count; v++) {
        colArr[v * 3] = c.r; colArr[v * 3 + 1] = c.g; colArr[v * 3 + 2] = c.b
        alphaArr[v] = a
      }
    }
    colAttr.needsUpdate = true
    alphaAttr.needsUpdate = true
    return true
  }

  const buildRoomFloors = (allowRecolor = false) => {
    const nextShape = toLocal && pendingRooms.length ? roomShapeOf(pendingRooms) : ''
    if (allowRecolor && nextShape && nextShape === roomShape && recolorRoomFloors()) return
    disposeGroup(roomGroup)
    roomMesh = null
    roomShape = ''
    roomSpans = []
    if (!toLocal || !pendingRooms.length) return
    const res = roomFloorGeometryWithSpans(pendingRooms, toLocal, roomColors)
    if (res) {
      roomMesh = new THREE.Mesh(res.geometry, roomMat)
      roomSpans = res.spans
      roomShape = nextShape
      add(roomGroup, roomMesh, 1.2)
    }
  }

  const buildBuilding = () => {
    hasMatrix = false
    disposeGroup(bld)
    disposeGroup(roomGroup)
    roomMesh = null
    roomShape = ''
    roomSpans = []
    polys = []
    const { storeys, anchor } = pendingBld
    if (!anchor || !storeys.length) { toLocal = null; toLngLat = null; toInto = null; applySection(); updateRuler(); updateOutline(); return }
    const o = MercatorCoordinate.fromLngLat(anchor, 0)
    mercPerM = o.meterInMercatorCoordinateUnits()
    origin.makeTranslation(o.x, o.y, 0).multiply(new THREE.Matrix4().makeScale(mercPerM, -mercPerM, mercPerM))
    toLocal = localFrame(anchor)
    toLngLat = fromLocal(anchor)
    toInto = localInto(anchor)
    const of = (kind: string) => storeys.filter((f) => f.properties.kind === kind)
    for (const [kind, solid, ghost] of [['slab', mats.slab, mats.slabGhost], ['wall', mats.wall, mats.wallGhost], ['door', mats.door, mats.doorGhost], ['step', mats.step, mats.stepGhost], ['rail', mats.column, mats.columnGhost], ['column', mats.column, mats.columnGhost]] as const) {
      const g = prismGeometry(of(kind), toLocal)
      if (g) {
        const sm = new THREE.Mesh(g, solid.m)
        sm.customDepthMaterial = depthMat
        sm.castShadow = true
        sm.receiveShadow = true
        add(bld, sm, solid.order)
        add(bld, new THREE.Mesh(g, ghost.m), ghost.order)
      }
    }
    const rg = prismGeometry(of('roof'), toLocal)
    if (rg) {
      add(bld, new THREE.Mesh(rg, mats.roof.m), mats.roof.order)
      add(bld, new THREE.Mesh(rg, mats.roofGhost.m), mats.roofGhost.order)
    }
    const gwg = prismGeometry(of('glassWall'), toLocal)
    if (gwg) add(bld, new THREE.Mesh(gwg, glassWallMat), 3.55)
    const fg = prismGeometry(of('facade'), toLocal)
    if (fg) add(bld, new THREE.Mesh(fg, facadeMat), 3.6)
    const eg = edgeGeometry(of('slab'), toLocal)
    if (eg) add(bld, new THREE.LineSegments(eg, mats.edge.m), mats.edge.order)
    const wg = edgeGeometry(of('wall'), toLocal)
    if (wg) add(bld, new THREE.LineSegments(wg, mats.wallEdge.m), mats.wallEdge.order)
    const seg = slabTopSegments(of('slab'), toLocal)
    if (seg.pos.length) {
      const lg = new LineSegmentsGeometry().setPositions(seg.pos)
      lg.setAttribute('aSeg', new THREE.InstancedBufferAttribute(seg.seg, 3))
      add(bld, new LineSegments2(lg, fat), 5)
    }
    polys = pickPolys(storeys, toLocal)
    buildRoomFloors()
    devKey = ''
    boxes = { key: '', list: [] } // jangkar baru → kotak lama di bingkai lokal lama
    applySection()
    updateRuler()
    updateOutline()
    shadowDirty = true
  }

  const buildRipple = () => {
    if (rippleMesh) { rippleMesh.geometry.dispose(); rippleMesh.dispose(); rippleGroup.clear(); rippleMesh = null }
    if (!impactMap || !impactMap.size) return
    const list = devs.filter((d) => impactMap!.has(d.id))
    if (!list.length) return
    const geo = shadowGeo.clone()
    const hops = new Float32Array(list.length)
    list.forEach((d, i) => { hops[i] = impactMap!.get(d.id) ?? 0 })
    geo.setAttribute('aHop', new THREE.InstancedBufferAttribute(hops, 1))
    rippleMesh = new THREE.InstancedMesh(geo, rippleMat, list.length)
    rippleMesh.userData.list = list
    add(rippleGroup, rippleMesh, 1.8)
    devKey = ''
  }

  const buildDevices = () => {
    for (const o of devGroup.children) (o as THREE.InstancedMesh).dispose() // buang buffer instance saja; geometri model `geos` dibagi, dilepas di onRemove
    devGroup.clear()
    shadowMesh?.dispose()
    shadowGroup.clear()
    shadowMesh = null
    haloMesh?.dispose()
    haloGeo?.dispose()
    haloGeo = null
    haloGroup.clear()
    haloMesh = null
    if (rippleMesh) { rippleMesh.geometry.dispose(); rippleMesh.dispose(); rippleGroup.clear(); rippleMesh = null }
    prevDevTierKey = devTierKeyOf(devs)
    if (!geos) return
    const byBucket = new Map<string, { type: DeviceType; ghost: boolean; list: TwinDevice[] }>()
    const visible: TwinDevice[] = []
    for (const d of devs) {
      const tr = floors.get(d.level)?.tier ?? 0
      if (tr === 3) continue
      visible.push(d)
      const ghost = tr === 2
      const bk = `${d.type}:${ghost ? 'g' : 's'}`
      const cur = byBucket.get(bk)
      if (cur) cur.list.push(d)
      else byBucket.set(bk, { type: d.type, ghost, list: [d] })
    }
    const c = new THREE.Color()
    for (const { type, ghost, list } of byBucket.values()) {
      const body = new THREE.InstancedMesh(geos[type].body, ghost ? bodyGhostMat : bodyMat, list.length)
      const led = new THREE.InstancedMesh(geos[type].led, ghost ? ledGhostMat : ledMat, list.length)
      list.forEach((d, i) => { body.setColorAt(i, c.set(d.body)); led.setColorAt(i, c.set(d.led)) })
      body.userData.list = list
      const ord = ghost ? 3.45 : 0
      add(devGroup, body, ord)
      add(devGroup, led, ord)
    }
    const groundDevs = visible.filter((d) => DEVICE_SIZE[d.type].mount !== 'ceiling' && (floors.get(d.level)?.tier ?? 0) < 2)
    if (groundDevs.length) {
      shadowMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, groundDevs.length)
      shadowMesh.userData.list = groundDevs
      add(shadowGroup, shadowMesh, 1.5)
    }
    if (visible.length) {
      haloGeo = shadowGeo.clone()
      const alphas = new Float32Array(visible.length)
      visible.forEach((d, i) => { alphas[i] = (floors.get(d.level)?.tier ?? 0) === 2 ? 0.3 : 1 })
      haloGeo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(alphas, 1))
      haloMesh = new THREE.InstancedMesh(haloGeo, haloMat, visible.length)
      haloMesh.userData.list = visible
      visible.forEach((d, i) => haloMesh!.setColorAt(i, c.set(d.led)))
      add(haloGroup, haloMesh, 1.5)
    }
    buildRipple()
    devKey = ''
    shadowDirty = true
  }
  // Urutan devs sama dengan saat buildDevices (shape sama) → indeks instance per tipe tetap
  const recolor = () => {
    const byId = new Map(devs.map((d) => [d.id, d]))
    const meshes = devGroup.children as THREE.InstancedMesh[]
    for (let j = 0; j < meshes.length; j += 2) {
      const list = (meshes[j].userData.list as TwinDevice[]).map((d) => byId.get(d.id) ?? d)
      meshes[j].userData.list = list
      list.forEach((d, i) => {
        const pv = dragPreview && dragPreview.ids.includes(d.id)
        const bodyCol = pv ? (dragPreview!.valid ? pal.sig.select : pal.sig.down) : d.body
        meshes[j].setColorAt(i, _col.set(bodyCol))
        meshes[j + 1].setColorAt(i, _col.set(d.led))
      })
      if (meshes[j].instanceColor) meshes[j].instanceColor!.needsUpdate = true
      if (meshes[j + 1].instanceColor) meshes[j + 1].instanceColor!.needsUpdate = true
    }
    if (haloMesh) {
      const list = (haloMesh.userData.list as TwinDevice[]).map((d) => byId.get(d.id) ?? d)
      haloMesh.userData.list = list
      list.forEach((d, i) => haloMesh!.setColorAt(i, _col.set(d.led)))
      if (haloMesh.instanceColor) haloMesh.instanceColor.needsUpdate = true
    }
  }
  const updateHoverBox = () => {
    if (!map || !toLocal || !hoverId) { hoverSet.show(0); return }
    const d = devs.find((x) => x.id === hoverId)
    if (!d || (dragPreview && dragPreview.ids.includes(d.id)) || (floors.get(d.level)?.tier ?? 0) === 3) { hoverSet.show(0); return }
    const zoom = map.getZoom(), f = explodeFactor(k), ppm = pxPerMeter(zoom, mercPerM)
    const { x, y, z, s } = deviceXform(d, toLocal, f, ppm), { w, d: dp, h } = DEVICE_SIZE[d.type]
    // Kotak garis tepi perangkat yang disorot (12 ruas), sedikit lebih besar dari bodinya
    const pw = (w * s) / 2 + 0.03, pd = (dp * s) / 2 + 0.03, z1 = z - 0.02, z2 = z + h * s + 0.02
    const xs = [x - pw, x + pw], ys = [y - pd, y + pd]
    const hb = hoverSet.buf
    let o = 0
    const seg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => { hb[o++] = ax; hb[o++] = ay; hb[o++] = az; hb[o++] = bx; hb[o++] = by; hb[o++] = bz }
    for (const zz of [z1, z2]) { seg(xs[0], ys[0], zz, xs[1], ys[0], zz); seg(xs[1], ys[0], zz, xs[1], ys[1], zz); seg(xs[1], ys[1], zz, xs[0], ys[1], zz); seg(xs[0], ys[1], zz, xs[0], ys[0], zz) }
    for (const xx of xs) for (const yy of ys) seg(xx, yy, z1, xx, yy, z2)
    hoverSet.show(12)
  }
  const ROT = new THREE.Matrix4().makeRotationX(Math.PI / 2) // model +Y ke atas → lokal +Z
  const placeDevices = () => {
    if (!map || !toLocal) return
    const zoom = map.getZoom(), f = explodeFactor(k), key = zoom.toFixed(3) + ':' + f + (dragPreview ? ':p' : '')
    if (key === devKey) return
    devKey = key
    const ppm = pxPerMeter(zoom, mercPerM)
    const pz = dragPreview?.level !== undefined ? slabOf(dragPreview.level)?.p.z0 : undefined // pratinjau di lantai tujuan
    const meshes = devGroup.children as THREE.InstancedMesh[]
    for (let j = 0; j < meshes.length; j += 2) {
      const list = meshes[j].userData.list as TwinDevice[]
      list.forEach((d, i) => {
        const idx = dragPreview ? dragPreview.ids.indexOf(d.id) : -1
        const origPt = d.pt, origZ = d.z0
        if (idx >= 0) { d.pt = dragPreview!.pts[idx]; if (pz !== undefined && d.level !== dragPreview!.level) d.z0 = pz }
        const { x, y, z, s } = deviceXform(d, toLocal!, f, ppm)
        d.pt = origPt; d.z0 = origZ
        _m.makeTranslation(x, y, z).multiply(ROT).multiply(_sc.makeScale(s, s, s))
        meshes[j].setMatrixAt(i, _m)
        meshes[j + 1].setMatrixAt(i, _m)
      })
      meshes[j].instanceMatrix.needsUpdate = meshes[j + 1].instanceMatrix.needsUpdate = true
    }
    if (shadowMesh) {
      const list = shadowMesh.userData.list as TwinDevice[]
      list.forEach((d, i) => {
        const idx = dragPreview ? dragPreview.ids.indexOf(d.id) : -1
        const origPt = d.pt, z0 = idx >= 0 && pz !== undefined && d.level !== dragPreview!.level ? pz : d.z0
        if (idx >= 0) d.pt = dragPreview!.pts[idx]
        const { x, y, s } = deviceXform(d, toLocal!, f, ppm), { w, d: dp, mount } = DEVICE_SIZE[d.type]
        d.pt = origPt
        const r = Math.max(w, dp) * s * (mount === 'floor' ? 0.72 : 0.55)
        _m.makeTranslation(x, y, z0 * f + SLAB_H + 0.005).multiply(_sc.makeScale(r, r, 1))
        shadowMesh!.setMatrixAt(i, _m)
      })
      shadowMesh.instanceMatrix.needsUpdate = true
    }
    if (haloMesh) {
      const list = haloMesh.userData.list as TwinDevice[]
      list.forEach((d, i) => {
        const idx = dragPreview ? dragPreview.ids.indexOf(d.id) : -1
        const origPt = d.pt, z0 = idx >= 0 && pz !== undefined && d.level !== dragPreview!.level ? pz : d.z0
        if (idx >= 0) d.pt = dragPreview!.pts[idx]
        const origZ = d.z0
        d.z0 = z0
        const { x, y, z, s } = deviceXform(d, toLocal!, f, ppm), { w, d: dp, h, mount } = DEVICE_SIZE[d.type]
        d.pt = origPt; d.z0 = origZ
        // AP: cincin LED di atas kubah → halo di puncaknya; lainnya: genangan cahaya status di lantai bawah perangkat
        const r = Math.max(w, dp) * s * (mount === 'ceiling' ? 0.85 : 1)
        _m.makeTranslation(x, y, mount === 'ceiling' ? z + h * s + 0.004 : z0 * f + SLAB_H + 0.008).multiply(_sc.makeScale(r, r, 1))
        haloMesh!.setMatrixAt(i, _m)
      })
      haloMesh.instanceMatrix.needsUpdate = true
    }
    if (rippleMesh) {
      const list = rippleMesh.userData.list as TwinDevice[]
      list.forEach((d, i) => {
        const idx = dragPreview ? dragPreview.ids.indexOf(d.id) : -1
        const origPt = d.pt, z0 = idx >= 0 && pz !== undefined && d.level !== dragPreview!.level ? pz : d.z0
        if (idx >= 0) d.pt = dragPreview!.pts[idx]
        const origZ = d.z0
        d.z0 = z0
        const { x, y, s } = deviceXform(d, toLocal!, f, ppm), { w, d: dp } = DEVICE_SIZE[d.type]
        d.pt = origPt; d.z0 = origZ
        const r = Math.max(w, dp) * s * 2.2
        _m.makeTranslation(x, y, z0 * f + SLAB_H + 0.012).multiply(_sc.makeScale(r, r, 1))
        rippleMesh!.setMatrixAt(i, _m)
      })
      rippleMesh.instanceMatrix.needsUpdate = true
    }
    updateHoverBox()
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
      geos = retainDeviceGeometries()
      buildBuilding()
      buildDevices()
      devShape = deviceShapeOf(devs)
      unsubs = [
        useEditor.subscribe((s, p) => { if (s.selectedIds !== p.selectedIds || s.editing !== p.editing) updateOutline() }),
        useDataStore.subscribe((s, p) => { if (s.data !== p.data) updateOutline() }),
        useMapStore.subscribe((s, p) => { if (s.buildingId !== p.buildingId) updateOutline() }),
      ]
    },
    render(gl, args) {
      if (!renderer || !map || !toLocal || map.getZoom() < minZoom) return
      beginFrame(renderer, gl)
      if (!envRT) { // cahaya prosedural RoomEnvironment+PMREM, dibuat sekali di dalam render setelah resetState
        const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment()
        envRT = pmrem.fromScene(room, 0.04)
        room.dispose()
        pmrem.dispose()
        scene.environment = envRT.texture
        scene.environmentRotation.x = Math.PI / 2 // RoomEnvironment Y-atas → bingkai lokal Z-atas (diuji: normal +Z = terang langit-langit, −Z = lantai)
        scene.environmentIntensity = dark ? 0.55 : 0.82
      }
      lastMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(origin)
      inv.copy(lastMatrix).invert()
      _camA.set(0, 0, -1).applyMatrix4(inv)
      _camB.set(0, 0, 1).applyMatrix4(inv)
      if (_camA.sub(_camB).lengthSq() > 1e-9) {
        _camA.normalize()
        facadeMat.uniforms.uViewDir.value.copy(_camA)
        glassWallMat.uniforms.uViewDir.value.copy(_camA)
      }
      // Turunkan posisi kamera ruang lokal dari invers MVP agar respons spekular/Fresnel/IBL PBR akurat
      _camPos.set(0, 0, 1, 0).applyMatrix4(inv)
      const cx = Math.abs(_camPos.w) > 1e-9 ? _camPos.x / _camPos.w : NaN
      const cy = Math.abs(_camPos.w) > 1e-9 ? _camPos.y / _camPos.w : NaN
      const cz = Math.abs(_camPos.w) > 1e-9 ? _camPos.z / _camPos.w : NaN
      if (Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(cz) && Math.hypot(cx, cy, cz) < 1e5) {
        camera.position.set(cx, cy, cz)
        camera.matrixWorld.makeTranslation(cx, cy, cz)
        camera.matrixWorldInverse.makeTranslation(-cx, -cy, -cz)
        camera.projectionMatrix.copy(lastMatrix).multiply(camera.matrixWorld)
      } else {
        camera.position.set(0, 0, 0)
        camera.matrixWorld.identity()
        camera.matrixWorldInverse.identity()
        camera.projectionMatrix.copy(lastMatrix)
      }
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      depthFogRange(bldBounds, lastMatrix, shared.uFog.value)
      hasMatrix = true
      placeDevices()
      const reduced = reducedMotion()
      if (rippleMesh) rippleMat.uniforms.uTime.value = reduced ? 0.35 : performance.now() / 1000
      fat.resolution.set(gl.drawingBufferWidth, gl.drawingBufferHeight)
      fat.linewidth = LINE_PX * (window.devicePixelRatio || 1)
      rulerLineMat.resolution.set(gl.drawingBufferWidth, gl.drawingBufferHeight)
      rulerLineMat.linewidth = 2.5 * (window.devicePixelRatio || 1)
      if (shadowDirty && bldBounds) {
        updateShadowBounds()
        renderer.shadowMap.needsUpdate = true
        shadowDirty = false
      }
      renderer.render(scene, camera)
      if (rippleMesh && !reduced && !(typeof document !== 'undefined' && document.hidden)) map.triggerRepaint()
    },
    onRemove() {
      for (const u of unsubs) u()
      unsubs = []
      disposeGroup(bld)
      disposeGroup(roomGroup)
      roomMesh = null; roomShape = ''; roomSpans = []
      for (const o of devGroup.children) (o as THREE.InstancedMesh).dispose()
      devGroup.clear()
      shadowMesh?.dispose(); shadowGroup.clear(); shadowMesh = null
      haloMesh?.dispose(); haloGeo?.dispose(); haloGeo = null; haloGroup.clear(); haloMesh = null
      if (rippleMesh) { rippleMesh.geometry.dispose(); rippleMesh.dispose(); rippleGroup.clear(); rippleMesh = null }
      rulerLineGeo.dispose(); rulerDotGeo.dispose(); shadowGeo.dispose(); groundShadowGeo.dispose()
      keyLight.dispose(); fillLight.dispose()
      if (geos) releaseDeviceGeometries()
      for (const x of [...Object.values(mats).map((v) => v.m), depthMat, facadeMat, glassWallMat, groundShadowMat, roomMat, fat, bodyMat, ledMat, bodyGhostMat, ledGhostMat, guideMat, shadowMat, haloMat, rippleMat, rulerDotMat, rulerLineMat]) x.dispose()
      softTex.dispose()
      guideGeo.dispose()
      for (const x of [editSet, outSet, hoverSet]) { x.geo.dispose(); x.mat.dispose() }
      envRT?.dispose()
      if (gl0) releaseRenderer(gl0)
      renderer = null; map = null; envRT = null; scene.environment = null; devShape = ''; prevDevTierKey = ''; prevFloors = new Map(); prevCurLv = -1; geos = null; gl0 = null; hasMatrix = false
    },
    setBuilding(storeys, anchor) {
      pendingBld = { storeys, anchor }
      if (renderer) buildBuilding()
      map?.triggerRepaint()
    },
    setRoomFloors(list) {
      pendingRooms = list
      if (renderer) buildRoomFloors(true)
      map?.triggerRepaint()
    },
    setDevices(list) {
      devs = list
      const shape = deviceShapeOf(list)
      const tierKey = devTierKeyOf(list)
      if (renderer && shape === devShape && tierKey === prevDevTierKey) recolor()
      else if (renderer) { buildDevices(); devShape = shape }
      map?.triggerRepaint()
    },
    setFloors(cur, fl) {
      let anyChanged = cur !== prevCurLv || fl.size !== prevFloors.size
      let visChanged = false
      const next = new Map<number, FloorState>()
      for (const [lv, s] of fl) {
        const copy = { tier: s.tier, health: s.health }
        next.set(lv, copy)
        const prev = prevFloors.get(lv)
        if (!prev || prev.tier !== copy.tier || prev.health !== copy.health) anyChanged = true
        if (((prev?.tier ?? 0) > 1.5) !== (copy.tier > 1.5)) visChanged = true
      }
      for (const [lv, prev] of prevFloors) {
        if (!next.has(lv)) {
          anyChanged = true
          if (prev.tier > 1.5) visChanged = true
        }
      }
      if (!anyChanged) return
      prevFloors = next
      prevCurLv = cur
      floors = next
      shared.uCurLv.value = cur
      writeFloors()
      updateOutline()
      if (renderer && devTierKeyOf(devs) !== prevDevTierKey) buildDevices()
      if (visChanged) shadowDirty = true
    },
    setExplode(nk) {
      k = nk
      shared.uF.value = explodeFactor(nk)
      applySection()
      updateRuler()
      updateOutline()
    },
    setSection(s) {
      section = s
      applySection()
      map?.triggerRepaint()
    },
    setRuler(pts) {
      rulerPts = pts
      updateRuler()
      map?.triggerRepaint()
    },
    setImpact(impact) {
      const nextKey = impact && impact.size ? [...impact.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => `${k}:${v}`).join(';') : ''
      if (nextKey === impactKey) return
      impactKey = nextKey
      impactMap = impact && impact.size ? impact : null
      if (renderer) buildRipple()
      map?.triggerRepaint()
    },
    setHoverId(id) {
      if (id === hoverId) return
      hoverId = id
      if (renderer) updateHoverBox()
      map?.triggerRepaint()
    },
    setDragPreview(preview) {
      dragPreview = preview
      devKey = ''
      if (renderer) { recolor(); placeDevices() }
      map?.triggerRepaint()
    },
    setEditGuides(guides, level, drop = null) {
      let n = 0
      const z = guides && toInto ? slabZ(level) : null
      if (guides && toInto && z !== null) {
        for (const g of guides) n = writeLine(g.line, toInto, z, editSet.buf, n, MAX_EDIT)
        const z0 = drop && n < MAX_EDIT ? slabZ(drop.from) : null
        if (drop && z0 !== null) {
          toInto(drop.pt, _p)
          const o = n++ * 6, buf = editSet.buf
          buf[o] = buf[o + 3] = _p[0]
          buf[o + 1] = buf[o + 4] = _p[1]
          buf[o + 2] = z0
          buf[o + 5] = z
        }
      }
      editSet.show(n)
      map?.triggerRepaint()
    },
    slabLevelAt(point, prefer) {
      return castRay(point) ? slabLevelOnRay(_ray, polys, (lv) => floors.get(lv)?.tier ?? 0, explodeFactor(k), planeSpecs, prefer) : null
    },
    pick(point, devicesOnly = false) {
      if (!castRay(point)) return null
      const f = explodeFactor(k), ppm = pxPerMeter(map!.getZoom(), mercPerM), tl = toLocal!
      const key = devShape + ':' + f + ':' + map!.getZoom() // shortcut: cache kotak per (perangkat, zoom, terurai); mousemove tanpa gerak kamera tidak alokasi ulang
      if (boxes.key !== key) boxes = { key, list: devs.map((d) => ({ id: d.id, level: d.level, z0: d.z0, box: deviceBox(d, tl, f, ppm) })) }
      return pickTwin(_ray, boxes.list, devicesOnly ? [] : polys, (lv) => floors.get(lv)?.tier ?? 0, f, planeSpecs)
    },
    pickAt(point) {
      if (!castRay(point) || !toLngLat) return null
      const f = explodeFactor(k), ppm = pxPerMeter(map!.getZoom(), mercPerM), tl = toLocal!
      const key = devShape + ':' + f + ':' + map!.getZoom()
      if (boxes.key !== key) boxes = { key, list: devs.map((d) => ({ id: d.id, level: d.level, z0: d.z0, box: deviceBox(d, tl, f, ppm) })) }
      const r = pickTwinAt(_ray, boxes.list, polys, (lv) => floors.get(lv)?.tier ?? 0, f, planeSpecs)
      return r ? { hit: r.hit, pt: toLngLat([r.x, r.y]), level: r.hit.level, z0: r.z0, off: r.off, fh: r.fh } : null
    },
    pickPlane(point, level) {
      if (!castRay(point)) return null
      const q = polys.find((x) => x.kind === 'slab' && x.level === level)
      if (!q || Math.abs(_ray.direction.z) < 1e-9) return null
      const z = zAt(q.p, true, explodeFactor(k))
      const t = (z - _ray.origin.z) / _ray.direction.z
      if (t < 0) return null
      if (planeSpecs.length) {
        const span = clipRayToPlanes(_ray.origin.x, _ray.origin.y, _ray.origin.z, _ray.direction.x, _ray.direction.y, _ray.direction.z, planeSpecs)
        if (!span || t < span[0] - 1e-6 || t > span[1] + 1e-6) return null
      }
      return [_ray.origin.x + _ray.direction.x * t, _ray.origin.y + _ray.direction.y * t]
    },
  }
  function castRay(point: { x: number; y: number }): boolean {
    if (!hasMatrix || !map || !toLocal || map.getZoom() < minZoom) return false
    const cv = map.getCanvas(), w = cv.clientWidth, h = cv.clientHeight
    if (!w || !h) return false
    // Sinar manual: unproject NDC dekat/jauh lewat invers (mainMatrix·origin) → langsung di meter lokal (setFromCamera tidak berlaku untuk matriks MVP MapLibre)
    const nx = (point.x / w) * 2 - 1, ny = 1 - (point.y / h) * 2
    inv.copy(lastMatrix).invert()
    _vA.set(nx, ny, -1).applyMatrix4(inv)
    _vDir.set(nx, ny, 1).applyMatrix4(inv).sub(_vA).normalize()
    _ray.set(_vA, _vDir)
    return true
  }
}

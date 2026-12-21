import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { DeviceType } from '../types'

// Dimensi acuan tiap perangkat (meter); origin di tengah alas (y=0), muka depan +Z
export const DEVICE_SIZE: Record<
  DeviceType,
  { w: number; d: number; h: number; mount: 'ceiling' | 'wall' | 'floor' }
> = {
  ap: { w: 0.22, d: 0.22, h: 0.04, mount: 'ceiling' },
  switch: { w: 0.44, d: 0.28, h: 0.045, mount: 'wall' },
  router: { w: 0.3, d: 0.2, h: 0.06, mount: 'floor' },
  server: { w: 0.2, d: 0.45, h: 0.45, mount: 'floor' },
  ups: { w: 0.24, d: 0.42, h: 0.36, mount: 'floor' },
  patch: { w: 0.44, d: 0.16, h: 0.044, mount: 'wall' },
}

type DeviceGeoMap = Record<DeviceType, { body: THREE.BufferGeometry; led: THREE.BufferGeometry }>

const tmpColor = new THREE.Color()

// Normalisasi tiap primitif: pastikan normal ada sebelum non-indexed, hapus uv agar atribut seragam
function prep(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!raw.getAttribute('normal')) raw.computeVertexNormals()
  const g = raw.index ? raw.toNonIndexed() : raw.clone()
  raw.dispose()
  g.deleteAttribute('uv')
  return g
}

function paint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  tmpColor.setHex(hex)
  const n = g.getAttribute('position').count
  const buf = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    buf[i * 3] = tmpColor.r
    buf[i * 3 + 1] = tmpColor.g
    buf[i * 3 + 2] = tmpColor.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(buf, 3))
  return g
}

function paintBy(
  g: THREE.BufferGeometry,
  pick: (x: number, y: number, z: number) => number,
): THREE.BufferGeometry {
  const pos = g.getAttribute('position')
  const buf = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    tmpColor.setHex(pick(pos.getX(i), pos.getY(i), pos.getZ(i)))
    buf[i * 3] = tmpColor.r
    buf[i * 3 + 1] = tmpColor.g
    buf[i * 3 + 2] = tmpColor.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(buf, 3))
  return g
}

function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  hex?: number,
): THREE.BufferGeometry {
  const raw = new THREE.BoxGeometry(w, h, d)
  raw.translate(x, y, z)
  const g = prep(raw)
  return hex === undefined ? g : paint(g, hex)
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false)
  for (const p of parts) p.dispose()
  if (!merged) throw new Error('Gagal menggabungkan geometri perangkat 3D')
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}

// Access point plafon: piringan profil bubut + alur cincin LED torus di kubah
function buildAp(): { body: THREE.BufferGeometry; led: THREE.BufferGeometry } {
  const profile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.072, 0),
    new THREE.Vector2(0.075, 0.006),
    new THREE.Vector2(0.1, 0.009),
    new THREE.Vector2(0.11, 0.019),
    new THREE.Vector2(0.104, 0.029),
    new THREE.Vector2(0.08, 0.036),
    new THREE.Vector2(0.058, 0.0355),
    new THREE.Vector2(0.044, 0.0395),
    new THREE.Vector2(0, 0.04),
  ]
  const bodyRaw = prep(new THREE.LatheGeometry(profile, 20))
  paintBy(bodyRaw, (x, y, z) => {
    if (y < 0.0075) return 0x66707c // pelat dudukan plafon
    if (y < 0.014) return 0xc6cdd6 // bayangan bawah piringan
    const r = Math.hypot(x, z)
    if (y > 0.033 && r >= 0.05 && r <= 0.066) return 0xcdd4dd // alur cincin
    return 0xeaeff4 // cangkang putih matte
  })

  const ring = new THREE.TorusGeometry(0.058, 0.0065, 5, 16) // tabung cukup tebal agar warna status terbaca dari kamera atas
  ring.rotateX(Math.PI / 2)
  ring.translate(0, 0.039, 0)

  return {
    body: mergeParts([bodyRaw]),
    led: mergeParts([prep(ring)]),
  }
}

// Switch 1U: sasis pipih lebar, kuping rak gelap kiri-kanan, rongga port berlekuk di muka +Z
function buildSwitch(): { body: THREE.BufferGeometry; led: THREE.BufferGeometry } {
  const bodyParts = [
    // Sasis utama + pelat tutup atas
    box(0.404, 0.043, 0.264, 0, 0.0215, -0.008, 0x525b68),
    box(0.398, 0.002, 0.26, 0, 0.044, -0.008, 0x677180),
    // Bingkai muka depan pembentuk lekuk rongga port (z = 0.124..0.140)
    box(0.404, 0.009, 0.016, 0, 0.0405, 0.132, 0x434c59),
    box(0.404, 0.007, 0.016, 0, 0.0035, 0.132, 0x434c59),
    box(0.056, 0.029, 0.016, -0.174, 0.0215, 0.132, 0x434c59),
    box(0.016, 0.029, 0.016, 0.194, 0.0215, 0.132, 0x434c59),
    box(0.008, 0.029, 0.013, -0.022, 0.0215, 0.1305, 0x3b4450),
    box(0.012, 0.029, 0.014, 0.112, 0.0215, 0.131, 0x3b4450),
    // Blok soket port RJ45 (2 bank) + sangkar SFP+ di dalam lekuk
    box(0.116, 0.023, 0.005, -0.086, 0.021, 0.1265, 0x1e242c),
    box(0.116, 0.023, 0.005, 0.044, 0.021, 0.1265, 0x1e242c),
    box(0.064, 0.023, 0.006, 0.152, 0.021, 0.127, 0x262f3b),
    // Kuping rak kiri-kanan lebih gelap (flens depan + sayap samping)
    box(0.02, 0.043, 0.005, -0.212, 0.0225, 0.1355, 0x2d343e),
    box(0.02, 0.043, 0.005, 0.212, 0.0225, 0.1355, 0x2d343e),
    box(0.004, 0.043, 0.026, -0.204, 0.0225, 0.125, 0x2d343e),
    box(0.004, 0.043, 0.026, 0.204, 0.0225, 0.125, 0x2d343e),
  ]

  // Strip status kiri + deret titik LED aktivitas port & SFP+ di bibir muka depan
  const portXs = [-0.132, -0.104, -0.076, -0.048, 0.002, 0.03, 0.058, 0.086]
  const ledParts = [
    box(0.02, 0.005, 0.004, -0.174, 0.026, 0.141),
    ...portXs.map((x) => box(0.012, 0.0035, 0.0035, x, 0.0395, 0.141)),
    box(0.01, 0.0035, 0.0035, 0.136, 0.0395, 0.141),
    box(0.01, 0.0035, 0.0035, 0.166, 0.0395, 0.141),
  ]

  return { body: mergeParts(bodyParts), led: mergeParts(ledParts) }
}

// Router: kotak bertingkat + 2 antena tegak ujung membulat di belakang, bar LED tipis di depan
function buildRouter(): { body: THREE.BufferGeometry; led: THREE.BufferGeometry } {
  const antennaProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.0072, 0),
    new THREE.Vector2(0.0072, 0.014),
    new THREE.Vector2(0.0058, 0.022),
    new THREE.Vector2(0.0046, 0.151),
    new THREE.Vector2(0.0032, 0.1575),
    new THREE.Vector2(0, 0.16),
  ]
  const makeAntenna = (x: number) => {
    const raw = new THREE.LatheGeometry(antennaProfile, 8)
    raw.translate(x, 0.042, -0.098)
    const g = prep(raw)
    return paintBy(g, (_vx, vy) => (vy < 0.058 ? 0x3b4452 : 0x232931))
  }

  const bodyParts = [
    // Empat kaki karet alas
    box(0.024, 0.005, 0.024, -0.122, 0.0025, -0.072, 0x252b33),
    box(0.024, 0.005, 0.024, 0.122, 0.0025, -0.072, 0x252b33),
    box(0.024, 0.005, 0.024, -0.122, 0.0025, 0.072, 0x252b33),
    box(0.024, 0.005, 0.024, 0.122, 0.0025, 0.072, 0x252b33),
    // Bodi bawah, cangkang atas, dan dek miring
    box(0.292, 0.024, 0.192, 0, 0.017, 0, 0x3b4452),
    box(0.3, 0.023, 0.2, 0, 0.0405, 0, 0x677281),
    box(0.276, 0.008, 0.176, 0, 0.056, 0, 0x7a8595),
    // Kisi ventilasi tipis di punggung atas
    box(0.18, 0.0025, 0.007, 0, 0.0605, -0.046, 0x454f5d),
    box(0.18, 0.0025, 0.007, 0, 0.0605, -0.026, 0x454f5d),
    box(0.18, 0.0025, 0.007, 0, 0.0605, -0.006, 0x454f5d),
    // Visor gelap muka depan
    box(0.256, 0.015, 0.004, 0, 0.04, 0.099, 0x262d37),
    // Pangkal engsel SMA + 2 antena tegak belakang
    box(0.014, 0.016, 0.014, -0.098, 0.036, -0.098, 0x353d49),
    box(0.014, 0.016, 0.014, 0.098, 0.036, -0.098, 0x353d49),
    makeAntenna(-0.098),
    makeAntenna(0.098),
  ]

  const ledParts = [
    box(0.13, 0.0045, 0.004, 0, 0.04, 0.102),
    box(0.012, 0.0045, 0.004, -0.088, 0.04, 0.102),
    box(0.012, 0.0045, 0.004, 0.088, 0.04, 0.102),
  ]

  return { body: mergeParts(bodyParts), led: mergeParts(ledParts) }
}

// Server menara mini: sasis vertikal ramping, kisi ventilasi horizontal di depan, kolom titik LED
function buildServer(): { body: THREE.BufferGeometry; led: THREE.BufferGeometry } {
  const grillSlats: THREE.BufferGeometry[] = []
  for (let i = 0; i < 9; i++) {
    grillSlats.push(box(0.152, 0.011, 0.012, 0, 0.062 + i * 0.037, 0.217, 0x4d5665))
  }

  const bodyParts = [
    // Empat kaki penopang
    box(0.028, 0.012, 0.038, -0.076, 0.006, -0.194, 0x1e232b),
    box(0.028, 0.012, 0.038, 0.076, 0.006, -0.194, 0x1e232b),
    box(0.028, 0.012, 0.038, -0.076, 0.006, 0.194, 0x1e232b),
    box(0.028, 0.012, 0.038, 0.076, 0.006, 0.194, 0x1e232b),
    // Bodi menara utama + tutup atas
    box(0.196, 0.432, 0.432, 0, 0.228, -0.009, 0x3f4754),
    box(0.2, 0.008, 0.446, 0, 0.446, -0.002, 0x5c6674),
    // Bingkai muka depan + latar rongga kisi gelap
    box(0.02, 0.43, 0.018, -0.09, 0.227, 0.216, 0x555f6e),
    box(0.02, 0.43, 0.018, 0.09, 0.227, 0.216, 0x555f6e),
    box(0.16, 0.052, 0.018, 0, 0.416, 0.216, 0x495260),
    box(0.16, 0.026, 0.018, 0, 0.025, 0.216, 0x495260),
    box(0.16, 0.352, 0.004, 0, 0.214, 0.209, 0x1b2028),
    ...grillSlats,
  ]

  // Kolom 5 titik LED vertikal di pilar bezel kanan depan
  const ledParts = Array.from({ length: 5 }, (_, i) =>
    box(0.006, 0.009, 0.004, 0.09, 0.32 + i * 0.024, 0.226),
  )

  return { body: mergeParts(bodyParts), led: mergeParts(ledParts) }
}

function buildUps(): { body: THREE.BufferGeometry; led: THREE.BufferGeometry } {
  const bodyParts = [
    box(0.24, 0.34, 0.42, 0, 0.18, 0, 0x2d333d),
    box(0.22, 0.08, 0.012, 0, 0.29, 0.212, 0x1b2028),
    box(0.2, 0.012, 0.4, 0, 0.006, 0, 0x1b2028),
  ]
  const ledParts = [box(0.08, 0.012, 0.004, 0, 0.29, 0.22)]
  return { body: mergeParts(bodyParts), led: mergeParts(ledParts) }
}

function buildPatch(): { body: THREE.BufferGeometry; led: THREE.BufferGeometry } {
  const bodyParts = [
    box(0.44, 0.044, 0.16, 0, 0.022, 0, 0x3b424d),
    box(0.4, 0.024, 0.008, 0, 0.022, 0.082, 0x22272f),
  ]
  const ledParts = [box(0.016, 0.006, 0.004, 0.19, 0.022, 0.087)]
  return { body: mergeParts(bodyParts), led: mergeParts(ledParts) }
}

let cached: DeviceGeoMap | null = null
let refCount = 0

// Kembalikan geometri ter-cache untuk keenam jenis perangkat
export function deviceGeometries(): DeviceGeoMap {
  if (!cached) {
    cached = {
      ap: buildAp(),
      switch: buildSwitch(),
      router: buildRouter(),
      server: buildServer(),
      ups: buildUps(),
      patch: buildPatch(),
    }
  }
  return cached
}

// Tandai pemakaian geometri bersama oleh satu layer agar dispose tidak menghancurkan VBO milik layer lain
export function retainDeviceGeometries(): DeviceGeoMap {
  refCount++
  return deviceGeometries()
}

// Lepas pemakaian; buang VBO dan kosongkan cache hanya saat tak ada lagi layer yang memakainya
export function releaseDeviceGeometries(): void {
  if (refCount > 0) refCount--
  if (refCount === 0 && cached) {
    const old = cached
    cached = null
    for (const key of Object.keys(old) as DeviceType[]) {
      old[key].body.dispose()
      old[key].led.dispose()
    }
  }
}

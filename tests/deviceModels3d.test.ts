import * as THREE from 'three'
import { mountOf } from '../src/mount'
import { DEVICE_SIZE, deviceGeometries } from '../src/components/deviceModels3d'
import type { DeviceType } from '../src/types'

const TYPES: DeviceType[] = ['ap', 'switch', 'router', 'server']

function triCount(g: THREE.BufferGeometry): number {
  return g.index ? g.index.count / 3 : g.getAttribute('position').count / 3
}

function bboxOf(g: THREE.BufferGeometry): THREE.Box3 {
  g.computeBoundingBox()
  return g.boundingBox!.clone()
}

function assertValidGeometry(g: THREE.BufferGeometry, expectColor: boolean) {
  const pos = g.getAttribute('position')
  const norm = g.getAttribute('normal')
  expect(pos).toBeDefined()
  expect(norm).toBeDefined()
  expect(pos.count).toBeGreaterThan(0)
  expect(norm.count).toBe(pos.count)
  expect(g.getAttribute('uv')).toBeUndefined()

  if (g.index) {
    expect(g.index.count % 3).toBe(0)
  } else {
    expect(pos.count % 3).toBe(0)
  }

  const col = g.getAttribute('color')
  if (expectColor) {
    expect(col).toBeDefined()
    expect(col.count).toBe(pos.count)
  } else {
    expect(col).toBeUndefined()
  }

  for (const attr of [pos, norm, ...(col ? [col] : [])]) {
    const arr = attr.array
    for (let i = 0; i < arr.length; i++) {
      expect(Number.isFinite(arr[i])).toBe(true)
    }
  }
  for (let i = 0; i < norm.count; i++) {
    const len = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i))
    expect(len).toBeGreaterThan(0.95)
    expect(len).toBeLessThan(1.05)
  }
}

describe('deviceModels3d', () => {
  const geos = deviceGeometries()

  it('mengekspor ukuran dan tipe pemasangan sesuai kontrak', () => {
    expect(mountOf({ type: 'ap' })).toBe('ceiling')
    expect(mountOf({ type: 'switch' })).toBe('wall')
    expect(mountOf({ type: 'router' })).toBe('ceiling')
    expect(mountOf({ type: 'server' })).toBe('floor')
    expect(mountOf({ type: 'ap', mount: 'wall' })).toBe('wall')
  })

  it('meng-cache hasil panggilan deviceGeometries()', () => {
    const again = deviceGeometries()
    expect(again).toBe(geos)
    for (const t of TYPES) {
      expect(again[t].body).toBe(geos[t].body)
      expect(again[t].led).toBe(geos[t].led)
    }
  })

  for (const t of TYPES) {
    describe(`perangkat ${t}`, () => {
      const { body, led } = geos[t]
      const spec = DEVICE_SIZE[t]
      const bodyBox = bboxOf(body)
      const ledBox = bboxOf(led)
      const size = bodyBox.getSize(new THREE.Vector3())
      const center = bodyBox.getCenter(new THREE.Vector3())

      it('memiliki geometri body & led yang valid tanpa NaN dan atribut seragam', () => {
        assertValidGeometry(body, true)
        assertValidGeometry(led, false)
      })

      it('memiliki variasi warna vertex pada body agar terbaca tanpa tekstur', () => {
        const col = body.getAttribute('color')
        const shades = new Set<string>()
        for (let i = 0; i < col.count; i++) {
          shades.add(`${col.getX(i).toFixed(2)},${col.getY(i).toFixed(2)},${col.getZ(i).toFixed(2)}`)
        }
        expect(shades.size).toBeGreaterThanOrEqual(2)
      })

      it('alas menempel di y≈0 dan terpusat di bidang XZ', () => {
        expect(Math.abs(bodyBox.min.y)).toBeLessThan(1e-4)
        expect(Math.abs(center.x)).toBeLessThan(0.02)
        expect(Math.abs(center.z)).toBeLessThan(0.02)
      })

      it('bounding box cocok DEVICE_SIZE dalam toleransi 15%', () => {
        expect(Math.abs(size.x - spec.w) / spec.w).toBeLessThanOrEqual(0.15)
        expect(Math.abs(size.z - spec.d) / spec.d).toBeLessThanOrEqual(0.15)
        if (t === 'router') {
          // Antena tegak di belakang menambah tinggi di atas tinggi bodi
          expect(size.y).toBeGreaterThan(spec.h + 0.1)
          expect(size.y).toBeLessThan(spec.h + 0.2)
        } else {
          expect(Math.abs(size.y - spec.h) / spec.h).toBeLessThanOrEqual(0.15)
        }
      })

      it('jumlah segitiga berada di bawah batas (body ≤ 600, led ≤ 200)', () => {
        expect(triCount(body)).toBeGreaterThan(12)
        expect(triCount(body)).toBeLessThanOrEqual(600)
        expect(triCount(led)).toBeGreaterThan(0)
        expect(triCount(led)).toBeLessThanOrEqual(200)
      })

      it('LED berada di permukaan atau sedikit di luar body', () => {
        const nearBody = bodyBox.clone().expandByScalar(0.008)
        expect(nearBody.containsBox(ledBox)).toBe(true)

        if (t === 'ap') {
          // Cincin LED pada permukaan atas kubah AP
          expect(ledBox.max.y).toBeGreaterThanOrEqual(bodyBox.max.y - 0.002)
          expect(ledBox.max.y - bodyBox.max.y).toBeLessThanOrEqual(0.006)
        } else {
          // LED pada muka depan (+Z)
          expect(ledBox.max.z).toBeGreaterThanOrEqual(bodyBox.max.z - 0.001)
          expect(ledBox.max.z - bodyBox.max.z).toBeLessThanOrEqual(0.006)
        }
      })
    })
  }

  it('keempat siluet berbeda nyata dari rasio bounding box w:d:h', () => {
    const ratios = TYPES.map((t) => {
      const s = bboxOf(geos[t].body).getSize(new THREE.Vector3())
      const maxDim = Math.max(s.x, s.y, s.z)
      return { t, v: new THREE.Vector3(s.x / maxDim, s.y / maxDim, s.z / maxDim) }
    })

    for (let i = 0; i < ratios.length; i++) {
      for (let j = i + 1; j < ratios.length; j++) {
        expect(ratios[i].v.distanceTo(ratios[j].v)).toBeGreaterThan(0.25)
      }
    }
  })
})

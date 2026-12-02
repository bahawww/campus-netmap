import * as THREE from 'three'
import type { DeviceType } from '../types'

// STUB sementara W-R: ditimpa modul W-D (swarm/v4-devices) saat merge. Kontrak: meter, origin di tengah alas, +Y ke atas.
export const DEVICE_SIZE: Record<DeviceType, { w: number; d: number; h: number; mount: 'ceiling' | 'wall' | 'floor' }> = {
  ap: { w: 0.2, d: 0.2, h: 0.04, mount: 'ceiling' },
  switch: { w: 0.44, d: 0.28, h: 0.045, mount: 'wall' },
  router: { w: 0.44, d: 0.4, h: 0.09, mount: 'wall' },
  server: { w: 0.6, d: 1, h: 2, mount: 'floor' },
}

export function deviceGeometries(): Record<DeviceType, { body: THREE.BufferGeometry; led: THREE.BufferGeometry }> {
  const box = (w: number, h: number, d: number, y: number, z = 0) => new THREE.BoxGeometry(w, h, d).translate(0, y, z)
  const one = ({ w, d, h }: { w: number; d: number; h: number }) => ({ body: box(w, h, d, h / 2), led: box(w * 0.3, h * 0.25, 0.01, h * 0.6, d / 2 + 0.006) })
  return { ap: one(DEVICE_SIZE.ap), switch: one(DEVICE_SIZE.switch), router: one(DEVICE_SIZE.router), server: one(DEVICE_SIZE.server) }
}

import * as THREE from 'three'

// Satu WebGLRenderer per konteks GL peta, dipakai bersama layer kabel dan gedung/perangkat (hitung referensi)
type GL = WebGLRenderingContext | WebGL2RenderingContext
const pool = new WeakMap<GL, { r: THREE.WebGLRenderer; n: number }>()

export function acquireRenderer(canvas: HTMLCanvasElement, gl: GL): THREE.WebGLRenderer {
  let e = pool.get(gl)
  if (!e) {
    const r = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true })
    r.autoClear = false
    r.localClippingEnabled = true
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFSoftShadowMap
    r.shadowMap.autoUpdate = false
    e = { r, n: 0 }
    pool.set(gl, e)
  }
  e.n++
  return e.r
}

export function releaseRenderer(gl: GL) {
  const e = pool.get(gl)
  if (!e || --e.n > 0) return
  e.r.dispose()
  pool.delete(gl)
}

// Awal tiap render custom layer: state three bersih (MapLibre mengubah state GL) dan viewport ikut ukuran kanvas saat ini (peta bisa di-resize)
export function beginFrame(r: THREE.WebGLRenderer, gl: GL) {
  r.resetState()
  r.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
}

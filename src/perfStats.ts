import type { Map as MaplibreMap } from 'maplibre-gl'

// Panel FPS/CPU/GPU untuk mengukur peta + twin 3D. Aktif hanya dengan `?perf` di URL; dibaca sekali saat modul dimuat karena router boleh membuang parameter asing.
export const PERF_ON = typeof location !== 'undefined' && new URLSearchParams(location.search).has('perf')

const BEGIN_LAYER = 'perf-begin'

export async function attachPerfStats(map: MaplibreMap) {
  const { default: Stats } = await import('stats-gl')
  const stats = new Stats({ trackGPU: true, horizontal: false })
  const canvas = map.getCanvas()
  // Konteks GL milik MapLibre (getContext mengembalikan konteks yang sudah ada); renderer three dipakai bersama banyak layer, jadi jangan init lewat renderer
  await stats.init(canvas.getContext('webgl2') ?? canvas)
  Object.assign(stats.dom.style, { top: 'auto', bottom: '8px', left: '8px', zIndex: '50' })
  document.body.appendChild(stats.dom)

  // prerender semua custom layer jalan sebelum draw pertama frame; event 'render' datang setelah frame selesai
  let open = false
  const ensureLayer = () => {
    if (map.getLayer(BEGIN_LAYER)) return
    try { map.addLayer({ id: BEGIN_LAYER, type: 'custom', prerender: () => { stats.begin(); open = true }, render: () => {} }) } catch { /* style belum siap; styledata berikutnya mencoba lagi */ }
  }
  ensureLayer()
  map.on('styledata', ensureLayer) // setStyle membuang custom layer
  map.once('remove', () => stats.dom.remove())
  map.on('render', () => {
    if (!open) return
    stats.end()
    stats.update()
    open = false
  })
}

import { setWorkerUrl } from 'maplibre-gl'

// MapLibre v6 mencari file worker di sebelah file utamanya; setelah dibundel
// file itu tidak ikut, jadi URL-nya diset manual.
// URL aset worker lewat new URL(..., import.meta.url) (bukan sufiks ?url) supaya dikenali bundler mana pun
setWorkerUrl(new URL('../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href)

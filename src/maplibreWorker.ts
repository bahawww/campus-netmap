import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

// MapLibre v6 mencari file worker di sebelah file utamanya; setelah dibundel Vite
// file itu tidak ikut, jadi URL-nya diset manual.
setWorkerUrl(workerUrl)

// Service worker ringan untuk mode baca offline di ruang MDF/basement tanpa sinyal.
// Hanya meng-cache aset statis /_next/static/*, tile peta dasar /basemap/*, manifest, ikon, dan kerangka halaman secara network-first.
const CACHE = 'netmap-shell-v3'
const SHELL_URLS = ['/', '/digital-twin', '/perangkat', '/manifest.json', '/favicon.svg?v=3']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL_URLS).catch(() => undefined)),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/collab') || url.pathname.startsWith('/mcp')) return

  // Aset bertanda hash Next.js produksi (bukan chunk dev ._.) dan tile peta dasar: cache-first
  if ((url.pathname.startsWith('/_next/static/') && !url.pathname.includes('._.')) || url.pathname.startsWith('/basemap/')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone()
          void caches.open(CACHE).then((c) => c.put(req, copy))
        }
        return res
      })),
    )
    return
  }

  // Navigasi & aset statis lain: network-first dengan fallback cache offline
  if (req.mode === 'navigate' || url.pathname === '/manifest.json' || url.pathname.startsWith('/favicon')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            void caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('/digital-twin'))),
    )
  }
})

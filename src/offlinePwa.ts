// Pendaftaran Service Worker hanya di lingkungan produksi browser agar tidak mengganggu dev/test.
let registered = false

export function registerOfflinePwa(): void {
  if (registered) return
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
  if (env && env.NODE_ENV !== 'production') {
    // Cabut SW sisa produksi (mis. alpha yang beralih ke next dev) agar chunk dev tidak tertahan cache-first
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const r of regs) void r.unregister()
      }).catch(() => undefined)
    }
    if ('caches' in window) {
      void caches.keys().then((ks) => {
        for (const k of ks) if (k.startsWith('netmap-shell-')) void caches.delete(k)
      }).catch(() => undefined)
    }
    return
  }
  if (!('serviceWorker' in navigator)) return
  registered = true
  const register = () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Abaikan bila browser menolak SW (mis. HTTP non-localhost)
    })
  }
  // Dipanggil dari efek React, yang biasanya berjalan setelah event load lewat
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}

import type { NextConfig } from 'next'

export const LEGACY_REDIRECTS = [
  { source: '/d/:id', destination: '/digital-twin?node=:id', permanent: false },
  { source: '/anomali', destination: '/digital-twin', permanent: false },
  { source: '/log', destination: '/', permanent: false },
]

const config: NextConfig = {
  typescript: { tsconfigPath: 'tsconfig.next.json' },
  allowedDevOrigins: ['map.louvre.my.id'],
  // Kunjungan ulang halaman dinamis (mis. /perangkat/:id lalu kembali) memakai cache klien 5 menit, bukan round trip RSC lagi.
  // Aman: halaman app/(shell)/** tidak membawa data server (data datang lewat /api dan Yjs di klien).
  experimental: { staleTimes: { dynamic: 300 } },
  // Tautan lama: label QR /d/<id> yang sudah tercetak membuka perangkat itu di peta penuh; halaman Anomali (dihapus 2026-12-11)
  // dan Log/Syslog (dihapus 2026-12-15) dialihkan ke Digital twin dan Ringkasan
  async redirects() {
    return [...LEGACY_REDIRECTS]
  },
}
export default config

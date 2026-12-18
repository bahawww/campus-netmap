import type { NextConfig } from 'next'

export const LEGACY_REDIRECTS = [
  { source: '/d/:id', destination: '/digital-twin?node=:id', permanent: false },
  { source: '/anomali', destination: '/digital-twin', permanent: false },
  { source: '/log', destination: '/', permanent: false },
]

const config: NextConfig = {
  typescript: { tsconfigPath: 'tsconfig.next.json' },
  allowedDevOrigins: ['map.louvre.my.id'],
  // Tautan lama: label QR /d/<id> yang sudah tercetak membuka perangkat itu di peta penuh; halaman Anomali (dihapus 2026-12-11)
  // dan Log/Syslog (dihapus 2026-12-15) dialihkan ke Digital twin dan Ringkasan
  async redirects() {
    return [...LEGACY_REDIRECTS]
  },
}
export default config

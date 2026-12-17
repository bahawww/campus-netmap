import { notFound } from 'next/navigation'
import { AstryxSide } from './side'

// Pasangan rute /dev/parity-w3/ui. Hanya hidup kalau NETMAP_DEV_PAGES=1 atau `next dev`; produksi biasa menjawab 404.
export const dynamic = 'force-dynamic'

export default function Page() {
  if (process.env.NODE_ENV === 'production' && process.env.NETMAP_DEV_PAGES !== '1') notFound()
  return <AstryxSide />
}

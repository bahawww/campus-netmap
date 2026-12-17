import '../../globals.css'
import { notFound } from 'next/navigation'
import { Parity } from '../../../src/dev/parity-w6/Parity'

// Hanya dev: produksi menjawab 404 kecuali NETMAP_DEV_PAGES=1 (dipakai untuk mengambil screenshot dari build produksi lokal).
export const dynamic = 'force-dynamic'

export default function Page() {
  if (process.env.NODE_ENV === 'production' && process.env.NETMAP_DEV_PAGES !== '1') notFound()
  return <Parity />
}

import { notFound } from 'next/navigation'
import '../../globals.css'
import { Gallery } from './Gallery'

// Halaman pengembangan: galeri semua primitif src/ui, terang dan gelap berdampingan. Tidak ada di produksi tanpa NETMAP_DEV_PAGES=1.
export const dynamic = 'force-dynamic'

export default function Page() {
  if (process.env.NODE_ENV === 'production' && process.env.NETMAP_DEV_PAGES !== '1') notFound()
  return <Gallery />
}

import '../../globals.css'
import { notFound } from 'next/navigation'
import { ParityEntry } from './entry'

// Halaman uji paritas Astryx vs src/ui (F2-W2). Hanya hidup bila NETMAP_DEV_PAGES=1 di lingkungan server (dibaca saat runtime,
// jadi build produksi yang sama bisa dipotret di Playwright, tanpa `next dev`). Tanpa env itu: 404.
export const dynamic = 'force-dynamic'

export default function Page() {
  if (process.env.NETMAP_DEV_PAGES !== '1') notFound()
  return <ParityEntry />
}

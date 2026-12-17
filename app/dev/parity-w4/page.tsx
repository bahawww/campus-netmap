import { notFound } from 'next/navigation'
import '../../globals.css'
import { Parity } from './client'

// Halaman dev: hanya hidup bila NETMAP_DEV_PAGES=1 (dibaca saat permintaan, bukan saat build). Selain itu 404.
export const dynamic = 'force-dynamic'

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (process.env.NETMAP_DEV_PAGES !== '1') notFound()
  const q = await searchParams
  return <Parity scenario={q.s ?? 'index'} lib={q.lib === 'ui' ? 'ui' : 'astryx'} />
}

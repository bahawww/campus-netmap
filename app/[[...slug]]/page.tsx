import { ClientOnly } from './client'

// Dinamis, bukan prerender per jalur: tiap jalur SPA baru tidak ditulis ke .next/server (cache tumbuh tanpa batas di container)
export const dynamic = 'force-dynamic'

export default function Page() {
  return <ClientOnly />
}

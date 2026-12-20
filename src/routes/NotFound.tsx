import Shell from '../shell/Shell'
import { EmptyState } from '../ui'
import { EmptyFigure } from '../components/EmptyFigure'
import { navigate } from '../router'

// Isi "Halaman tidak ditemukan" di dalam Shell: jalur tanpa rute (app/not-found.tsx) dan detail bersegmen lebih dari satu
export default function NotFound({ path }: { path: string }) {
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Tidak ditemukan' }]}>
      <div className="mx-auto max-w-360"><EmptyState icon={<EmptyFigure name="Query" label="Query: halaman tidak ditemukan" page />} title="Halaman tidak ditemukan" description={`Tidak ada halaman di ${path}.`} actions={<a href="/" onClick={(e) => { e.preventDefault(); navigate('/') }} className="text-body text-action hover:underline">Kembali ke Ringkasan</a>} /></div>
    </Shell>
  )
}

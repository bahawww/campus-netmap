import { ShellClient } from '../src/routes/ShellClient'
import { NotFoundRoute } from '../src/routes/routes'

// Jalur tanpa rute: isi "Halaman tidak ditemukan" yang sama, di dalam Shell yang sama dengan app/(shell)/layout.tsx
export default function NotFound() {
  return <ShellClient><NotFoundRoute /></ShellClient>
}

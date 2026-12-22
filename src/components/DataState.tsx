import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ErrorState } from './ErrorState'

// F4: satu pola state data untuk setiap blok: memuat, kosong, galat, dan batas waktu.
// Kerangka tidak boleh tampil tanpa akhir: setelah timeoutMs blok berganti ke pesan dengan
// tombol Coba lagi (paling banyak maxRetries kali, lalu Muat ulang halaman). Pesan memakai
// role="alert" dari ErrorState, jadi pembaca layar mengumumkannya.
export const DATA_TIMEOUT_MS = 10_000
export const DATA_MAX_RETRIES = 3

/** true setelah `loading` bertahan lebih dari ms; attempt baru memulai hitungan dari nol */
export function useLoadTimeout(loading: boolean, ms = DATA_TIMEOUT_MS, attempt = 0) {
  const [expired, setExpired] = useState<number | null>(null)
  useEffect(() => {
    if (!loading) return
    const t = setTimeout(() => setExpired(attempt), ms)
    return () => clearTimeout(t)
  }, [loading, ms, attempt])
  return loading && expired === attempt
}

export interface DataStateProps {
  /** Nama blok dalam huruf kecil, mis. "daftar perangkat" */
  label: string
  loading: boolean
  error?: string | null
  empty?: boolean
  onRetry?: () => void
  skeleton: ReactNode
  emptyContent?: ReactNode
  timeoutMs?: number
  maxRetries?: number
  className?: string
  children?: ReactNode
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function DataState({ label, loading, error, empty, onRetry, skeleton, emptyContent, timeoutMs = DATA_TIMEOUT_MS, maxRetries = DATA_MAX_RETRIES, className, children }: DataStateProps) {
  const [tries, setTries] = useState(0)
  const wasLoadingRef = useRef(loading)
  if (loading) wasLoadingRef.current = true
  const timedOut = useLoadTimeout(loading && !error, timeoutMs, tries)
  const exhausted = tries >= maxRetries
  const retry = onRetry && !exhausted ? () => { setTries((n) => n + 1); onRetry() } : undefined
  const reload = () => location.reload()
  const tail = exhausted ? ` Sudah dicoba ${maxRetries} kali. Muat ulang halaman, atau hubungi admin jaringan bila tetap gagal.` : ''

  if (error) {
    return (
      <ErrorState
        className={className}
        title={`Gagal memuat ${label}`}
        description={`${error}.${tail}`.replace('..', '.')}
        retryLabel={exhausted ? 'Muat ulang halaman' : 'Coba lagi'}
        onRetry={exhausted ? reload : retry}
      />
    )
  }
  if (timedOut) {
    return (
      <ErrorState
        className={className}
        title={`${cap(label)} belum termuat`}
        description={`Server belum menjawab dalam ${Math.round(timeoutMs / 1000)} detik. Periksa koneksi, lalu coba lagi.${tail}`}
        retryLabel={exhausted ? 'Muat ulang halaman' : 'Coba lagi'}
        onRetry={exhausted ? reload : retry}
      />
    )
  }
  if (loading) return <>{skeleton}</>
  const content = empty ? emptyContent : children
  if (wasLoadingRef.current) return <div data-handoff="" className="ui-handoff-in">{content}</div>
  return <>{content}</>
}

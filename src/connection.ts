import { useEffect, useState } from 'react'
import { useSync } from './collab'
import { useLive } from './live'
import { useMetrics } from './metrics/client'
import { connectionState, type ConnectionState } from './connectionState'

export * from './connectionState'

// Sumber metrik belum diketahui paling lama 1,5 dtk sebelum dianggap Live atau Data contoh
const CHECK_MS = 1500
let firstMount = 0
// Tes: mulai jendela 'memeriksa' dari nol (firstMount modul bertahan antar render dalam satu berkas tes)
export const resetConnectionCheck = () => { firstMount = 0 }

export function useConnection(): ConnectionState {
  const summaryKnown = useMetrics((s) => s.summary !== undefined)
  const dummy = useMetrics((s) => s.summary?.source === 'dummy')
  const metricsError = useMetrics((s) => !!s.error)
  const liveEnabled = useLive((s) => s.enabled)
  const liveOk = useLive((s) => s.ok)
  const liveStale = useLive((s) => s.stale)
  const collab = useSync((s) => s.status)
  // Batas tunggu dihitung dari pemakai pertama, jadi chip dan badge berganti label bersamaan
  const [waited, setWaited] = useState(() => firstMount > 0 && Date.now() - firstMount >= CHECK_MS)
  useEffect(() => {
    if (waited) return
    if (!firstMount) firstMount = Date.now()
    const t = setTimeout(() => setWaited(true), Math.max(0, CHECK_MS - (Date.now() - firstMount)))
    return () => clearTimeout(t)
  }, [waited])
  return connectionState({ summaryKnown, dummy, metricsError, liveEnabled, liveOk, liveStale, collab, waited })
}

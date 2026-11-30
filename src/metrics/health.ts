import type { Tone } from '../formwork/styles'
import type { Health } from './types'

// Label dan warna status perangkat/gedung, sama di semua halaman
export const HEALTH: Record<Health, { tone: Tone; label: string }> = {
  online: { tone: 'success', label: 'Online' }, warning: { tone: 'warning', label: 'Peringatan' }, down: { tone: 'error', label: 'Down' }, unknown: { tone: 'neutral', label: 'Tidak dipantau' },
}

import { cn } from '../../ui/cn'
import type { TwinTone } from '../../twinLevel'

// Titik status 8 px untuk digital twin. ok/warn/down: titik isi; offline (Terputus): cincin putus-putus abu tanpa isi;
// empty (tanpa perangkat): titik garis netral. Dekoratif: teks status selalu ditulis di sebelahnya.
const TONE: Record<TwinTone, string> = {
  ok: 'bg-status-ok-dot',
  warn: 'bg-status-warn-dot',
  down: 'bg-status-danger-dot',
  offline: 'border border-dashed border-status-unknown bg-transparent',
  empty: 'bg-line-strong',
}

export function ToneDot({ tone, className }: { tone: TwinTone; className?: string }) {
  return <span aria-hidden="true" data-tone={tone} className={cn('inline-block size-2 shrink-0 rounded-full', TONE[tone], className)} />
}

/** Warna teks kata status (Mati, Peringatan, Normal, Terputus). */
export const TONE_TEXT: Record<TwinTone, string> = {
  ok: 'text-status-ok',
  warn: 'text-status-warn',
  down: 'text-status-danger',
  offline: 'text-fg-muted',
  empty: 'text-fg-muted',
}

/** Latar ubin ikon diwarnai status. */
export const TONE_TILE: Record<TwinTone, string> = {
  ok: 'bg-status-ok-surface text-status-ok',
  warn: 'bg-status-warn-surface text-status-warn',
  down: 'bg-status-danger-surface text-status-danger',
  offline: 'bg-surface-subtle text-fg-muted',
  empty: 'bg-surface-subtle text-fg-muted',
}

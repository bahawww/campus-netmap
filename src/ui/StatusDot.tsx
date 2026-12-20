import type { ReactNode } from 'react'
import { cn } from './cn'

// disconnected = Terputus: cincin putus-putus abu tanpa isi (tidak dihitung mati).
export type StatusDotVariant = 'success' | 'error' | 'warning' | 'neutral' | 'info' | 'disconnected'

// Token B (forms.html §status): titik ok-dot / warn-dot / crit; warna titik lebih terang dari warna teks status.
const TONE: Record<StatusDotVariant, string> = {
  success: 'bg-status-ok-dot',
  error: 'bg-status-danger-dot',
  warning: 'bg-status-warn-dot',
  neutral: 'bg-line-strong',
  info: 'bg-action',
  disconnected: 'border border-dashed border-line-strong bg-transparent',
}
// Cincin lembut 3 px untuk status hidup ("Langsung", alarm berjalan): warna titik 20%.
const HALO: Record<StatusDotVariant, string> = {
  success: 'ring-3 ring-status-ok-dot/20',
  error: 'ring-3 ring-status-danger-dot/20',
  warning: 'ring-3 ring-status-warn-dot/20',
  neutral: 'ring-3 ring-line-strong/20',
  info: 'ring-3 ring-action/20',
  disconnected: '',
}

// Titik 8. Warna saja tidak cukup untuk pembaca layar: label jadi nama aksesibel.
export function StatusDot({ variant, label, hasHalo, className }: {
  variant: StatusDotVariant
  label: string
  /** Cincin lembut 3 px (status hidup, mis. "Langsung"). */
  hasHalo?: boolean
  className?: string
}) {
  return <span role="img" aria-label={label} className={cn('inline-block size-2 shrink-0 rounded-full', TONE[variant], hasHalo && HALO[variant], className)} />
}

// Teks status 13/20 medium berwarna; netral = teks utama 400; Terputus = teks sekunder.
const TEXT: Record<StatusDotVariant, string> = {
  success: 'font-emphasis text-status-ok',
  error: 'font-emphasis text-status-danger',
  warning: 'font-emphasis text-status-warn',
  neutral: 'font-body text-fg',
  info: 'font-emphasis text-interactive',
  disconnected: 'font-body text-fg-muted',
}
const PILL: Record<StatusDotVariant, string> = {
  success: 'bg-status-ok-surface',
  error: 'bg-status-danger-surface',
  warning: 'bg-status-warn-surface',
  neutral: 'bg-surface-subtle',
  info: 'bg-surface-selected',
  disconnected: 'bg-surface-subtle',
}

/**
 * Status bertitik (forms.html §status): titik 8 + label 13/20 medium berwarna status, jarak 8; `meta` 13/20 sekunder 400.
 * `isPill`: kapsul 24 bertint (padding 8 kiri, 12 kanan). Titik dekoratif: label sudah terbaca.
 */
export function StatusLabel({ variant, label, meta, isPill, hasHalo, className }: {
  variant: StatusDotVariant
  label: ReactNode
  meta?: ReactNode
  isPill?: boolean
  hasHalo?: boolean
  className?: string
}) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2 text-caption whitespace-nowrap', TEXT[variant], isPill && cn('h-6 rounded-pill ps-2 pe-3', PILL[variant]), className)}>
      <span aria-hidden="true" className={cn('inline-block size-2 shrink-0 rounded-full', TONE[variant], hasHalo && HALO[variant])} />
      <span className="min-w-0 truncate">{label}</span>
      {meta !== undefined && <span className="min-w-0 truncate font-body text-fg-muted tabular-nums slashed-zero">{meta}</span>}
    </span>
  )
}

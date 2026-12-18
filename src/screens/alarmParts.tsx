// Komponen kecil Alarm: cincin Terputus dan tag tingkat. Hanya dipakai src/screens/AlarmSplit.tsx.
import { cn } from '../ui/cn'
import { LEVEL_LABEL, type AlarmLevel } from './alarmFormat'

/** Status Terputus: cincin putus-putus abu, bukan titik merah (tidak dihitung mati). */
export function DisconnectedRing({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('inline-block size-2 shrink-0 rounded-full border border-dashed border-text-tertiary', className)} />
}

/** Tag tingkat di kepala detail: isian tint + titik + kata (warna tidak sendirian). */
export function LevelTag({ level }: { level: AlarmLevel }) {
  return (
    <span className={cn('inline-flex h-5 items-center gap-1 rounded-chip px-2 text-hint font-ctl', level === 'kritis' ? 'bg-surface-error text-error' : 'bg-surface-warning text-warning')}>
      <span aria-hidden="true" className={cn('inline-block size-1.5 rounded-full', level === 'kritis' ? 'bg-error-dot' : 'bg-warning-dot')} />
      {LEVEL_LABEL[level]}
    </span>
  )
}

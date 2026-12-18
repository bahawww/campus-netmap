// Komponen kecil Alarm: cincin Terputus, tag tingkat, dan chip filter tingkat. Dipakai src/screens/AlarmSplit.tsx dan Alarms.tsx.
import { Check } from '../icons'
import { cn } from '../ui/cn'
import { FOCUS } from '../ui/control'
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

/**
 * Chip filter tingkat (mockup Alarm): kapsul 32 bergaris tegas, titik tingkat, kata, jumlah abu.
 * Terpilih (spesifikasi chip filter token B) = isian aksen tipis + centang menggantikan titik. Sakelar: aria-pressed.
 */
export function LevelChip({ level, count, pressed, onPressedChange }: { level: AlarmLevel; count: number; pressed: boolean; onPressedChange: (pressed: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        'inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-pill border px-3 text-caption font-ctl whitespace-nowrap select-none coarse:h-11',
        'ctl-motion',
        pressed ? 'border-surface-accent bg-surface-accent text-accent' : 'border-border-emphasized bg-surface text-fg hover:bg-background-muted',
        FOCUS,
      )}
    >
      {pressed
        ? <Check aria-hidden="true" className="size-4 shrink-0" />
        : <span aria-hidden="true" className={cn('inline-block size-2 shrink-0 rounded-full', level === 'kritis' ? 'bg-error-dot' : 'bg-warning-dot')} />}
      <span>{LEVEL_LABEL[level]}</span>
      <span className={cn('tabular-nums slashed-zero', pressed ? 'text-accent' : 'text-muted')}>{count}</span>
    </button>
  )
}

// Komponen kecil Alarm: cincin Terputus, tag tingkat, dan chip filter tingkat. Dipakai src/screens/AlarmSplit.tsx dan Alarms.tsx.
import { cn } from '../ui/cn'
import { FilterChip } from '../ui'
import { LEVEL_LABEL, type AlarmLevel } from './alarmFormat'

/** Status Terputus: cincin putus-putus abu, bukan titik merah (tidak dihitung mati). */
export function DisconnectedRing({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('inline-block size-2 shrink-0 rounded-full border border-dashed border-fg-subtle', className)} />
}

/** Tag tingkat di kepala detail: isian tint + titik + kata (warna tidak sendirian). */
export function LevelTag({ level }: { level: AlarmLevel }) {
  return (
    <span className={cn('inline-flex h-5 items-center gap-1 rounded-badge px-2 text-caption font-emphasis', level === 'kritis' ? 'bg-status-danger-surface text-status-danger' : 'bg-status-warn-surface text-status-warn')}>
      <span aria-hidden="true" className={cn('inline-block size-1.5 rounded-full', level === 'kritis' ? 'bg-status-danger-dot' : 'bg-status-warn-dot')} />
      {LEVEL_LABEL[level]}
    </span>
  )
}

/**
 * Chip filter tingkat (mockup Alarm): FilterChip src/ui md (kapsul 32 bergaris tegas, padding 12 ke titik), titik tingkat,
 * kata, jumlah 400 tersier. Terpilih = tint aksen + centang menggantikan titik. Sakelar: aria-pressed.
 */
export function LevelChip({ level, count, pressed, onPressedChange }: { level: AlarmLevel; count: number; pressed: boolean; onPressedChange: (pressed: boolean) => void }) {
  return (
    <FilterChip
      size="md"
      label={LEVEL_LABEL[level]}
      count={count}
      isSelected={pressed}
      onChange={onPressedChange}
      icon={<span className={cn('inline-block size-2 shrink-0 rounded-full', level === 'kritis' ? 'bg-status-danger-dot' : 'bg-status-warn-dot')} />}
    />
  )
}

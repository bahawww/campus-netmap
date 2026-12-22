// Komponen kecil Alarm: cincin Terputus, tag tingkat, dan chip filter tingkat. Dipakai src/screens/AlarmSplit.tsx dan Alarms.tsx.
// useDetailFade juga dipakai Access.tsx.
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { durations, easings, prefersReducedMotion } from '../formwork/motionTokens'
import { isTransitioning } from '../router'
import { cn } from '../ui/cn'
import { FilterChip } from '../ui'
import { LEVEL_LABEL, type AlarmLevel } from './alarmFormat'

/**
 * Isi detail memudar masuk saat item terpilih berganti atau panelnya dipasang ulang (id null = belum ada isi). Mulai dari sebagian (bukan 0) supaya panel tidak pernah kosong.
 * Pergantian yang menyusul sebelum satu durasi lewat (J/K cepat atau ditahan) tidak memudar lagi: tanpa tumpukan, tanpa denyut.
 * ref = pembungkus yang tetap terpasang antar item, tanpa latar kartu. Transisi halaman/tab sudah memudarkan isinya sendiri.
 */
export function useDetailFade(ref: RefObject<HTMLElement | null>, id: string | number | null) {
  const prev = useRef<string | number | null | undefined>(undefined)
  const last = useRef(-Infinity)
  useLayoutEffect(() => {
    const from = prev.current
    prev.current = id
    if (id === null || from === null || from === id) return
    const ms = parseInt(durations.base)
    const now = performance.now()
    const rapid = now - last.current < ms
    last.current = now
    const el = ref.current
    if (rapid || !el || typeof el.animate !== 'function' || prefersReducedMotion() || isTransitioning()) return
    el.animate({ opacity: [0.5, 1] }, { duration: ms, easing: easings.out })
  }, [id, ref])
}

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

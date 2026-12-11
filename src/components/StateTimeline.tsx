// StateTimeline (redesign 2026-12, pola Grafana state timeline): pita status 24 jam, potongan selebar durasinya.
// Normal hijau lembut, Peringatan dan Mati warna isian grafik, Tidak ada data bergaris miring. role="img" dengan label teks.
import { statusLabel } from '../labels'
import { cx } from '../ui'

export type TimelineState = 'up' | 'warning' | 'down' | 'none'
export interface TimelineSpan { state: TimelineState; start: number; end: number }

const FILL: Record<TimelineState, string> = {
  up: 'bg-(--color-success)/70',
  warning: 'bg-(--color-chart-warning)',
  down: 'bg-(--color-chart-critical)',
  none: 'bg-(--color-surface-2) bg-[repeating-linear-gradient(135deg,transparent_0_3px,var(--color-border)_3px_5px)]',
}
const NAME: Record<TimelineState, string> = { up: statusLabel('up'), warning: statusLabel('warning'), down: statusLabel('down'), none: 'Tidak ada data' }

/**
 * Isi celah dan potong ke jendela [from, to]. Rentang tanpa span = state `gap` (bawaan 'none').
 * Span tumpang tindih: yang lebih parah menang (mati > peringatan > normal > tanpa data).
 */
export function normalizeSpans(spans: readonly TimelineSpan[], from: number, to: number, gap: TimelineState = 'none'): TimelineSpan[] {
  if (!(to > from)) return []
  const rank: Record<TimelineState, number> = { down: 3, warning: 2, up: 1, none: 0 }
  const cuts = new Set<number>([from, to])
  for (const s of spans) { if (s.end > from && s.start < to) { cuts.add(Math.max(from, s.start)); cuts.add(Math.min(to, s.end)) } }
  const pts = [...cuts].sort((a, b) => a - b)
  const out: TimelineSpan[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1]
    if (b <= a) continue
    let st: TimelineState | null = null
    for (const s of spans) if (s.start <= a && s.end >= b && (st === null || rank[s.state] > rank[st])) st = s.state
    const state = st ?? gap
    const prev = out[out.length - 1]
    if (prev && prev.state === state) prev.end = b
    else out.push({ state, start: a, end: b })
  }
  return out
}

export function StateTimeline({ spans, from, to, gap = 'none', mini = false, label, className }: {
  spans: readonly TimelineSpan[]; from: number; to: number; gap?: TimelineState; mini?: boolean; label?: string; className?: string
}) {
  const parts = normalizeSpans(spans, from, to, gap)
  const total = to - from
  const now = parts[parts.length - 1]?.state ?? gap
  const aria = label ?? `Status 24 jam, sekarang ${NAME[now].toLowerCase()}`
  return (
    <span
      role="img"
      aria-label={aria}
      title={aria}
      className={cx('flex overflow-hidden rounded-chip', mini ? 'h-3 w-30' : 'h-4.5 w-full', className)}
    >
      {parts.map((p, i) => (
        <span
          key={i}
          data-state={p.state}
          className={cx('h-full min-w-px', FILL[p.state], i > 0 && 'border-l border-(--color-card)')}
          style={{ flexGrow: (p.end - p.start) / total, flexBasis: 0 }}
        />
      ))}
    </span>
  )
}

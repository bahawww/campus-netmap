// Kartu "Kesehatan jaringan" di kaki sidebar (redesign 2026-12): bar bertumpuk normal, peringatan, tanpa data, mati + legenda angka.
// Angka dari useOverview, sumber yang sama dengan Ringkasan dan peta.
import type { StatusCount } from '../live'
import type { Attention } from '../overview'
import { useOverview } from '../overviewHooks'
import { cx } from '../ui'

export interface HealthSegment { id: 'up' | 'warning' | 'none' | 'down'; label: string; n: number }

const FILL: Record<HealthSegment['id'], string> = {
  up: 'bg-(--color-status-normal)',
  warning: 'bg-(--color-status-warning)',
  none: 'bg-(--color-status-unknown)',
  down: 'bg-(--color-status-down)',
}

/** Bagi perangkat ke empat kelompok. Peringatan = perangkat hidup yang masuk daftar perhatian (anomali, latensi tinggi). */
export function healthSegments(c: Pick<StatusCount, 'up' | 'down' | 'none'>, attention: readonly Pick<Attention, 'level'>[]): HealthSegment[] {
  const warning = Math.min(c.up, attention.filter((a) => a.level !== 'down').length)
  return [
    { id: 'up', label: 'Normal', n: c.up - warning },
    { id: 'warning', label: 'Peringatan', n: warning },
    { id: 'none', label: 'Tanpa data', n: c.none },
    { id: 'down', label: 'Mati', n: c.down },
  ]
}

export function HealthCard() {
  const ov = useOverview()
  if (!ov || !ov.counts.total) return null
  const segs = healthSegments(ov.counts, ov.attention)
  const total = ov.counts.total
  const summary = segs.map((s) => `${s.n} ${s.label.toLowerCase()}`).join(', ')
  return (
    <section aria-label="Kesehatan jaringan" className="rounded-card border border-(--color-border) bg-(--color-card) p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-caption font-title text-(--color-fg)">Kesehatan jaringan</p>
        <span className="text-micro text-(--color-muted) tabular-nums">{total} perangkat</span>
      </div>
      <div role="img" aria-label={summary} className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-(--color-surface)">
        {segs.map((s) => s.n > 0 && (
          <span key={s.id} data-seg={s.id} className={cx('h-full', FILL[s.id])} style={{ flexGrow: s.n, flexBasis: 0 }} />
        ))}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-micro">
        {segs.map((s) => (
          <div key={s.id} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cx('size-1.5 shrink-0 rounded-full', FILL[s.id])} />
            <dt className="text-(--color-muted)">{s.label}</dt>
            <dd className="ml-auto font-figure text-(--color-fg) tabular-nums">{s.n}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

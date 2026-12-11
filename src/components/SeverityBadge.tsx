// SeverityBadge (redesign 2026-12): tinggi 22, radius 6, ikon 12 + teks 11/700. Ikon berbeda per tingkat supaya tidak bergantung warna.
import { AlertOctagon, CircleAlert, Info, TriangleAlert, type Icon } from '../icons'
import { SEVERITY_HINT, SEVERITY_LABEL, type Severity } from '../severity'
import { cx } from '../ui'

const STYLE: Record<Severity, { icon: Icon; cls: string }> = {
  krit: { icon: AlertOctagon, cls: 'bg-(--color-surface-error) text-(--color-sev-critical)' },
  tinggi: { icon: TriangleAlert, cls: 'bg-(--color-sev-high-surface) text-(--color-sev-high)' },
  sedang: { icon: CircleAlert, cls: 'bg-(--color-surface-warning) text-(--color-sev-medium)' },
  rendah: { icon: Info, cls: 'bg-(--color-sev-low-surface) text-(--color-sev-low)' },
}

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  const { icon: Ic, cls } = STYLE[severity]
  const label = SEVERITY_LABEL[severity]
  return (
    <span
      data-severity={severity}
      title={`${label}: ${SEVERITY_HINT[severity]}`}
      className={cx('inline-flex h-5.5 shrink-0 items-center gap-1.25 rounded-chip px-2 text-micro font-figure whitespace-nowrap', cls, className)}
    >
      <Ic aria-hidden="true" className="size-3 shrink-0" strokeWidth={2} />
      {label}
    </span>
  )
}

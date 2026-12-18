import { cn } from '../../../ui/cn'

export interface StatusToggleProps {
  label: string
  on: boolean
  onChange: (on: boolean) => void
  /** nilai di samping label, mis. "0,5 m" */
  detail?: string
  title?: string
}

// Sakelar teks bilah status: aktif = kapsul isi nav-ind teks utama + titik aksen, mati = teks abu + cincin
export function StatusToggle({ label, on, onChange, detail, title }: StatusToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={() => onChange(!on)}
      className={cn('flex h-8 cursor-pointer items-center gap-2 rounded-pill px-3 whitespace-nowrap coarse:h-11 text-caption font-title transition-colors duration-fast ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent', on ? 'bg-nav-ind text-fg' : 'text-muted hover:bg-surface-2')}
    >
      <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-pill', on ? 'bg-accent' : 'border border-field-border')} />
      {label}{detail && <span className="font-body tabular-nums slashed-zero">{detail}</span>}
    </button>
  )
}

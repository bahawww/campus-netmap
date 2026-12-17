import { cn } from '../../../ui/cn'

export interface StatusToggleProps {
  label: string
  on: boolean
  onChange: (on: boolean) => void
  /** nilai di samping label, mis. "0,5 m" */
  detail?: string
  title?: string
}

// Sakelar teks bilah status: titik 6 px terisi aksen bila aktif, cincin bila mati
export function StatusToggle({ label, on, onChange, detail, title }: StatusToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={() => onChange(!on)}
      className={cn('flex h-7 cursor-pointer items-center gap-2 rounded-pill px-2 whitespace-nowrap coarse:h-11 hover:bg-surface text-caption font-title transition-colors duration-fast ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent', on ? 'text-fg' : 'text-muted')}
    >
      <span aria-hidden className={cn('h-1.5 w-1.5 shrink-0 rounded-pill', on ? 'bg-accent' : 'border border-muted')} />
      {label}{detail && <span className="font-body tabular-nums">{detail}</span>}
    </button>
  )
}

import { cx } from '../../../ui'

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
      className={cx(
        'flex h-7 cursor-pointer items-center gap-1.5 rounded-ctl px-2 text-caption font-title whitespace-nowrap transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) pointer-coarse:h-11',
        on ? 'text-(--color-fg)' : 'text-(--color-muted)',
      )}
    >
      <span aria-hidden className={cx('size-1.5 shrink-0 rounded-full', on ? 'bg-(--color-accent)' : 'border border-(--color-muted)')} />
      {label}{detail && <span className="font-normal tabular-nums">{detail}</span>}
    </button>
  )
}

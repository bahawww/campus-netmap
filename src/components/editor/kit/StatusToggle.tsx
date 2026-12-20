import type { ReactNode } from 'react'
import { cn } from '../../../ui/cn'

export interface StatusToggleProps {
  label: string
  on: boolean
  onChange: (on: boolean) => void
  /** nilai di samping label, mis. "0,5 m" */
  detail?: string
  /** nilai terlebar untuk menahan lebar tombol agar bilah tidak bergeser saat nilai berubah */
  reserveDetail?: string
  title?: string
  /** ikon 16 pengganti titik status (bilah bantu gambar, mockup edit-light-1440) */
  icon?: ReactNode
  /** hanya ikon, bulat 32/44 (baris chip editor ponsel, mockup edit-light-390); label tetap terbaca pembaca layar */
  iconOnly?: boolean
}

// Sakelar teks bilah status: aktif = kapsul isi nav-ind teks utama + titik aksen (atau ikon), mati = teks abu + cincin
export function StatusToggle({ label, on, onChange, detail, reserveDetail, title, icon, iconOnly }: StatusToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={() => onChange(!on)}
      className={cn('flex h-8 cursor-pointer items-center gap-2 rounded-pill whitespace-nowrap coarse:h-11', iconOnly && icon ? 'w-8 justify-center coarse:w-11' : 'px-3', 'text-caption font-emphasis transition-colors duration-fast ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive', on ? 'bg-surface-active text-fg' : 'text-fg-muted hover:bg-surface-subtle')}
    >
      {icon ?? <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-pill', on ? 'bg-interactive' : 'border border-line-input')} />}
      {iconOnly && icon ? (
        <span className="sr-only">{label}{detail && ` ${detail}`}</span>
      ) : reserveDetail ? (
        <span className="inline-grid items-center justify-items-center">
          <span className="col-start-1 row-start-1 inline-flex items-center gap-1">
            <span>{label}</span>
            {detail && <span className={cn('font-body tabular-nums slashed-zero', !on && 'text-fg-subtle')}>{detail}</span>}
          </span>
          <span aria-hidden="true" className="invisible col-start-1 row-start-1 inline-flex items-center gap-1">
            <span>{label}</span>
            <span className="font-body tabular-nums slashed-zero">{reserveDetail}</span>
          </span>
        </span>
      ) : (
        <span className="contents">{label}{detail && <span className="font-body tabular-nums slashed-zero">{detail}</span>}</span>
      )}
    </button>
  )
}

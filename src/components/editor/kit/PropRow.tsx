import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from '../../../icons'
import { cx } from '../../../ui'

export interface PropRowProps {
  label: string
  children: ReactNode
  /** id kontrol yang diberi label; tanpa ini label hanya teks */
  htmlFor?: string
  className?: string
}

export const PropRow = ({ label, children, htmlFor, className }: PropRowProps) => (
  <div className={cx('flex min-h-[30px] items-center gap-2 pointer-coarse:min-h-11', className)}>
    <label htmlFor={htmlFor} className="w-[84px] shrink-0 text-caption text-(--color-muted)">{label}</label>
    <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">{children}</div>
  </div>
)

export interface PropSectionProps {
  title: string
  children: ReactNode
  /** aksi kecil di kanan judul */
  action?: ReactNode
  /** true = bisa dilipat; `open` = keadaan awal */
  collapsible?: boolean
  open?: boolean
}

const wrap = 'border-b border-(--color-border) px-3.5 pt-2.5 pb-3'
const titleCls = 'text-caption font-title text-(--color-fg)'

export function PropSection({ title, children, action, collapsible, open = true }: PropSectionProps) {
  const id = useId()
  const [isOpen, setOpen] = useState(open)
  if (collapsible) {
    // chevron kanan sama dengan ActionRow `expanded` (Fold), supaya semua lipatan terlihat satu jenis
    return (
      <section aria-labelledby={id} className={wrap}>
        <h3>
          <button type="button" id={id} aria-expanded={isOpen} onClick={() => setOpen(!isOpen)} className={cx(titleCls, 'flex h-6 w-full cursor-pointer items-center justify-between gap-2 rounded-ctl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) pointer-coarse:h-11')}>
            {title}
            <ChevronDown aria-hidden className={cx('size-4 shrink-0 text-(--color-muted) transition-transform motion-reduce:transition-none', isOpen && 'rotate-180')} />
          </button>
        </h3>
        {isOpen && <div className="flex flex-col gap-1.5 pt-2">{children}</div>}
      </section>
    )
  }
  return (
    <section aria-labelledby={id} className={wrap}>
      <h3 className="mb-2 flex items-center justify-between gap-2">
        <span id={id} className={titleCls}>{title}</span>
        {action && <span className="flex items-center gap-1 text-micro font-normal text-(--color-muted)">{action}</span>}
      </h3>
      <div className="flex flex-col gap-1.5">{children}</div>
    </section>
  )
}

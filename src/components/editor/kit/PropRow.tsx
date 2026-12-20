import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from '../../../icons'
import { cn } from '../../../ui/cn'

export interface PropRowProps {
  label: string
  children: ReactNode
  /** id kontrol yang diberi label; tanpa ini label hanya teks */
  htmlFor?: string
  className?: string
}

export const PropRow = ({ label, children, htmlFor, className }: PropRowProps) => (
  <div className={cn('flex min-h-8 coarse:min-h-11 items-center gap-2', className)}>
    <label htmlFor={htmlFor} className="w-19 shrink-0 text-fg-muted text-caption">{label}</label>
    <div className="flex min-w-0 flex-1 items-center justify-end gap-2">{children}</div>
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

export function PropSection({ title, children, action, collapsible, open = true }: PropSectionProps) {
  const id = useId()
  const [isOpen, setOpen] = useState(open)
  if (collapsible) {
    // chevron kanan sama dengan ActionRow `expanded` (Fold), supaya semua lipatan terlihat satu jenis
    return (
      <section aria-labelledby={id} className="border-b border-line px-4 py-3">
        <h3>
          <button type="button" id={id} aria-expanded={isOpen} onClick={() => setOpen(!isOpen)} className="text-caption font-emphasis text-fg-subtle flex h-6 w-full cursor-pointer items-center justify-between gap-2 rounded-control text-left coarse:h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive">
            {title}
            <ChevronDown aria-hidden className={cn('w-4 h-4 shrink-0 text-fg-muted transition-transform duration-150 motion-reduce:transition-none', isOpen && 'rotate-180')} />
          </button>
        </h3>
        {isOpen && <div className="flex flex-col gap-2 pt-2">{children}</div>}
      </section>
    )
  }
  return (
    <section aria-labelledby={id} className="border-b border-line px-4 py-3">
      <h3 className="mb-2 flex items-center justify-between gap-2">
        <span id={id} className="text-caption font-emphasis text-fg-subtle">{title}</span>
        {action && <span className="flex items-center gap-1 font-body text-fg-muted text-caption">{action}</span>}
      </h3>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  )
}

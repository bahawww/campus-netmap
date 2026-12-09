import { useId, type ReactNode } from 'react'
import { Collapsible } from '@astryxdesign/core/Collapsible'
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
  if (collapsible) {
    return (
      <section aria-labelledby={id} className={wrap}>
        <Collapsible defaultIsOpen={open} trigger={<span id={id} className={titleCls}>{title}</span>}>
          <div className="flex flex-col gap-1.5 pt-2">{children}</div>
        </Collapsible>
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

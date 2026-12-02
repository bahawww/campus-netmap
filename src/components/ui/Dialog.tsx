import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from '../../icons'
import { cx } from './cx'
import { IconButton } from './Button'

export type DialogSize = 'sm' | 'md' | 'lg'

const SIZE_CLS: Record<DialogSize, string> = {
  sm: 'w-[min(26rem,calc(100%-2rem))]',
  md: 'w-[min(36rem,calc(100%-2rem))]',
  lg: 'w-[min(44rem,calc(100%-2rem))]',
}

// Dialog modal kanonis berbasis <dialog>.showModal(): Esc + klik backdrop menutup, fokus kembali ke pemicu (PLAN.md §4).
export function Dialog({
  open,
  onClose,
  title,
  description,
  size = 'md',
  footer,
  showClose = true,
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  size?: DialogSize
  footer?: ReactNode
  showClose?: boolean
  className?: string
  children?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descId = useId()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])

  useEffect(() => () => {
    const d = ref.current
    if (d?.open) d.close()
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}
      className={cx(
        'm-auto max-h-[85vh] overflow-auto rounded-frame border border-(--color-border) bg-(--color-bg) p-0 text-(--color-fg) shadow-modal backdrop:bg-(--color-ink)/40',
        SIZE_CLS[size],
        className,
      )}
    >
      {open && (
        <div className="enter p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="text-title font-title text-(--color-fg)">{title}</h2>
              {description && <p id={descId} className="mt-2 text-body whitespace-pre-line text-(--color-muted)">{description}</p>}
            </div>
            {showClose && (
              <IconButton
                label="Tutup dialog"
                variant="ghost"
                size="sm"
                icon={<X aria-hidden="true" className="size-4 shrink-0" />}
                onClick={onClose}
              />
            )}
          </div>
          {children && <div className="mt-4">{children}</div>}
          {footer && <div className="mt-6 flex justify-end gap-2">{footer}</div>}
        </div>
      )}
    </dialog>
  )
}

// Drawer tepi berbasis <dialog>.showModal() (navigasi mobile, detail samping).
export function Drawer({
  open,
  onClose,
  side = 'left',
  label,
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  side?: 'left' | 'right'
  label: string
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])

  useEffect(() => () => {
    const d = ref.current
    if (d?.open) d.close()
  }, [])

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}
      className={cx(
        'm-0 h-dvh max-h-none w-[min(17.5rem,85vw)] overflow-y-auto border-(--color-border) bg-(--color-surface) p-0 text-(--color-fg) shadow-modal backdrop:bg-(--color-ink)/40',
        side === 'left' ? 'mr-auto border-r' : 'ml-auto border-l',
        className,
      )}
    >
      {open && <div className="enter min-h-full">{children}</div>}
    </dialog>
  )
}

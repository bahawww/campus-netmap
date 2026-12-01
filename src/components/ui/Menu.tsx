import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { cx } from './cx'

export interface MenuProps {
  /** Label untuk role="menu" (sekaligus bawaan aria-label dan title pemicu). */
  label: string
  /** aria-label khusus untuk tombol pemicu (mis. menandai status aktif). */
  triggerLabel?: string
  /** Tooltip tombol pemicu; bawaan mengikuti label. */
  triggerTitle?: string
  /** Isi tombol pemicu. */
  trigger: ReactNode
  /** Kelas Tailwind untuk tombol pemicu. */
  triggerClassName?: string
  /** Ref opsional ke tombol pemicu untuk mengembalikan fokus dari luar menu. */
  triggerRef?: RefObject<HTMLButtonElement | null>
  /** Kelas Tailwind untuk panel popover menu. */
  menuClassName?: string
  /** Kelas Tailwind untuk pembungkus luar. */
  className?: string
  /** Mode terkontrol opsional. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Isi menu: node biasa atau render-prop `(close) => ReactNode`. */
  children: ReactNode | ((close: (restoreFocus?: boolean) => void) => ReactNode)
}

// Menu popover kanonis: trigger + role=menu, tutup pada klik luar & Esc (kembali fokus ke pemicu), roving panah/Home/End.
export function Menu({
  label,
  triggerLabel,
  triggerTitle,
  trigger,
  triggerClassName,
  triggerRef,
  menuClassName,
  className,
  open,
  onOpenChange,
  children,
}: MenuProps) {
  const controlled = open !== undefined
  const [internalOpen, setInternalOpen] = useState(false)
  const [focusSeq, setFocusSeq] = useState(0)
  const isOpen = controlled ? open : internalOpen
  const wrapRef = useRef<HTMLDivElement>(null)
  const internalTriggerRef = useRef<HTMLButtonElement>(null)
  const btnRef = triggerRef ?? internalTriggerRef
  const menuRef = useRef<HTMLDivElement>(null)

  const setOpen = (next: boolean) => {
    if (controlled) onOpenChange?.(next)
    else setInternalOpen(next)
  }

  const close = (restoreFocus = true) => {
    setOpen(false)
    if (restoreFocus) setFocusSeq((n) => n + 1)
  }

  useEffect(() => {
    if (focusSeq > 0) btnRef.current?.focus()
  }, [focusSeq, btnRef])

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        if (controlled) onOpenChange?.(false)
        else setInternalOpen(false)
      }
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (controlled) onOpenChange?.(false)
        else setInternalOpen(false)
        btnRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [isOpen, controlled, onOpenChange, btnRef])

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? [])]
      .filter((el) => !el.disabled && el.getAttribute?.('aria-disabled') !== 'true' && el.offsetParent !== null)
    if (!items.length) return
    e.preventDefault()
    const active = typeof document !== 'undefined' ? (document.activeElement as HTMLButtonElement | null) : null
    const cur = active ? items.indexOf(active) : -1
    const next = e.key === 'Home' ? 0
      : e.key === 'End' ? items.length - 1
        : e.key === 'ArrowDown' ? (cur + 1 + items.length) % items.length
          : (cur <= 0 ? items.length - 1 : cur - 1)
    items[next]?.focus()
  }

  return (
    <div ref={wrapRef} className={cx('relative', className)}>
      <button
        ref={btnRef}
        type="button"
        aria-label={triggerLabel ?? label}
        title={triggerTitle ?? label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {isOpen && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className={menuClassName}
        >
          {typeof children === 'function' ? children(close) : children}
        </div>
      )}
    </div>
  )
}

export interface MenuItemProps {
  role?: 'menuitem' | 'menuitemcheckbox' | 'menuitemradio'
  checked?: boolean
  disabled?: boolean
  onClick?: () => void
  className?: string
  children?: ReactNode
}

export function MenuItem({
  role = 'menuitem',
  checked,
  disabled,
  onClick,
  className,
  children,
}: MenuItemProps) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role === 'menuitem' ? undefined : checked}
      disabled={disabled}
      onClick={onClick}
      className={className}
    >
      {children}
    </button>
  )
}

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { Button, IconButton } from './Button'
import type { ButtonSize, ButtonVariant, IconButtonVariant } from './buttonStyles'
import { cx } from '../../cx'

export interface InlineConfirmProps {
  /** Teks tombol pemicu (juga aria-label bila iconOnly). Opsional bila mode terkontrol (`open`). */
  label?: string
  /** Teks pertanyaan konfirmasi yang tampil di tempat. */
  question: string
  /** Keterangan singkat opsional di bawah pertanyaan. */
  body?: string
  /** Label tombol aksi konfirmasi. */
  confirmText: string
  /** Label tombol batal (bawaan: 'Batal'). */
  cancelText?: string
  /** Aksi destruktif: tombol konfirmasi memakai danger-solid dan kontainer diberi tint error. */
  danger?: boolean
  /** Dipanggil sekali saat tombol konfirmasi diklik. */
  onConfirm: () => void | Promise<void>
  /** Dipanggil saat konfirmasi dibatalkan (klik Batal / Esc). */
  onCancel?: () => void
  /** Ukuran tombol pemicu; bawaan 'md'. */
  size?: ButtonSize
  /** Varian tombol pemicu; bawaan danger ? 'danger' : 'secondary'. */
  variant?: ButtonVariant
  /** Ikon untuk tombol pemicu. */
  icon?: ReactNode
  /** Pemicu berupa IconButton (tanpa teks); label dipakai sebagai aria-label. */
  iconOnly?: boolean
  /** Varian IconButton bila iconOnly=true; bawaan 'ghost'. */
  iconVariant?: IconButtonVariant
  /** Tooltip tombol pemicu. */
  title?: string
  /** Nonaktifkan pemicu dan konfirmasi. */
  disabled?: boolean
  /** Status memuat pada tombol pemicu. */
  loading?: boolean
  /** Mode terkontrol (mis. konfirmasi dipicu setelah pilih file atau dari menu). */
  open?: boolean
  /** Callback perubahan status terbuka pada mode terkontrol. */
  onOpenChange?: (open: boolean) => void
  /** Hentikan propagasi klik ke elemen induk (mis. baris daftar yang dapat diklik). */
  stopPropagation?: boolean
  /** Kelas tambahan untuk wrapper konfirmasi (dan pemicu bila tidak terkontrol). */
  className?: string
  /** Kelas tambahan khusus untuk tombol pemicu. */
  triggerClassName?: string
}

// Konfirmasi inline di tempat (tanpa modal/popover): klik pertama membuka pertanyaan + [Aksi] [Batal], fokus ke Batal, Esc = batal.
export function InlineConfirm({
  label,
  question,
  body,
  confirmText,
  cancelText = 'Batal',
  danger = false,
  onConfirm,
  onCancel,
  size = 'md',
  variant,
  icon,
  iconOnly = false,
  iconVariant = 'ghost',
  title,
  disabled = false,
  loading = false,
  open,
  onOpenChange,
  stopPropagation = false,
  className,
  triggerClassName,
}: InlineConfirmProps) {
  const controlled = open !== undefined
  const [internalOpen, setInternalOpen] = useState(false)
  const isOpen = !disabled && (controlled ? open : internalOpen)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const returnFocusRef = useRef(false)

  const close = (restoreFocus: boolean) => {
    returnFocusRef.current = restoreFocus && !controlled
    if (controlled) onOpenChange?.(false)
    else setInternalOpen(false)
  }

  const cancel = () => {
    close(true)
    onCancel?.()
  }

  const arm = (e: MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) e.stopPropagation()
    if (disabled || loading) return
    if (controlled) onOpenChange?.(true)
    else setInternalOpen(true)
  }

  const confirm = () => {
    if (disabled || loading) return
    close(true)
    void onConfirm()
  }

  useEffect(() => {
    if (isOpen) {
      cancelRef.current?.focus()
    } else if (returnFocusRef.current) {
      returnFocusRef.current = false
      triggerRef.current?.focus()
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return
    const onWinKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (typeof document !== 'undefined' && document.querySelector('dialog[open]')) return
      e.preventDefault()
      e.stopPropagation()
      returnFocusRef.current = !controlled
      if (controlled) onOpenChange?.(false)
      else setInternalOpen(false)
      onCancel?.()
    }
    window.addEventListener('keydown', onWinKey, true)
    return () => window.removeEventListener('keydown', onWinKey, true)
  }, [isOpen, controlled, onCancel, onOpenChange])

  const onBoxKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      e.nativeEvent?.stopPropagation?.()
      cancel()
    }
  }

  if (!isOpen) {
    if (controlled) return null
    if (iconOnly && icon) {
      return (
        <IconButton
          ref={triggerRef}
          label={label ?? confirmText}
          icon={icon}
          variant={iconVariant}
          size={size}
          title={title}
          disabled={disabled || loading}
          className={cx(className, triggerClassName)}
          onClick={arm}
        />
      )
    }
    return (
      <Button
        ref={triggerRef}
        variant={variant ?? (danger ? 'danger' : 'secondary')}
        size={size}
        icon={icon}
        title={title}
        disabled={disabled}
        loading={loading}
        className={cx(className, triggerClassName)}
        onClick={arm}
      >
        {label}
      </Button>
    )
  }

  const actionSize: ButtonSize = size === 'lg' ? 'md' : 'sm'

  return (
    <div
      role="group"
      aria-label={question}
      onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
      onKeyDown={onBoxKeyDown}
      className={cx(
        'enter flex w-full flex-col gap-2 rounded-card border p-3 text-left',
        danger
          ? 'border-(--color-error)/30 bg-(--color-surface-error)'
          : 'border-(--color-border) bg-(--color-surface)',
        className,
      )}
    >
      <div aria-live="polite" className="min-w-0">
        <p className="text-caption font-title text-(--color-fg)">{question}</p>
        {body && <p className="mt-1 text-caption whitespace-pre-line text-(--color-muted)">{body}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={danger ? 'danger-solid' : 'primary'}
          size={actionSize}
          disabled={disabled || loading}
          onClick={confirm}
        >
          {confirmText}
        </Button>
        <Button
          ref={cancelRef}
          variant="secondary"
          size={actionSize}
          onClick={cancel}
        >
          {cancelText}
        </Button>
      </div>
    </div>
  )
}

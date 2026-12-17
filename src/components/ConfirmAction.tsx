import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import * as stylex from '@stylexjs/stylex'
import { c, r } from '../styles/app.stylex'
import { t, fw, u, withClass } from '../styles/ui'
import { cx } from '../cx'

export interface ConfirmActionProps {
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
  /** Aksi destruktif: tombol konfirmasi memakai gaya destructive dan kontainer diberi tint error. */
  danger?: boolean
  /** Dipanggil sekali saat tombol konfirmasi diklik. */
  onConfirm: () => void | Promise<void>
  /** Dipanggil saat konfirmasi dibatalkan (klik Batal / Esc). */
  onCancel?: () => void
  size?: 'sm' | 'md' | 'lg'
  variant?: 'primary' | 'cta' | 'secondary' | 'ghost' | 'danger' | 'danger-solid'
  icon?: ReactNode
  /** Pemicu berupa IconButton (tanpa teks); label dipakai sebagai aria-label. */
  iconOnly?: boolean
  iconVariant?: 'secondary' | 'ghost' | 'map'
  title?: string
  disabled?: boolean
  loading?: boolean
  /** Mode terkontrol (mis. konfirmasi dipicu setelah pilih file atau dari menu). */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  stopPropagation?: boolean
  className?: string
  xstyle?: stylex.StyleXStyles
  triggerClassName?: string
  triggerXstyle?: stylex.StyleXStyles
}

const VARIANT = { primary: 'primary', cta: 'primary', secondary: 'secondary', ghost: 'ghost', danger: 'destructive', 'danger-solid': 'destructive' } as const

// Konfirmasi inline di tempat (tanpa modal/popover): klik pertama membuka pertanyaan + [Aksi] [Batal], fokus ke Batal, Esc = batal.
// Astryx belum punya konfirmasi inline; Popover mengubahnya jadi melayang, jadi strukturnya tetap di sini.
export function ConfirmAction({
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
  xstyle,
  triggerClassName,
  triggerXstyle,
}: ConfirmActionProps) {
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

  const arm = (e: MouseEvent) => {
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

  // lg tidak dipakai; konfirmasi satu tingkat dengan pemicunya
  const tier = size === 'lg' ? 'md' : size

  if (!isOpen) {
    if (controlled) return null
    const trigger = iconOnly && icon
      ? (
        <IconButton
          ref={triggerRef}
          label={label ?? confirmText}
          icon={icon}
          variant={iconVariant === 'map' ? 'secondary' : iconVariant}
          size={tier}
          tooltip={title}
          isDisabled={disabled || loading}
          onClick={arm}
        />
      )
      : (
        <Button
          ref={triggerRef}
          label={label ?? ''}
          variant={variant ? VARIANT[variant] : danger ? 'destructive' : 'secondary'}
          size={tier}
          icon={icon}
          tooltip={title}
          isDisabled={disabled}
          isLoading={loading}
          onClick={arm}
        />
      )
    return <span {...withClass(cx(className, triggerClassName), stylex.props(s.trigger, xstyle, triggerXstyle))}>{trigger}</span>
  }

  const actionSize = tier

  return (
    <div
      role="group"
      aria-label={question}
      onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
      onKeyDown={onBoxKeyDown}
      {...withClass(className, stylex.props(u.enter, s.box, danger ? s.boxDanger : s.boxPlain, xstyle))}
    >
      <div aria-live="polite" {...stylex.props(s.text)}>
        <p {...stylex.props(t.caption, fw.title, s.fg)}>{question}</p>
        {body && <p {...stylex.props(s.body, t.caption)}>{body}</p>}
      </div>
      <div {...stylex.props(s.actions)}>
        <Button label={confirmText} variant={danger ? 'destructive' : 'primary'} size={actionSize} isDisabled={disabled || loading} onClick={confirm} />
        <Button ref={cancelRef} label={cancelText} variant="secondary" size={actionSize} onClick={cancel} />
      </div>
    </div>
  )
}

const s = stylex.create({
  trigger: { display: 'inline-flex' },
  box: {
    display: 'flex',
    width: '100%',
    flexDirection: 'column',
    gap: '0.5rem',
    borderRadius: r.card,
    borderWidth: 1,
    borderStyle: 'solid',
    padding: '0.75rem',
    textAlign: 'left',
  },
  boxDanger: {
    borderColor: { default: c.error, '@supports (color: color-mix(in lab, red, red))': `color-mix(in oklab, ${c.error} 30%, transparent)` },
    backgroundColor: c.surfaceError,
  },
  boxPlain: { borderColor: c.border, backgroundColor: c.surface },
  text: { minWidth: 0 },
  fg: { color: c.fg },
  body: { marginTop: '0.25rem', whiteSpace: 'pre-line', color: c.muted },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' },
})

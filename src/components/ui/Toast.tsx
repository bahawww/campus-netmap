import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { cx } from './cx'
import { Button, IconButton } from './Button'

export type ToastTone = 'success' | 'error' | 'warning' | 'info'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastOptions {
  durationMs?: number
  action?: ToastAction
}

export interface ToastItem {
  id: number
  tone: ToastTone
  message: string
  durationMs: number
  action?: ToastAction
}

interface ToastState {
  items: ToastItem[]
  push: (tone: ToastTone, message: string, opts?: number | ToastOptions) => void
  dismiss: (id: number) => void
}

let nextId = 1

export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (tone, message, opts) => {
    const o: ToastOptions = typeof opts === 'number' ? { durationMs: opts } : (opts ?? {})
    const durationMs = o.durationMs ?? (tone === 'error' ? 4800 : 3200)
    const id = nextId++
    set((s) => ({ items: [...s.items.slice(-3), { id, tone, message, durationMs, action: o.action }] }))
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}))

export const toast = {
  success: (message: string, opts?: ToastOptions) => useToastStore.getState().push('success', message, opts),
  error: (message: string, opts?: ToastOptions) => useToastStore.getState().push('error', message, { durationMs: 4800, ...opts }),
  warning: (message: string, opts?: ToastOptions) => useToastStore.getState().push('warning', message, { durationMs: 4200, ...opts }),
  info: (message: string, opts?: ToastOptions) => useToastStore.getState().push('info', message, opts),
}

const RULE: Record<ToastTone, string> = {
  success: 'border-l-(--color-success)',
  error: 'border-l-(--color-error)',
  warning: 'border-l-(--color-warning)',
  info: 'border-l-(--color-accent)',
}

const ICON_CLS: Record<ToastTone, string> = {
  success: 'text-(--color-success)',
  error: 'text-(--color-error)',
  warning: 'text-(--color-warning)',
  info: 'text-(--color-accent)',
}

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
} as const

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (item.durationMs <= 0 || paused) return
    const timer = setTimeout(() => onDismiss(item.id), item.durationMs)
    return () => clearTimeout(timer)
  }, [item.id, item.durationMs, paused, onDismiss])

  const Icon = ICONS[item.tone]
  return (
    <div
      role={item.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cx(
        'pointer-events-auto flex items-center gap-2.5 rounded-card border border-(--color-border) border-l-3 bg-(--color-bg) px-3 py-2.5 text-caption font-title text-(--color-fg) shadow-float',
        RULE[item.tone],
      )}
    >
      <Icon className={cx('size-4 shrink-0', ICON_CLS[item.tone])} aria-hidden="true" />
      <span className="min-w-0 flex-1">{item.message}</span>
      {item.action && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => { item.action?.onClick(); onDismiss(item.id) }}
        >
          {item.action.label}
        </Button>
      )}
      <IconButton
        label="Tutup notifikasi"
        variant="ghost"
        size="sm"
        icon={<X className="size-3.5" aria-hidden="true" />}
        onClick={() => onDismiss(item.id)}
      />
    </div>
  )
}

export function Toaster() {
  const items = useToastStore((s) => s.items)
  const dismiss = useToastStore((s) => s.dismiss)
  if (!items.length) return null
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2 max-[700px]:right-3 max-[700px]:left-3 max-[700px]:bottom-14"
    >
      {items.map((t) => <ToastCard key={t.id} item={t} onDismiss={dismiss} />)}
    </div>
  )
}

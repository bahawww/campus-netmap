import { create } from 'zustand'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { cx } from '../../ui'

export type ToastTone = 'success' | 'error' | 'info'

export interface ToastItem {
  id: number
  tone: ToastTone
  message: string
}

interface ToastState {
  items: ToastItem[]
  push: (tone: ToastTone, message: string, durationMs?: number) => void
  dismiss: (id: number) => void
}

let nextId = 1

export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (tone, message, durationMs = 3200) => {
    const id = nextId++
    set((s) => ({ items: [...s.items.slice(-3), { id, tone, message }] }))
    if (durationMs > 0) {
      setTimeout(() => set((s) => ({ items: s.items.filter((t) => t.id !== id) })), durationMs)
    }
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}))

export const toast = {
  success: (message: string) => useToastStore.getState().push('success', message),
  error: (message: string) => useToastStore.getState().push('error', message, 4800),
  info: (message: string) => useToastStore.getState().push('info', message),
}

export function Toaster() {
  const items = useToastStore((s) => s.items)
  const dismiss = useToastStore((s) => s.dismiss)
  if (!items.length) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2 max-[700px]:right-3 max-[700px]:left-3 max-[700px]:bottom-14"
    >
      {items.map((t) => {
        const Icon = t.tone === 'error' ? AlertCircle : t.tone === 'success' ? CheckCircle2 : Info
        return (
          <div
            key={t.id}
            style={
              t.tone === 'error'
                ? { backgroundColor: 'var(--status-down-bg)', color: 'var(--status-down-fg)', borderColor: 'var(--status-down-border)' }
                : t.tone === 'success'
                  ? { backgroundColor: 'var(--status-up-bg)', color: 'var(--status-up-fg)', borderColor: 'var(--status-up-border)' }
                  : undefined
            }
            className={cx(
              'pointer-events-auto flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-medium shadow-float',
              t.tone === 'info' && 'border-(--color-border) bg-(--color-bg) text-(--color-fg)',
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Tutup notifikasi"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-md opacity-70 hover:opacity-100"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )
      })}
    </div>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { create } from 'zustand'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from '../../icons'
import { cx } from './cx'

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
  push: (tone: ToastTone, message: string, opts?: number | ToastOptions) => number
  dismiss: (id: number) => void
}

let nextId = 1
export const MAX_VISIBLE = 3
// Sama dengan --motion-dur-base (200ms); dipakai timer agar tetap selesai saat reduced-motion meniadakan transisi
const EXIT_MS = 200

export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (tone, message, opts) => {
    const o: ToastOptions = typeof opts === 'number' ? { durationMs: opts } : (opts ?? {})
    const durationMs = o.durationMs ?? (tone === 'error' ? 4800 : 3200)
    const id = nextId++
    // Maks 3 terlihat: yang paling lama dibuang (langsung, tanpa animasi keluar)
    set((s) => ({ items: [...s.items.slice(-(MAX_VISIBLE - 1)), { id, tone, message, durationMs, action: o.action }] }))
    return id
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}))

export const toast = {
  success: (message: string, opts?: ToastOptions) => useToastStore.getState().push('success', message, opts),
  error: (message: string, opts?: ToastOptions) => useToastStore.getState().push('error', message, { durationMs: 4800, ...opts }),
  warning: (message: string, opts?: ToastOptions) => useToastStore.getState().push('warning', message, { durationMs: 4200, ...opts }),
  info: (message: string, opts?: ToastOptions) => useToastStore.getState().push('info', message, opts),
}

// Tombol di atas pil tinta: tombol ghost biasa memakai teks muted dan hover terang, keduanya tak terbaca di atas tinta.
const ON_INK_BTN = 'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full text-(--color-on-ink) transition-[background-color,color,opacity,transform] duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none enabled:hover:bg-(--color-on-ink)/15 enabled:active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-(--color-on-ink) focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-50 pointer-coarse:min-h-11 pointer-coarse:min-w-11'

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
} as const

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const close = useCallback(() => setLeaving(true), [])

  useEffect(() => {
    if (item.durationMs <= 0 || paused || leaving) return
    const timer = setTimeout(close, item.durationMs)
    return () => clearTimeout(timer)
  }, [item.durationMs, paused, leaving, close])

  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(() => onDismiss(item.id), EXIT_MS)
    return () => clearTimeout(timer)
  }, [leaving, item.id, onDismiss])

  const Icon = ICONS[item.tone]
  const isError = item.tone === 'error'
  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cx(
        'enter pointer-events-auto flex max-w-full items-center gap-2 rounded-full bg-(--color-ink) py-2 pr-2 pl-4 text-caption font-title text-(--color-on-ink) shadow-float transition-[opacity,transform] duration-(--motion-dur-base) ease-(--motion-ease-out) motion-reduce:transition-none',
        leaving && 'translate-y-2 opacity-0',
      )}
    >
      {/* Ikon ikut warna teks: warna status terang tidak cukup kontras di atas tinta; bentuk ikon + role membawa nadanya. */}
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 py-0.5">{item.message}</span>
      {item.action && (
        <button
          type="button"
          className={cx(ON_INK_BTN, 'h-6 px-3 underline-offset-2 hover:underline')}
          onClick={() => { item.action?.onClick(); close() }}
        >
          {item.action.label}
        </button>
      )}
      <button type="button" aria-label="Tutup notifikasi" className={cx(ON_INK_BTN, 'size-6')} onClick={close}>
        <X className="size-4 shrink-0" aria-hidden="true" />
      </button>
    </div>
  )
}

export function Toaster() {
  const items = useToastStore((s) => s.items)
  const dismiss = useToastStore((s) => s.dismiss)
  if (!items.length) return null
  // Desktop: kanan-bawah. Mobile: tengah-bawah, di atas bilah navigasi bawah.
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2 max-[700px]:right-3 max-[700px]:bottom-14 max-[700px]:left-3 max-[700px]:max-w-none max-[700px]:items-center">
      {items.map((t) => <ToastCard key={t.id} item={t} onDismiss={dismiss} />)}
    </div>
  )
}

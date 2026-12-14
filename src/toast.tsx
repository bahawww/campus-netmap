import { useCallback, useEffect, useRef } from 'react'
import { create } from 'zustand'
import { Button } from '@astryxdesign/core/Button'
import { useToast, type ToastOptions as AstryxToastOptions } from '@astryxdesign/core/Toast'

export type ToastTone = 'success' | 'error' | 'warning' | 'info'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastOptions {
  durationMs?: number
  action?: ToastAction
  /** Lebih dari satu tombol (toast alarm kritis); toast seperti ini menetap sampai dipilih atau ditutup */
  actions?: ToastAction[]
}

export interface ToastItem {
  id: number
  tone: ToastTone
  message: string
  durationMs: number
  action?: ToastAction
  actions?: ToastAction[]
}

interface ToastState {
  items: ToastItem[]
  push: (tone: ToastTone, message: string, opts?: number | ToastOptions) => number
  dismiss: (id: number) => void
}

let nextId = 1
export const MAX_VISIBLE = 3

// Store tetap sumber kebenaran (id, tes, dan toast() sebelum Toaster termount); Astryx hanya merender
export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (tone, message, opts) => {
    const o: ToastOptions = typeof opts === 'number' ? { durationMs: opts } : (opts ?? {})
    const durationMs = o.durationMs ?? (tone === 'error' ? 4800 : 3200)
    const id = nextId++
    // Maks 3 terlihat: yang paling lama dibuang (Toaster menutup versi Astryx-nya)
    set((s) => {
      const items = [...s.items, { id, tone, message, durationMs, action: o.action, actions: o.actions }]
      // Toast menetap (alarm kritis) tidak boleh tergusur toast biasa
      // toast biasa tidak menggusur yang menetap: bila semua yang lama menetap, batas dilampaui
      while (items.length > MAX_VISIBLE) {
        const i = items.findIndex((t) => t.durationMs > 0 && t.id !== id)
        if (i < 0 && durationMs > 0) break
        items.splice(Math.max(i, 0), 1)
      }
      return { items }
    })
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

// Astryx hanya punya info dan error; success dan warning netral, nadanya dibawa teks dan ikon di pesan
function toAstryx(t: ToastItem, hide: (id: number) => void): AstryxToastOptions {
  const actions = t.actions ?? (t.action && [t.action])
  const buttons = actions?.map((a) => <Button key={a.label} label={a.label} variant="ghost" size="sm" onClick={() => { a.onClick(); hide(t.id) }} />)
  return {
    // Dua tombol atau lebih diletakkan di bawah teks. Toast menetap (alarm kritis) memotong pesannya jadi satu baris (lengkap di title)
    // supaya kotaknya pendek dan tidak menutup isi halaman lebih dari perlu
    body: buttons && buttons.length > 1 ? <span data-sticky={t.durationMs === 0 || undefined} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, minWidth: 0, maxWidth: '100%' }}><span title={t.durationMs === 0 ? t.message : undefined} style={t.durationMs === 0 ? { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } : undefined}>{t.message}</span><span style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{buttons}</span></span> : t.message,
    type: t.tone === 'error' ? 'error' : 'info',
    // Aksi tidak auto-hide: Astryx tidak menjeda timer saat hover/fokus, jadi tombol Urungkan/Coba lagi dibiarkan sampai dipilih atau ditutup
    isAutoHide: t.durationMs > 0 && !actions,
    autoHideDuration: t.durationMs,
    endContent: buttons?.length === 1 ? buttons[0] : undefined,
    onHide: () => hide(t.id),
  }
}

export function Toaster() {
  const items = useToastStore((s) => s.items)
  const dismiss = useToastStore((s) => s.dismiss)
  const showToast = useToast()
  // Penutup tiap toast Astryx, dicocokkan dengan id di store
  const closers = useRef(new Map<number, () => void>())
  // Hapus dari store dan peta bersamaan, supaya penutupan tidak dipanggil dua kali
  const hide = useCallback((id: number) => { closers.current.delete(id); dismiss(id) }, [dismiss])

  useEffect(() => {
    const live = new Set(items.map((t) => t.id))
    for (const [id, close] of closers.current) {
      if (live.has(id)) continue
      closers.current.delete(id)
      close()
    }
    for (const t of items) {
      if (closers.current.has(t.id)) continue
      closers.current.set(t.id, showToast(toAstryx(t, hide)))
    }
  }, [items, showToast, hide])

  return null
}

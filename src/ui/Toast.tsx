import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from '../icons'
import { strings } from './i18n'
import { useLayer } from './Layer'

// Ikon 16 px menyusut bila dibiarkan: className shrink-0 dipasang di tiap pemakaian (penjaga iconShrink hanya mengenali stylex.props, jadi ukuran lewat konstanta)
const ICON = 16

export interface ToastOptions {
  body: ReactNode
  type?: 'info' | 'error'
  /** Bawaan true. false = menetap sampai ditutup. */
  isAutoHide?: boolean
  /** ms; bawaan 5000. */
  autoHideDuration?: number
  endContent?: ReactNode
  /** Dipanggil sekali saat toast hilang (timer, tombol tutup, penutup dari show(), atau tergusur batas). */
  onHide?: () => void
}
export interface ToastEntry { key: number; opts: ToastOptions }

/** Tampilkan toast; mengembalikan penutupnya. Harus di dalam LayerProvider. */
export const useToast = () => useLayer().show

function Item({ entry, onHide }: { entry: ToastEntry; onHide: (key: number) => void }) {
  const { opts, key } = entry
  const auto = opts.isAutoHide !== false
  const ms = opts.autoHideDuration ?? 5000
  const hideRef = useRef(onHide)
  hideRef.current = onHide
  useEffect(() => {
    if (!auto) return
    const t = setTimeout(() => hideRef.current(key), ms)
    return () => clearTimeout(t)
  }, [auto, ms, key])
  return (
    <div data-toast-id={`toast-${key}`} className="pointer-events-auto enter">
      <div data-type={opts.type ?? 'info'} role={opts.type === 'error' ? 'alert' : 'status'} className="flex items-start gap-3 rounded-card ui-raised p-4 text-body touch-type text-fg shadow-float">
        <div className="min-w-0 flex-1 wrap-anywhere">{opts.body}</div>
        <div className="flex h-5 coarse:h-6 shrink-0 items-center gap-2 coarse:-ml-1">
          {opts.endContent}
          <button type="button" aria-label={strings.toastDismiss} onClick={() => onHide(key)} className="inline-flex h-7 w-7 coarse:h-11 coarse:w-11 shrink-0 cursor-pointer items-center justify-center rounded-pill outline-none hover:bg-fill-tertiary focus-visible:outline-2 focus-visible:outline-cta">
            <X aria-hidden="true" size={ICON} className="shrink-0" />
          </button>
        </div>
      </div>
    </div>
  )
}

export function ToastViewport({ items, onHide, insetBottom }: { items: ToastEntry[]; onHide: (key: number) => void; insetBottom: number }) {
  // Portal hanya setelah mount: cabang typeof document membuat HTML klien beda dari server saat hidrasi (galat React 418)
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted) return null
  return createPortal(
    <div role="region" aria-label={strings.toastRegion} style={{ marginBottom: insetBottom }} className="pointer-events-none fixed right-4 ui-toast-bottom left-4 z-toast flex flex-col items-end gap-2 wide:left-auto wide:w-100">
      {items.map((e) => <div key={e.key} className="w-full"><Item entry={e} onHide={onHide} /></div>)}
    </div>,
    document.body,
  )
}

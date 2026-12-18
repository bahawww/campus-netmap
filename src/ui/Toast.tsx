import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Info } from 'lucide-react' // belum ada di src/icons.ts
import { CheckCircle2, CircleAlert, TriangleAlert, X } from '../icons'
import { cn } from './cn'
import { strings } from './i18n'
import { useLayer } from './Layer'

// Ikon 16 px menyusut bila dibiarkan: className shrink-0 dipasang di tiap pemakaian (ukuran lewat konstanta)
const ICON = 16

export interface ToastOptions {
  body: ReactNode
  type?: 'info' | 'success' | 'warning' | 'error'
  /** Bawaan true. false = menetap sampai ditutup. */
  isAutoHide?: boolean
  /** ms; bawaan 5000. */
  autoHideDuration?: number
  endContent?: ReactNode
  /** Dipanggil sekali saat toast hilang (timer, tombol tutup, penutup dari show(), atau tergusur batas). */
  onHide?: () => void
}
export interface ToastEntry { key: number; opts: ToastOptions }

// Token B (layout.html §toast): lebar 360, radius 12, padding 12 12 12 16, teks 13/20, ikon status 16 di kiri.
const TONE: Record<NonNullable<ToastOptions['type']>, { icon: typeof Info; color: string }> = {
  info: { icon: Info, color: 'text-accent' },
  success: { icon: CheckCircle2, color: 'text-success' },
  warning: { icon: TriangleAlert, color: 'text-warning' },
  error: { icon: CircleAlert, color: 'text-error' },
}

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
  const type = opts.type ?? 'info'
  const tone = TONE[type] ?? TONE.info
  const ToneIcon = tone.icon
  return (
    <div data-toast-id={`toast-${key}`} className="pointer-events-auto enter">
      <div data-type={type} role={type === 'error' ? 'alert' : 'status'} className="flex items-start gap-3 rounded-tile border border-hairline bg-surface py-3 pr-3 pl-4 text-caption text-fg shadow-2">
        <span aria-hidden="true" className={cn('flex h-5 shrink-0 items-center', tone.color)}><ToneIcon width={ICON} height={ICON} className="shrink-0" /></span>
        <div className="min-w-0 flex-1 wrap-anywhere">{opts.body}</div>
        <div className="-my-1 flex h-7 coarse:h-11 shrink-0 items-center gap-2 coarse:-my-3">
          {opts.endContent}
          <button type="button" aria-label={strings.toastDismiss} onClick={() => onHide(key)} className="inline-flex size-7 coarse:size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-tertiary outline-none hover:bg-background-muted hover:text-fg focus-visible:ring-2 focus-visible:ring-accent">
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
    <div role="region" aria-label={strings.toastRegion} style={{ marginBottom: insetBottom }} className="pointer-events-none fixed right-4 bottom-4 left-4 z-toast flex flex-col items-end gap-2 wide:right-6 wide:bottom-6 wide:left-auto wide:w-90">
      {items.map((e) => <div key={e.key} className="w-full"><Item entry={e} onHide={onHide} /></div>)}
    </div>,
    document.body,
  )
}

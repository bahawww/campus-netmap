import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { ToastViewport, type ToastEntry, type ToastOptions } from './Toast'

interface LayerCtx { show: (o: ToastOptions) => () => void }
const Ctx = createContext<LayerCtx | null>(null)

export interface LayerProviderProps {
  /** maxVisible: lebih dari ini, yang paling lama dibuang. inset.bottom: px tambahan dari tepi bawah (ponsel: di atas navbar). */
  toast?: { maxVisible?: number; inset?: { bottom?: number } }
  children?: ReactNode
}

// Pengganti LayerProvider Astryx: hanya lapisan toast yang dipakai aplikasi (popover/menu/lembar tinggal di Radix).
export function LayerProvider({ toast, children }: LayerProviderProps) {
  const max = toast?.maxVisible ?? 3
  const [items, setItems] = useState<ToastEntry[]>([])
  const seq = useRef(0)
  const hide = useCallback((key: number) => {
    setItems((cur) => {
      const t = cur.find((x) => x.key === key)
      if (!t) return cur
      t.opts.onHide?.()
      return cur.filter((x) => x.key !== key)
    })
  }, [])
  const show = useCallback((opts: ToastOptions) => {
    const key = ++seq.current
    setItems((cur) => {
      const next = [...cur, { key, opts }]
      // Melebihi batas: buang yang paling lama (panggil onHide supaya store pemanggil ikut bersih)
      while (next.length > max) next.shift()?.opts.onHide?.()
      return next
    })
    return () => hide(key)
  }, [hide, max])
  const value = useMemo(() => ({ show }), [show])
  return (
    <Ctx.Provider value={value}>
      {children}
      <ToastViewport items={items} onHide={hide} insetBottom={toast?.inset?.bottom ?? 0} />
    </Ctx.Provider>
  )
}

export function useLayer(): LayerCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('useToast harus di dalam LayerProvider')
  return c
}

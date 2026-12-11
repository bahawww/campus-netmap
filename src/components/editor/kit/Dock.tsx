import { useEffect, useRef, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from '../../../ui'

const SEL = '[data-kit-tool]:not(:disabled)'

export const ToolGroup = ({ children, label }: { children: ReactNode; label?: string }) => (
  <div role="group" aria-label={label} className="flex items-center gap-0.5 border-l border-(--color-border) pl-1 first:border-l-0 first:pl-0 [&:not(:first-child)]:ml-1">{children}</div>
)

export interface DockProps {
  label: string
  children: ReactNode
  className?: string
}

// role=toolbar: satu tombol alat ber-tabindex 0 (yang aktif, atau yang terakhir fokus), panah kiri/kanan/Home/End pindah antar tombol
export function Dock({ label, children, className }: DockProps) {
  const ref = useRef<HTMLDivElement>(null)
  const items = () => Array.from(ref.current?.querySelectorAll<HTMLElement>(SEL) ?? [])
  const rove = (cur?: HTMLElement) => {
    const all = items()
    const stop = cur ?? all.find((b) => b.getAttribute('aria-pressed') === 'true') ?? all[0]
    for (const b of all) b.tabIndex = b === stop ? 0 : -1
  }
  useEffect(() => rove())
  const onFocus = (e: FocusEvent<HTMLDivElement>) => { const t = (e.target as HTMLElement).closest<HTMLElement>(SEL); if (t) rove(t) }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = items()
    const i = all.indexOf((e.target as HTMLElement).closest<HTMLElement>(SEL) as HTMLElement)
    if (i < 0) return
    const to = e.key === 'ArrowRight' ? (i + 1) % all.length : e.key === 'ArrowLeft' ? (i - 1 + all.length) % all.length : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : -1
    if (to < 0) return
    e.preventDefault()
    e.stopPropagation()
    all[to].focus()
  }
  return <div ref={ref} role="toolbar" aria-label={label} onFocus={onFocus} onKeyDown={onKeyDown} className={cx('flex items-center gap-0.5', className)}>{children}</div>
}

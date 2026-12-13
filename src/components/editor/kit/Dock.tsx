import { useEffect, useRef, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { c } from '../../../styles/app.stylex'
import { withClass } from '../../../styles/ui'

const SEL = '[data-kit-tool]:not(:disabled)'

export const ToolGroup = ({ children, label }: { children: ReactNode; label?: string }) => (
  <div role="group" aria-label={label} {...stylex.props(s.group)}>{children}</div>
)

export interface DockProps {
  label: string
  children: ReactNode
  className?: string
  xstyle?: stylex.StyleXStyles
}

// role=toolbar: satu tombol alat ber-tabindex 0 (yang aktif, atau yang terakhir fokus), panah kiri/kanan/Home/End pindah antar tombol
export function Dock({ label, children, className, xstyle }: DockProps) {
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
  return <div ref={ref} role="toolbar" aria-label={label} onFocus={onFocus} onKeyDown={onKeyDown} {...withClass(className, stylex.props(s.dock, xstyle))}>{children}</div>
}

const s = stylex.create({
  group: {
    display: 'flex', alignItems: 'center', gap: '0.125rem',
    borderLeftWidth: { default: 1, ':first-child': 0 }, borderLeftStyle: 'solid', borderColor: c.border,
    paddingLeft: { default: '0.25rem', ':first-child': 0 },
    marginLeft: { default: null, ':not(:first-child)': '0.25rem' },
  },
  dock: { display: 'flex', alignItems: 'center', gap: '0.125rem' },
})

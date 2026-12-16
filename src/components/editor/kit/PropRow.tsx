import { useId, useState, type ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { ChevronDown } from '../../../icons'
import { bp, c, r } from '../../../styles/app.stylex'
import { fw, t, withClass } from '../../../styles/ui'
import { k } from './base'

export interface PropRowProps {
  label: string
  children: ReactNode
  /** id kontrol yang diberi label; tanpa ini label hanya teks */
  htmlFor?: string
  className?: string
  xstyle?: stylex.StyleXStyles
}

export const PropRow = ({ label, children, htmlFor, className, xstyle }: PropRowProps) => (
  <div {...withClass(className, stylex.props(s.row, xstyle))}>
    <label htmlFor={htmlFor} {...stylex.props(s.label, t.caption)}>{label}</label>
    <div {...stylex.props(s.value)}>{children}</div>
  </div>
)

export interface PropSectionProps {
  title: string
  children: ReactNode
  /** aksi kecil di kanan judul */
  action?: ReactNode
  /** true = bisa dilipat; `open` = keadaan awal */
  collapsible?: boolean
  open?: boolean
}

export function PropSection({ title, children, action, collapsible, open = true }: PropSectionProps) {
  const id = useId()
  const [isOpen, setOpen] = useState(open)
  if (collapsible) {
    // chevron kanan sama dengan ActionRow `expanded` (Fold), supaya semua lipatan terlihat satu jenis
    return (
      <section aria-labelledby={id} {...stylex.props(s.wrap)}>
        <h3>
          <button type="button" id={id} aria-expanded={isOpen} onClick={() => setOpen(!isOpen)} {...stylex.props(t.caption, fw.title, s.title, s.toggle, k.ring)}>
            {title}
            <ChevronDown aria-hidden {...stylex.props(k.i16, k.shrink, k.muted, k.turn, isOpen && k.flip)} />
          </button>
        </h3>
        {isOpen && <div {...stylex.props(s.body, s.bodyOpen)}>{children}</div>}
      </section>
    )
  }
  return (
    <section aria-labelledby={id} {...stylex.props(s.wrap)}>
      <h3 {...stylex.props(s.head)}>
        <span id={id} {...stylex.props(t.caption, fw.title, s.title)}>{title}</span>
        {action && <span {...stylex.props(s.action, t.micro)}>{action}</span>}
      </h3>
      <div {...stylex.props(s.body)}>{children}</div>
    </section>
  )
}

const s = stylex.create({
  row: { display: 'flex', minHeight: { default: 30, [bp.coarse]: '2.75rem' }, alignItems: 'center', gap: '0.5rem' },
  label: { width: 84, flexShrink: 0, color: c.muted },
  value: { display: 'flex', minWidth: 0, flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: '0.5rem' },
  wrap: { borderBottomWidth: 1, borderBottomStyle: 'solid', borderColor: c.border, paddingInline: '1rem', paddingTop: '0.75rem', paddingBottom: '0.75rem' },
  title: { color: c.fg },
  toggle: {
    display: 'flex', height: { default: '1.5rem', [bp.coarse]: '2.75rem' }, width: '100%', cursor: 'pointer', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem',
    borderRadius: r.ctl, textAlign: 'left',
  },
  head: { marginBottom: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
  action: { display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 'var(--font-weight-body)', color: c.muted },
  body: { display: 'flex', flexDirection: 'column', gap: '0.5rem' },
  bodyOpen: { paddingTop: '0.5rem' },
})

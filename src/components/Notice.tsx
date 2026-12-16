import type { ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { AlertTriangle, CheckCircle2, CircleAlert, CircleHelp } from '../icons'
import { bp, c, r } from '../styles/app.stylex'
import { t, fw } from '../styles/ui'

// Pemberitahuan inline (docs/design-rules.md §Pemberitahuan): satu bentuk untuk semua halaman. Isi netral + garis rambut, hanya ikon
// berwarna status (bukan pita berwarna). Aksi di kanan; saat sempit turun di bawah teks, sejajar tepi teks (bukan di bawah ikon).
export type NoticeStatus = 'warning' | 'error' | 'info' | 'success'
const ICON = { warning: AlertTriangle, error: CircleAlert, info: CircleHelp, success: CheckCircle2 } as const

export function Notice({ status, title, description, action }: {
  status: NoticeStatus
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
}) {
  const Icon = ICON[status]
  return (
    <div role={status === 'error' ? 'alert' : 'status'} {...stylex.props(s.root)}>
      <Icon aria-hidden="true" {...stylex.props(s.icon, s[status])} />
      <div {...stylex.props(s.text)}>
        <p {...stylex.props(t.body, fw.title, s.fg)}>{title}</p>
        {description && <p {...stylex.props(t.body, s.muted)}>{description}</p>}
      </div>
      {action && <div {...stylex.props(s.action)}>{action}</div>}
    </div>
  )
}

const s = stylex.create({
  root: {
    display: 'grid',
    gridTemplateColumns: { default: 'auto minmax(0, 1fr)', [bp.sm]: 'auto minmax(0, 1fr) auto' },
    alignItems: 'center',
    columnGap: '0.75rem',
    rowGap: '0.5rem',
    paddingBlock: '0.75rem',
    paddingInline: '1rem',
    borderRadius: r.tile,
    backgroundColor: 'var(--fill-tertiary)',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: c.hairline,
  },
  icon: { width: '1.25rem', height: '1.25rem', flexShrink: 0, alignSelf: 'start', marginTop: '0.0625rem' },
  warning: { color: 'var(--color-warning)' },
  error: { color: 'var(--color-error)' },
  info: { color: 'var(--color-accent)' },
  success: { color: 'var(--color-success)' },
  text: { minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.125rem' },
  fg: { color: c.fg, margin: 0 },
  muted: { color: c.muted, margin: 0 },
  // Ponsel: baris kedua di kolom teks; sm+: kolom ketiga di kanan
  action: { gridColumnStart: { default: 2, [bp.sm]: 3 }, display: 'flex', flexWrap: 'wrap', gap: '0.5rem' },
})

import { Button } from '@astryxdesign/core/Button'
import { AlertTriangle } from '../icons'
import * as stylex from '@stylexjs/stylex'
import { c, r } from '../styles/app.stylex'
import { t, fw, u, withClass } from '../styles/ui'

// Tidak ada padanan Astryx; kartu galat dibangun dari token peran (error) dan Button Astryx untuk Coba lagi
export function ErrorState({
  title,
  description,
  retryLabel = 'Coba lagi',
  onRetry,
  className,
  xstyle,
}: {
  title: string
  description?: string
  retryLabel?: string
  onRetry?: () => void
  className?: string
  xstyle?: stylex.StyleXStyles
}) {
  return (
    <div
      role="alert"
      {...withClass(className, stylex.props(u.enter, s.root, t.caption, xstyle))}
    >
      <AlertTriangle {...stylex.props(s.icon)} aria-hidden="true" />
      <div {...stylex.props(s.text)}>
        <p {...stylex.props(fw.title)}>{title}</p>
        {description && <p {...stylex.props(s.desc)}>{description}</p>}
      </div>
      {onRetry && <Button label={retryLabel} size="sm" variant="secondary" onClick={onRetry} />}
    </div>
  )
}

const s = stylex.create({
  root: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '0.75rem',
    borderRadius: r.card,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: { default: c.error, '@supports (color: color-mix(in lab, red, red))': `color-mix(in oklab, ${c.error} 40%, transparent)` },
    backgroundColor: c.surfaceError,
    paddingInline: '1rem',
    paddingBlock: '0.75rem',
    color: c.error,
  },
  icon: { marginTop: '0.125rem', width: '1rem', height: '1rem', flexShrink: 0 },
  text: { minWidth: 0, flex: 1 },
  desc: {
    marginTop: '0.125rem',
    color: { default: c.fg, '@supports (color: color-mix(in lab, red, red))': `color-mix(in oklab, ${c.fg} 85%, transparent)` },
  },
})

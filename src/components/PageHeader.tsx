import type { ReactNode } from 'react'
import { Heading } from '@astryxdesign/core/Heading'
import { Text } from '@astryxdesign/core/Text'
import * as stylex from '@stylexjs/stylex'
import { bp, c } from '../styles/app.stylex'
import { t, withClass } from '../styles/ui'

// Header halaman kanonis: judul, subjudul satu baris, aksi rata kanan (turun ke bawah judul di layar sempit). Breadcrumb tetap di Shell (topbar).
export function PageHeader({
  title,
  badge,
  subtitle,
  actions,
  className,
  xstyle,
  as = 'h1',
  density,
}: {
  title: ReactNode
  badge?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
  xstyle?: stylex.StyleXStyles
  as?: 'h1' | 'h2' // panel terbelah: h1 dipegang daftar, judul detail jadi h2
  density?: 'compact' // pita di atas panel terbelah (SplitPane band): skala judul sama, subjudul maks dua baris, jarak rapat
}) {
  const compact = density === 'compact'
  const heading = <Heading level={as === 'h2' ? 2 : 1} weight="semibold" xstyle={s.heading}>{title}</Heading>
  return (
    <header {...withClass(className, stylex.props(s.header, compact ? s.headerCompact : s.headerRoomy, xstyle))}>
      {/* Blok judul mengisi sisa baris (basis 16rem): subjudul panjang membungkus di bawah judul, aksi tetap di kanan sampai wadah terlalu sempit */}
      <div {...stylex.props(s.titles, compact ? s.titlesCompact : s.titlesRoomy)}>
        {badge ? (
          <div {...stylex.props(s.badge)}>
            {heading}
            {badge}
          </div>
        ) : heading}
        {subtitle && (compact
          ? <div {...stylex.props(s.clamp2, t.body, s.muted)} title={typeof subtitle === 'string' ? subtitle : undefined}>{subtitle}</div>
          : <Text as="div" type="supporting" color="secondary">{subtitle}</Text>)}
      </div>
      {/* Pita ringkas di bawah sm: aksi turun selebar penuh dan isinya merentang (D8: kontrol segmen selebar penuh) */}
      {actions && <div {...withClass(compact && 'max-sm:[&>*]:flex-1', stylex.props(s.actions, compact && s.actionsCompact))}>{actions}</div>}
    </header>
  )
}

const s = stylex.create({
  heading: { minWidth: 0, overflowWrap: 'break-word' },
  header: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between' },
  headerCompact: { alignItems: 'center', columnGap: '1rem', rowGap: '0.5rem' },
  headerRoomy: { alignItems: 'flex-end', gap: '0.75rem' },
  titles: { display: 'flex', minWidth: 0, flex: '1 1 16rem', flexDirection: 'column' },
  titlesCompact: { gap: 0 },
  titlesRoomy: { gap: '0.25rem' },
  badge: { display: 'flex', minWidth: 0, flexWrap: 'wrap', alignItems: 'center', columnGap: '0.75rem', rowGap: '0.25rem' },
  clamp2: { WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', display: '-webkit-box', overflow: 'hidden' },
  muted: { color: c.muted },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' },
  actionsCompact: { flexBasis: { default: null, [bp.maxSm]: '100%' } },
})

import type { ReactNode } from 'react'
import { Heading } from '@astryxdesign/core/Heading'
import * as stylex from '@stylexjs/stylex'
import { bp, c } from '../styles/app.stylex'
import { fw, t, withClass } from '../styles/ui'

// Header halaman kanonis: judul 28 (24/32 di bawah lg), subjudul 14/20 sekunder (maks 2 baris di bawah lg), aksi rata kanan
// (turun ke bawah judul di layar sempit). Ukuran judul tidak ikut level semantik: h1/h2 hanya struktur, size='detail' = judul panel detail 20.
// Breadcrumb tetap di Shell (topbar).
export function PageHeader({
  title,
  badge,
  subtitle,
  actions,
  className,
  xstyle,
  as = 'h1',
  density,
  size = 'page',
  stack,
}: {
  title: ReactNode
  badge?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
  xstyle?: stylex.StyleXStyles
  as?: 'h1' | 'h2' // panel terbelah: h1 dipegang daftar, judul detail jadi h2
  density?: 'compact' // pita di atas panel terbelah (SplitPane band): skala judul sama, jarak rapat
  stack?: boolean // sub-menu Pemantauan|Laporan: bentuk atas sama di kedua halaman (aksi selebar penuh di bawah judul, subjudul 2 baris tercadangkan) supaya SubSwitch tidak melompat
  size?: 'page' | 'detail' // detail: judul panel detail di halaman terbelah (nama perangkat, alarm, pengguna)
}) {
  const compact = density === 'compact'
  const fill = compact || stack
  const heading = <Heading level={as === 'h2' ? 2 : 1} weight="semibold" xstyle={[s.heading, size === 'detail' ? t.detail : t.page, fw.title]}>{title}</Heading>
  return (
    <header {...withClass(className, stylex.props(s.header, compact ? s.headerCompact : s.headerRoomy, stack && s.headerStack, xstyle))}>
      {/* Blok judul mengisi sisa baris (basis 16rem): subjudul panjang membungkus di bawah judul, aksi tetap di kanan sampai wadah terlalu sempit */}
      <div {...stylex.props(s.titles, compact ? s.titlesCompact : s.titlesRoomy, !compact && s.titlesPhone, stack && s.titlesStack)}>
        {badge ? (
          <div {...stylex.props(s.badge)}>
            {heading}
            {badge}
          </div>
        ) : heading}
        {subtitle && <div {...stylex.props(t.body, t.secondary, s.sub, stack && s.subReserve)}>{subtitle}</div>}
      </div>
      {/* Pita ringkas di bawah sm: aksi turun selebar penuh dan isinya merentang (D8: kontrol segmen selebar penuh) */}
      {actions && <div {...withClass(fill && 'nm-fill-kids', stylex.props(s.actions, fill && s.actionsCompact))}>{actions}</div>}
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
  headerStack: { rowGap: { default: null, [bp.maxSm]: '0.5rem' } },
  titlesStack: { gap: { default: null, [bp.maxSm]: 0 } },
  subReserve: { minHeight: { default: null, [bp.maxLg]: '2.5rem' } }, // 2 baris x 20
  titlesRoomy: { gap: '0.25rem' },
  // Ponsel sempit: judul boleh menyusut ke 10rem supaya satu aksi muat di sebelahnya; banyak aksi (lebar penuh) turun ke baris bawah
  titlesPhone: { flexBasis: { default: null, [bp.maxSm]: 0 }, minWidth: { default: 0, [bp.maxSm]: '10rem' } },
  badge: { display: 'flex', minWidth: 0, flexWrap: 'wrap', alignItems: 'center', columnGap: '0.75rem', rowGap: '0.25rem' },
  // Ponsel/tablet (< lg): subjudul 14/20, maksimal 2 baris
  sub: {
    color: c.muted,
    overflowWrap: 'break-word',
    display: { default: null, [bp.maxLg]: '-webkit-box' },
    WebkitLineClamp: { default: null, [bp.maxLg]: 2 },
    WebkitBoxOrient: { default: null, [bp.maxLg]: 'vertical' },
    overflow: { default: null, [bp.maxLg]: 'hidden' },
  },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' },
  actionsCompact: { flexBasis: { default: null, [bp.maxSm]: '100%' } },
})

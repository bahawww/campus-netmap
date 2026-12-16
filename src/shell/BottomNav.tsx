// Navbar bawah ponsel (di bawah lg) dan sub-menu untuk rute gabungan. Di desktop keduanya disembunyikan; sidebar tetap jadi navigasi.
import { Gauge, LayoutGrid, Map as MapIcon, Server, type Icon } from '../icons'
import { onLinkClick, useRoute } from '../router'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { withClass } from '../styles/ui'
import { mat } from './shell.stylex'

export const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`))

// `on`: awalan rute yang menyalakan item (Pemantauan juga untuk Laporan)
const ITEMS: { href: string; label: string; icon: Icon; on: readonly string[] }[] = [
  { href: '/', label: 'Ringkasan', icon: LayoutGrid, on: ['/'] },
  { href: '/pemantauan', label: 'Pemantauan', icon: Gauge, on: ['/pemantauan', '/laporan'] },
  { href: '/digital-twin', label: 'Digital twin', icon: MapIcon, on: ['/digital-twin'] },
  { href: '/perangkat', label: 'Perangkat', icon: Server, on: ['/perangkat'] },
]

// Rute yang digabung di satu item navbar: sub-menu kecil menggantikan sidebar di ponsel
const SUB_GROUPS: readonly { href: string; label: string }[][] = [
  [{ href: '/pemantauan', label: 'Pemantauan' }, { href: '/laporan', label: 'Laporan' }],
]
export const subGroupFor = (path: string) => SUB_GROUPS.find((g) => g.some((i) => isActive(path, i.href)))

export function BottomNav() {
  const path = useRoute((s) => s.path)
  return (
    <nav aria-label="Navigasi utama ponsel" data-vt-bottomnav {...withClass('nm-material', stylex.props(s.nav))}>
      {/* Layar pendek (ponsel miring): ringkas tanpa label, sama dengan predikat max-height:500px editor */}
      <ul {...stylex.props(s.list)}>
        {ITEMS.map(({ href, label, icon: Ic, on }) => {
          const active = on.some((p) => isActive(path, p))
          return (
            <li key={href} {...stylex.props(s.item)}>
              <a
                href={href}
                onClick={(e) => onLinkClick(e)}
                aria-current={active ? 'page' : undefined}
                {...stylex.props(s.link, active ? s.linkOn : s.linkOff)}
              >
                <span {...stylex.props(s.icon, active && s.iconOn)}>
                  <Ic aria-hidden="true" {...stylex.props(s.iconSvg)} />
                </span>
                <span {...stylex.props(s.label)}>{label}</span>
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

// Pilihan Pemantauan | Laporan. Di luar rute gabungan tidak ada yang dirender. Halaman memasangnya tepat di bawah PageHeader (hanya di bawah lg).
export function SubSwitch() {
  const path = useRoute((s) => s.path)
  const group = subGroupFor(path)
  if (!group) return null
  return (
    <nav aria-label="Sub-menu" {...stylex.props(s.lgHide)}>
      <div {...stylex.props(s.seg)}>
        {group.map((item) => {
          const active = isActive(path, item.href)
          return (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => onLinkClick(e, { transition: false })}
              aria-current={active ? 'page' : undefined}
              {...withClass('nm-hit', stylex.props(s.sub, active ? s.subOn : s.subOff))}
            >
              {item.label}
            </a>
          )
        })}
      </div>
    </nav>
  )
}

// Bilah tab: 4 sel setara. Tinggi isi 64 (8 + indikator 32 + 4 + label 16 + 4) + inset aman bawah; landscape pendek 56 tanpa label.
const s = stylex.create({
  nav: { position: 'relative', zIndex: 7, flex: 'none', borderColor: c.border, borderTopWidth: 1, borderTopStyle: 'solid', backgroundColor: mat.barBg, paddingBottom: 'env(safe-area-inset-bottom)', display: { default: null, [bp.lg]: 'none' } },
  list: { display: 'grid', height: { default: '4rem', [bp.short]: '3.5rem' }, gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', margin: 0, padding: 0, listStyle: 'none' },
  item: { display: 'flex' },
  link: {
    position: 'relative',
    display: 'flex',
    flex: 1,
    minWidth: 0,
    minHeight: '3rem',
    cursor: 'pointer',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: { default: 'flex-start', [bp.short]: 'center' },
    paddingTop: { default: '0.5rem', [bp.short]: 0 },
    paddingBottom: { default: '0.25rem', [bp.short]: 0 },
    gap: '0.25rem',
    fontSize: 'var(--text-caption)',
    lineHeight: 'var(--text-caption--line-height)',
    fontWeight: 'var(--font-weight-title)',
    textDecoration: 'none',
    transitionProperty: 'color',
    transitionDuration: { default: '150ms', [bp.reduce]: '0ms' },
    transitionTimingFunction: motion.ease,
    userSelect: 'none',
    WebkitTapHighlightColor: 'transparent',
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': -4 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  linkOn: { color: c.accent, fontWeight: 'var(--font-weight-title)' },
  linkOff: { color: { default: c.muted, ':active': c.fg } },
  // Pil indikator 56 x 32 radius 16 berisi ikon 24; latar hanya saat aktif
  icon: { position: 'relative', display: 'grid', placeItems: 'center', flex: 'none', width: '3.5rem', height: '2rem', borderRadius: 999, backgroundColor: 'transparent', transitionProperty: 'background-color', transitionDuration: { default: '150ms', [bp.reduce]: '0ms' }, transitionTimingFunction: motion.ease },
  iconOn: { backgroundColor: 'var(--nav-ind)' },
  iconSvg: { width: '1.5rem', height: '1.5rem' },
  label: { maxWidth: '100%', whiteSpace: 'nowrap', textAlign: 'center', position: { default: null, [bp.short]: 'absolute' }, width: { default: null, [bp.short]: 1 }, height: { default: null, [bp.short]: 1 }, margin: { default: null, [bp.short]: -1 }, overflow: { default: null, [bp.short]: 'hidden' }, clipPath: { default: null, [bp.short]: 'inset(50%)' } },
  lgHide: { display: { default: null, [bp.lg]: 'none' } },
  // Kontrol bersegmen gaya iOS: trek abu 12%, jempol putih berbayang
  seg: { display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(0, 1fr)', width: '100%', borderRadius: r.pill, backgroundColor: mat.fieldFill, padding: 2 },
  sub: {
    display: 'flex',
    height: '2.25rem',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: r.pill,
    paddingInline: '0.75rem',
    fontSize: 'var(--text-secondary)',
    lineHeight: 'var(--text-secondary--line-height)',
    fontWeight: 'var(--font-weight-title)',
    textDecoration: 'none',
    transitionProperty: 'color, background-color, box-shadow',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  subOn: { backgroundColor: 'var(--seg-thumb)', color: c.fg, boxShadow: mat.shadowSm },
  subOff: { color: { default: c.muted, ':hover': { default: null, [bp.hover]: c.fg } } },
})

// Navbar bawah ponsel (di bawah lg) dan sub-menu untuk rute gabungan. Di desktop keduanya disembunyikan; sidebar tetap jadi navigasi.
import { Gauge, LayoutGrid, Map as MapIcon, Server, TriangleAlert, type Icon } from '../icons'
import { useAlarms, isOpen } from '../alarms'
import { onLinkClick, useRoute } from '../router'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { fw, t, withClass } from '../styles/ui'
import { mat } from './shell.stylex'

export const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`))

// `on`: awalan rute yang menyalakan item (Pemantauan juga untuk Laporan)
const ITEMS: { href: string; label: string; icon: Icon; on: readonly string[] }[] = [
  { href: '/', label: 'Ringkasan', icon: LayoutGrid, on: ['/'] },
  { href: '/pemantauan', label: 'Pemantauan', icon: Gauge, on: ['/pemantauan', '/laporan'] },
  { href: '/digital-twin', label: 'Digital twin', icon: MapIcon, on: ['/digital-twin'] },
  { href: '/alarm', label: 'Alarm', icon: TriangleAlert, on: ['/alarm', '/log'] },
  { href: '/perangkat', label: 'Perangkat', icon: Server, on: ['/perangkat'] },
]

// Rute yang digabung di satu item navbar: sub-menu kecil menggantikan sidebar di ponsel
const SUB_GROUPS: readonly { href: string; label: string }[][] = [
  [{ href: '/alarm', label: 'Alarm' }, { href: '/log', label: 'Log' }],
  [{ href: '/pemantauan', label: 'Pemantauan' }, { href: '/laporan', label: 'Laporan' }],
]
export const subGroupFor = (path: string) => SUB_GROUPS.find((g) => g.some((i) => isActive(path, i.href)))

export function BottomNav() {
  const path = useRoute((s) => s.path)
  const openAlarms = useAlarms((s) => s.active.filter(isOpen).length)
  return (
    <nav aria-label="Navigasi utama ponsel" data-vt-bottomnav {...withClass('nm-material', stylex.props(s.nav))}>
      {/* Layar pendek (ponsel miring): ringkas tanpa label, sama dengan predikat max-height:500px editor */}
      <ul {...stylex.props(s.list)}>
        {ITEMS.map(({ href, label, icon: Ic, on }) => {
          const active = on.some((p) => isActive(path, p))
          const n = href === '/alarm' ? openAlarms : 0
          return (
            <li key={href} {...stylex.props(s.item)}>
              <a
                href={href}
                onClick={(e) => onLinkClick(e)}
                aria-current={active ? 'page' : undefined}
                aria-label={n > 0 ? `${label}, ${n} terbuka` : undefined}
                {...stylex.props(s.link, active ? s.linkOn : s.linkOff)}
              >
                <span {...stylex.props(s.icon)}>
                  <Ic aria-hidden="true" {...stylex.props(s.iconSvg)} />
                  {n > 0 && <span aria-hidden="true" {...stylex.props(s.count)}>{n > 99 ? '99+' : n}</span>}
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

// Pilihan Alarm | Log dan Pemantauan | Laporan. Di luar rute gabungan tidak ada yang dirender.
// inset: halaman bleed tanpa padding, jadi sub-menu memberi jarak sendiri; halaman biasa sudah ber-padding
export function SubSwitch({ inset }: { inset: boolean }) {
  const path = useRoute((s) => s.path)
  const group = subGroupFor(path)
  if (!group) return null
  return (
    <nav aria-label="Sub-menu" {...stylex.props(inset ? s.subInset : s.subPlain, s.lgHide)}>
      <div {...stylex.props(s.seg)}>
        {group.map((item) => {
          const active = isActive(path, item.href)
          return (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => onLinkClick(e)}
              aria-current={active ? 'page' : undefined}
              {...stylex.props(s.sub, t.caption, fw.title, active ? s.subOn : s.subOff)}
            >
              {item.label}
            </a>
          )
        })}
      </div>
    </nav>
  )
}

// Bilah tab gaya iOS: lima tab setara (ikon + label), bilah pekat dengan garis rambut atas, tanpa tombol bulat yang menutupi isi
const s = stylex.create({
  nav: { position: 'relative', zIndex: 7, flex: 'none', borderColor: c.border, borderTopWidth: 1, borderTopStyle: 'solid', backgroundColor: mat.barBg, paddingBottom: 'env(safe-area-inset-bottom)', display: { default: null, [bp.lg]: 'none' } },
  list: { display: 'grid', height: { default: '3.25rem', [bp.short]: '2.75rem' }, gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', margin: 0, padding: 0, listStyle: 'none' },
  item: { display: 'flex' },
  link: {
    position: 'relative',
    display: 'flex',
    flex: 1,
    minWidth: 0,
    cursor: 'pointer',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.1875rem',
    // Label tab iOS 10 px; di layar < 350 px mengecil sedikit supaya "Pemantauan" tetap satu kata utuh, tidak patah di tengah
    fontSize: 'clamp(9px, 2.85vw, 10px)',
    lineHeight: '12px',
    fontWeight: 500,
    letterSpacing: { default: '0.01em', '@media (width < 350px)': '-0.01em' },
    textDecoration: 'none',
    transitionProperty: 'color',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    userSelect: 'none',
    WebkitTapHighlightColor: 'transparent',
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': -4 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  linkOn: { color: c.accent, fontWeight: 600 },
  linkOff: { color: { default: c.muted, ':active': c.fg } },
  icon: { position: 'relative', display: 'grid', placeItems: 'center', width: '1.5rem', height: '1.5rem' },
  // Ikon bilah tab 24 px (iOS)
  iconSvg: { width: '1.5rem', height: '1.5rem' },
  label: { maxWidth: '100%', paddingInline: 2, textAlign: 'center', overflowWrap: 'break-word', position: { default: null, [bp.short]: 'absolute' }, width: { default: null, [bp.short]: 1 }, height: { default: null, [bp.short]: 1 }, padding: { default: null, [bp.short]: 0 }, margin: { default: null, [bp.short]: -1 }, overflow: { default: null, [bp.short]: 'hidden' }, clipPath: { default: null, [bp.short]: 'inset(50%)' }, whiteSpace: { default: null, [bp.short]: 'nowrap' }, borderWidth: { default: null, [bp.short]: 0 } },
  // Kapsul merah kecil di kanan atas ikon, dengan cincin warna bilah supaya terpisah dari ikon
  count: { position: 'absolute', top: -4, left: '0.875rem', minWidth: 16, height: 16, boxSizing: 'border-box', borderRadius: r.pill, backgroundColor: c.errorFill, paddingInline: 4, textAlign: 'center', fontSize: 10, lineHeight: '16px', fontWeight: 600, color: c.onFill, fontVariantNumeric: 'tabular-nums', boxShadow: '0 0 0 2px var(--color-bg)' },
  subInset: { paddingInline: 'var(--split-x)', paddingTop: '0.75rem', paddingBottom: '0.25rem' },
  subPlain: { paddingBottom: '1rem' },
  lgHide: { display: { default: null, [bp.lg]: 'none' } },
  // Kontrol bersegmen gaya iOS: trek abu 12%, jempol putih berbayang
  seg: { display: 'inline-flex', borderRadius: r.ctl, backgroundColor: mat.fieldFill, padding: 2 },
  sub: {
    display: 'inline-flex',
    height: { default: '2rem', [bp.coarse]: '2.75rem' },
    alignItems: 'center',
    borderRadius: r.inset,
    paddingInline: '1rem',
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

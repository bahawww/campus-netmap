// Navbar bawah ponsel (di bawah lg) dan sub-menu untuk rute gabungan. Di desktop keduanya disembunyikan; sidebar tetap jadi navigasi.
import { Gauge, LayoutGrid, Map as MapIcon, Server, TriangleAlert, type Icon } from '../icons'
import { useAlarms, isOpen } from '../alarms'
import { onLinkClick, useRoute } from '../router'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { fw, t } from '../styles/ui'
import { navMarker } from './bottomNav.stylex'

export const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`))

// `on`: awalan rute yang menyalakan item (Pemantauan juga untuk Laporan)
const ITEMS: { href: string; label: string; icon: Icon; on: readonly string[] }[] = [
  { href: '/', label: 'Ringkasan', icon: LayoutGrid, on: ['/'] },
  { href: '/alarm', label: 'Alarm', icon: TriangleAlert, on: ['/alarm', '/log'] },
  { href: '/digital-twin', label: 'Digital twin', icon: MapIcon, on: ['/digital-twin'] },
  { href: '/perangkat', label: 'Perangkat', icon: Server, on: ['/perangkat'] },
  { href: '/pemantauan', label: 'Pemantauan', icon: Gauge, on: ['/pemantauan', '/laporan'] },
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
    <nav aria-label="Navigasi utama ponsel" {...stylex.props(s.nav)}>
      {/* Layar pendek (ponsel miring): ringkas tanpa label, sama dengan predikat max-height:500px editor */}
      <ul {...stylex.props(s.list)}>
        {ITEMS.map(({ href, label, icon: Ic, on }) => {
          const active = on.some((p) => isActive(path, p))
          const n = href === '/alarm' ? openAlarms : 0
          const center = href === '/digital-twin'
          return (
            <li key={href} {...stylex.props(s.item)}>
              <a
                href={href}
                onClick={(e) => onLinkClick(e)}
                aria-current={active ? 'page' : undefined}
                aria-label={n > 0 ? `${label}, ${n} terbuka` : undefined}
                {...stylex.props(navMarker, s.link, t.micro, fw.title, active ? s.linkOn : s.linkOff)}
              >
                {center ? (
                  // Digital twin: tombol bulat aksen yang naik dari navbar, cincin warna latar memisahkannya dari garis atas
                  <span {...stylex.props(s.center)}>
                    <Ic aria-hidden="true" {...stylex.props(s.centerIcon)} />
                  </span>
                ) : (
                  <span {...stylex.props(s.pill, active && s.pillOn)}>
                    <Ic aria-hidden="true" {...stylex.props(s.pillIcon)} />
                  </span>
                )}
                <span {...stylex.props(s.label)}>{label}</span>
                {n > 0 && (
                  <span aria-hidden="true" {...stylex.props(t.micro, s.count)}>{n > 99 ? '99+' : n}</span>
                )}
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

const s = stylex.create({
  nav: { position: 'relative', zIndex: 7, flex: 'none', borderColor: c.border, borderTopWidth: 1, borderTopStyle: 'solid', backgroundColor: c.bg, paddingBottom: 'env(safe-area-inset-bottom)', display: { default: null, [bp.lg]: 'none' } },
  list: { display: 'grid', height: { default: '3.5rem', [bp.short]: '2.75rem' }, gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' },
  item: { display: 'flex' },
  link: {
    position: 'relative',
    display: 'flex',
    flex: 1,
    cursor: 'pointer',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.125rem',
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    userSelect: 'none',
    WebkitTapHighlightColor: 'transparent',
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': -4 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  linkOn: { color: c.accent },
  linkOff: { color: { default: c.muted, ':active': c.fg } },
  center: {
    marginTop: { default: '-1.5rem', [bp.short]: '-0.75rem' },
    display: 'grid',
    width: { default: '3.25rem', [bp.short]: '2.5rem' },
    height: { default: '3.25rem', [bp.short]: '2.5rem' },
    placeItems: 'center',
    borderRadius: 'calc(infinity * 1px)',
    backgroundColor: c.accentFill,
    color: c.onFill,
    boxShadow: `0 0 transparent, 0 0 transparent, 0 0 transparent, 0 0 0 4px var(--color-bg), ${r.float}`,
    transitionProperty: 'transform, translate, scale, rotate',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    scale: { default: null, [stylex.when.ancestor(':active', navMarker)]: '95%' },
  },
  centerIcon: { width: { default: '1.5rem', [bp.short]: '1.25rem' }, height: { default: '1.5rem', [bp.short]: '1.25rem' } },
  pill: { display: 'grid', height: '1.75rem', width: '3.5rem', placeItems: 'center', borderRadius: 'calc(infinity * 1px)', transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke', transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
  pillIcon: { width: '1.25rem', height: '1.25rem' },
  pillOn: { backgroundColor: c.surfaceAccent },
  label: { position: { default: null, [bp.short]: 'absolute' }, width: { default: null, [bp.short]: 1 }, height: { default: null, [bp.short]: 1 }, padding: { default: null, [bp.short]: 0 }, margin: { default: null, [bp.short]: -1 }, overflow: { default: null, [bp.short]: 'hidden' }, clipPath: { default: null, [bp.short]: 'inset(50%)' }, whiteSpace: { default: null, [bp.short]: 'nowrap' }, borderWidth: { default: null, [bp.short]: 0 } },
  count: { position: 'absolute', top: '0.375rem', left: 'calc(50% + 10px)', minWidth: '1rem', borderRadius: 'calc(infinity * 1px)', backgroundColor: c.errorFill, paddingInline: '0.25rem', textAlign: 'center', lineHeight: '1rem', color: c.onFill, fontVariantNumeric: 'tabular-nums' },
  subInset: { paddingInline: '1rem', paddingTop: '0.75rem', paddingBottom: '0.25rem' },
  subPlain: { paddingBottom: '1rem' },
  lgHide: { display: { default: null, [bp.lg]: 'none' } },
  seg: { display: 'inline-flex', borderRadius: 'calc(infinity * 1px)', borderWidth: 1, borderStyle: 'solid', borderColor: c.border, backgroundColor: c.surface, padding: '0.125rem' },
  sub: {
    display: 'inline-flex',
    height: { default: '2rem', [bp.coarse]: '2.5rem' },
    alignItems: 'center',
    borderRadius: 'calc(infinity * 1px)',
    paddingInline: '0.75rem',
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  subOn: { backgroundColor: c.bg, color: c.fg, boxShadow: '0 0 transparent, 0 0 transparent, 0 0 transparent, 0 0 transparent, 0 1px 3px 0 #0000001a, 0 1px 2px -1px #0000001a' },
  subOff: { color: { default: c.muted, ':hover': { default: null, [bp.hover]: c.fg } } },
})

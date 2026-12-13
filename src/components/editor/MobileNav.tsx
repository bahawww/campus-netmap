import { useEditor } from '../../editorStore'
import { Layers, MoreHorizontal, PencilRuler, SlidersHorizontal, type Icon } from '../../icons'
import * as stylex from '@stylexjs/stylex'
import { c, motion } from '../../styles/app.stylex'
import { fw, t as text } from '../../styles/ui'
import { useMobileEdit, type MobileTab } from './mobileTab'

const ITEMS: { tab: MobileTab; label: string; icon: Icon }[] = [
  { tab: null, label: 'Alat', icon: PencilRuler },
  { tab: 'lapisan', label: 'Lapisan', icon: Layers },
  { tab: 'properti', label: 'Properti', icon: SlidersHorizontal },
  { tab: 'lainnya', label: 'Lainnya', icon: MoreHorizontal },
]

// Navbar bawah mode edit di ponsel: selalu terlihat, di atas safe area. Ketuk tab aktif (selain Alat) = tutup lembar.
export default function MobileNav() {
  const tab = useMobileEdit((s) => s.tab), setTab = useMobileEdit((s) => s.setTab)
  const rooms = useEditor((s) => s.mode !== 'building')
  const nSel = useEditor((s) => s.selectedIds.length)
  return (
    <nav aria-label="Navigasi editor" {...stylex.props(s.nav)}>
      <ul {...stylex.props(s.list)}>
        {ITEMS.map(({ tab: t, label, icon: Ic }) => {
          const on = tab === t
          const off = t === 'lapisan' && !rooms // mode gedung tidak punya pohon lapisan
          return (
            <li key={label} {...stylex.props(s.li)}>
              <button
                type="button"
                aria-current={on ? 'page' : undefined}
                disabled={off}
                onClick={() => setTab(on && t !== null ? null : t)}
                {...stylex.props(s.tab, text.micro, fw.title, on ? s.tabOn : s.tabOff)}
              >
                <span {...stylex.props(s.pill, on && s.pillOn)}>
                  <Ic aria-hidden="true" {...stylex.props(s.ic)} />
                </span>
                <span>{label}</span>
                {t === 'properti' && nSel > 0 && (
                  <span {...stylex.props(s.badge, text.micro, s.badgeLead)} aria-label={`${nSel} terpilih`}>{nSel}</span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

const FADE = 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke'
const s = stylex.create({
  nav: { position: 'relative', zIndex: 7, flex: 'none', borderTopWidth: 1, borderTopStyle: 'solid', borderColor: c.border, backgroundColor: c.bg, paddingBottom: 'env(safe-area-inset-bottom)' },
  list: { display: 'grid', height: '3.5rem', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' },
  li: { display: 'flex' },
  tab: {
    position: 'relative', display: 'flex', flex: 1, cursor: { default: 'pointer', ':disabled': 'default' }, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.125rem',
    opacity: { default: null, ':disabled': 0.4 },
    transitionProperty: FADE, transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
    userSelect: 'none', WebkitTapHighlightColor: 'transparent',
    outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineOffset: { default: null, ':focus-visible': -4 }, outlineColor: { default: null, ':focus-visible': c.accent },
  },
  tabOn: { color: c.accent },
  tabOff: { color: { default: c.muted, ':active': c.fg } },
  pill: { display: 'grid', height: '1.75rem', width: '3.5rem', placeItems: 'center', borderRadius: 2147483647, transitionProperty: FADE, transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
  pillOn: { backgroundColor: c.surfaceAccent },
  ic: { width: '1.25rem', height: '1.25rem' },
  badge: { position: 'absolute', top: '0.375rem', left: 'calc(50% + 10px)', minWidth: '1rem', borderRadius: 2147483647, backgroundColor: c.accentFill, paddingInline: '0.25rem', textAlign: 'center', color: c.onFill, fontVariantNumeric: 'tabular-nums' },
  badgeLead: { lineHeight: '1rem' },
})

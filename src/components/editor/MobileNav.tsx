import { useEditor } from '../../editorStore'
import { Layers, MoreHorizontal, PencilRuler, SlidersHorizontal, type Icon } from '../../icons'
import { useMobileEdit, type MobileTab } from './mobileTab'
import { cn } from '../../ui/cn'

const ITEMS: { tab: MobileTab; label: string; icon: Icon }[] = [
  { tab: null, label: 'Alat', icon: PencilRuler },
  { tab: 'lapisan', label: 'Lapisan', icon: Layers },
  { tab: 'properti', label: 'Properti', icon: SlidersHorizontal },
  { tab: 'lainnya', label: 'Lainnya', icon: MoreHorizontal },
]

// Navbar bawah mode edit di ponsel: selalu terlihat, di atas safe area. Tab aktif = kapsul 56x32 isi nav-ind, teks utama.
// Ketuk tab aktif (selain Alat) = tutup lembar.
export default function MobileNav() {
  const tab = useMobileEdit((s) => s.tab), setTab = useMobileEdit((s) => s.setTab)
  const rooms = useEditor((s) => s.mode !== 'building')
  const nSel = useEditor((s) => s.selectedIds.length)
  return (
    <nav aria-label="Navigasi editor" className="relative z-dock flex-none border-t border-line bg-canvas" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <ul className="grid h-16 grid-cols-4 px-2">
        {ITEMS.map(({ tab: t, label, icon: Ic }) => {
          const on = tab === t
          const off = t === 'lapisan' && !rooms // mode gedung tidak punya pohon lapisan
          return (
            <li key={label} className="flex">
              <button
                type="button"
                aria-current={on ? 'page' : undefined}
                disabled={off}
                onClick={() => setTab(on && t !== null ? null : t)}
                style={{ WebkitTapHighlightColor: 'transparent' }}
                className={cn('relative flex flex-1 cursor-pointer flex-col items-center justify-center gap-1 select-none text-caption font-emphasis disabled:cursor-default disabled:opacity-40 transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-interactive', on ? 'text-fg' : 'text-fg-subtle active:text-fg')}
              >
                <span className={cn('grid h-8 w-14 place-items-center rounded-pill transition-colors duration-fast ease-out', on && 'bg-surface-active')}>
                  <Ic aria-hidden="true" className="w-5 h-5 shrink-0" />
                </span>
                <span>{label}</span>
                {t === 'properti' && nSel > 0 && (
                  <span className="absolute top-1 h-4 min-w-4 rounded-pill bg-action px-1 text-center text-on-action tabular-nums slashed-zero text-caption leading-4 ring-2 ring-canvas" style={{ left: 'calc(50% + 12px)' }} aria-label={`${nSel} terpilih`}>{nSel}</span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

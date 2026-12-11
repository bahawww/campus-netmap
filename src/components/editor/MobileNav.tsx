import { useEditor } from '../../editorStore'
import { Layers, MoreHorizontal, PencilRuler, SlidersHorizontal, type Icon } from '../../icons'
import { cx } from '../../ui'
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
    <nav aria-label="Navigasi editor" className="relative z-7 flex-none border-t border-(--color-border) bg-(--color-bg) pb-[env(safe-area-inset-bottom)]">
      <ul className="grid h-14 grid-cols-4">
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
                className={cx(
                  'relative flex flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-micro font-title transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) select-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-(--color-accent) disabled:cursor-default disabled:opacity-40',
                  on ? 'text-(--color-accent)' : 'text-(--color-muted) active:text-(--color-fg)',
                )}
              >
                <span className={cx('grid h-7 w-14 place-items-center rounded-full transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out)', on && 'bg-(--color-surface-accent)')}>
                  <Ic aria-hidden="true" className="size-5" />
                </span>
                <span>{label}</span>
                {t === 'properti' && nSel > 0 && (
                  <span className="absolute top-1.5 left-[calc(50%+10px)] min-w-4 rounded-full bg-(--color-accent-fill) px-1 text-center text-micro leading-4 text-(--color-on-fill) tabular-nums" aria-label={`${nSel} terpilih`}>{nSel}</span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

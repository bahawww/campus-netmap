// Navbar bawah ponsel (di bawah lg) dan sub-menu untuk rute gabungan. Di desktop keduanya disembunyikan; sidebar tetap jadi navigasi.
import { Gauge, LayoutGrid, Map as MapIcon, Server, TriangleAlert, type Icon } from '../icons'
import { useAlarms, isOpen } from '../alarms'
import { onLinkClick, useRoute } from '../router'
import { cx } from '../ui'

export const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`))

// `on`: awalan rute yang menyalakan item (Alarm juga untuk Anomali AI, Pemantauan juga untuk Laporan)
const ITEMS: { href: string; label: string; icon: Icon; on: readonly string[] }[] = [
  { href: '/', label: 'Ringkasan', icon: LayoutGrid, on: ['/'] },
  { href: '/alarm', label: 'Alarm', icon: TriangleAlert, on: ['/alarm', '/anomali'] },
  { href: '/digital-twin', label: 'Digital twin', icon: MapIcon, on: ['/digital-twin'] },
  { href: '/perangkat', label: 'Perangkat', icon: Server, on: ['/perangkat'] },
  { href: '/pemantauan', label: 'Pemantauan', icon: Gauge, on: ['/pemantauan', '/laporan'] },
]

// Rute yang digabung di satu item navbar: sub-menu kecil menggantikan sidebar di ponsel
const SUB_GROUPS: readonly { href: string; label: string }[][] = [
  [{ href: '/alarm', label: 'Alarm' }, { href: '/anomali', label: 'Anomali AI' }],
  [{ href: '/pemantauan', label: 'Pemantauan' }, { href: '/laporan', label: 'Laporan' }],
]
export const subGroupFor = (path: string) => SUB_GROUPS.find((g) => g.some((i) => isActive(path, i.href)))

export function BottomNav() {
  const path = useRoute((s) => s.path)
  const openAlarms = useAlarms((s) => s.active.filter(isOpen).length)
  return (
    <nav aria-label="Navigasi utama ponsel" className="relative z-7 flex-none border-t border-(--color-border) bg-(--color-bg) pb-[env(safe-area-inset-bottom)] lg:hidden">
      {/* Layar pendek (ponsel miring): ringkas tanpa label, sama dengan predikat max-height:500px editor */}
      <ul className="grid h-14 grid-cols-5 [@media(max-height:500px)]:h-11">
        {ITEMS.map(({ href, label, icon: Ic, on }) => {
          const active = on.some((p) => isActive(path, p))
          const n = href === '/alarm' ? openAlarms : 0
          const center = href === '/digital-twin'
          return (
            <li key={href} className="flex">
              <a
                href={href}
                onClick={(e) => onLinkClick(e)}
                aria-current={active ? 'page' : undefined}
                aria-label={n > 0 ? `${label}, ${n} terbuka` : undefined}
                className={cx(
                  'group relative flex flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-micro font-title transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) select-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-(--color-accent)',
                  active ? 'text-(--color-accent)' : 'text-(--color-muted) active:text-(--color-fg)',
                )}
              >
                {center ? (
                  // Digital twin: tombol bulat aksen yang naik dari navbar, cincin warna latar memisahkannya dari garis atas
                  <span className={cx('-mt-6 grid size-13 place-items-center rounded-full bg-(--color-accent-fill) text-(--color-on-fill) shadow-float ring-4 ring-(--color-bg) transition-transform duration-(--motion-dur-fast) ease-(--motion-ease-out) group-active:scale-95 [@media(max-height:500px)]:-mt-3 [@media(max-height:500px)]:size-10')}>
                    <Ic aria-hidden="true" className="size-6 [@media(max-height:500px)]:size-5" />
                  </span>
                ) : (
                  <span className={cx('grid h-7 w-14 place-items-center rounded-full transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out)', active && 'bg-(--color-surface-accent)')}>
                    <Ic aria-hidden="true" className="size-5" />
                  </span>
                )}
                <span className="[@media(max-height:500px)]:sr-only">{label}</span>
                {n > 0 && (
                  <span aria-hidden="true" className="absolute top-1.5 left-[calc(50%+10px)] min-w-4 rounded-full bg-(--color-error-fill) px-1 text-center text-micro leading-4 text-(--color-on-fill) tabular-nums">{n > 99 ? '99+' : n}</span>
                )}
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

// Pilihan Alarm | Anomali AI dan Pemantauan | Laporan. Di luar rute gabungan tidak ada yang dirender.
// inset: halaman bleed tanpa padding, jadi sub-menu memberi jarak sendiri; halaman biasa sudah ber-padding
export function SubSwitch({ inset }: { inset: boolean }) {
  const path = useRoute((s) => s.path)
  const group = subGroupFor(path)
  if (!group) return null
  return (
    <nav aria-label="Sub-menu" className={cx(inset ? 'px-4 pt-3 pb-1' : 'pb-4', 'lg:hidden')}>
      <div className="inline-flex rounded-full border border-(--color-border) bg-(--color-surface) p-0.5">
        {group.map((item) => {
          const active = isActive(path, item.href)
          return (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => onLinkClick(e)}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'inline-flex h-8 items-center rounded-full px-3 text-caption font-title transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) pointer-coarse:h-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent)',
                active ? 'bg-(--color-bg) text-(--color-fg) shadow-sm' : 'text-(--color-muted) hover:text-(--color-fg)',
              )}
            >
              {item.label}
            </a>
          )
        })}
      </div>
    </nav>
  )
}

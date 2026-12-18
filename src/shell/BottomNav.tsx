// Navbar bawah ponsel (di bawah lg) dan sub-menu untuk rute gabungan. Di desktop keduanya disembunyikan; sidebar tetap jadi navigasi.
import { Gauge, LayoutGrid, Map as MapIcon, Server, type Icon } from '../icons'
import { isOpen, useAlarms } from '../alarms'
import { onLinkClick, useRoute } from '../router'
import { cn } from '../ui/cn'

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

// Sistem desain 04: garis atas 1 px, empat tab sama lebar, kapsul aktif 56 x 32 (--nav) di belakang ikon 20, label di bawah ikon.
// Tab aktif berteks utama, tab lain abu tersier. Titik merah di Ringkasan saat ada alarm terbuka (Alarm sendiri masuk lewat lonceng dan avatar).
export function BottomNav() {
  const path = useRoute((s) => s.path)
  const openAlarms = useAlarms((s) => s.active.filter(isOpen).length)
  return (
    <nav aria-label="Navigasi utama ponsel" data-vt-bottomnav style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} className="nm-material relative z-7 flex-none border-t border-hairline lg:hidden">
      {/* Layar pendek (ponsel miring): ringkas tanpa label, sama dengan predikat max-height:500px editor */}
      <ul className="m-0 grid h-16 list-none grid-cols-4 px-2 py-0 short:h-14">
        {ITEMS.map(({ href, label, icon: Ic, on }) => {
          const active = on.some((p) => isActive(path, p))
          const pip = href === '/' && openAlarms > 0
          return (
            <li key={href} className="flex">
              <a
                href={href}
                onClick={(e) => onLinkClick(e)}
                aria-current={active ? 'page' : undefined}
                aria-label={pip ? `${label}, ${openAlarms} alarm terbuka` : undefined}
                style={{ WebkitTapHighlightColor: 'transparent' }}
                className={cn('relative flex min-h-12 min-w-0 flex-1 cursor-pointer flex-col items-center justify-start gap-1 pt-2 text-hint font-title no-underline transition-colors duration-150 select-none ease-out focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent motion-reduce:transition-none short:justify-center short:pt-0', active ? 'text-fg' : 'text-text-tertiary active:text-fg')}
              >
                <span className={cn('relative grid h-8 w-14 flex-none place-items-center rounded-pill bg-transparent transition-colors duration-150 ease-out motion-reduce:transition-none', active && 'nm-nav-ind')}>
                  <Ic aria-hidden="true" className="size-5" />
                  {pip && <span aria-hidden="true" className="absolute top-1 right-4 size-2 rounded-full bg-error-dot ring-2 ring-bar" />}
                </span>
                <span className="max-w-full text-center whitespace-nowrap short:sr-only">{label}</span>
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
    <nav aria-label="Sub-menu" className="lg:hidden">
      <div className="grid w-full auto-cols-fr grid-flow-col rounded-pill bg-fill-tertiary p-0.5">
        {group.map((item) => {
          const active = isActive(path, item.href)
          return (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => onLinkClick(e, { transition: false })}
              aria-current={active ? 'page' : undefined}
              className={cn('nm-hit flex h-9 coarse:min-h-11 max-lg:coarse:min-h-0 items-center justify-center rounded-pill px-3 text-secondary font-title no-underline transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta', active ? 'bg-seg-thumb text-fg shadow-1' : 'text-muted hover:text-fg')}
            >
              {item.label}
            </a>
          )
        })}
      </div>
    </nav>
  )
}

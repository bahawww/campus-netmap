// Navbar bawah ponsel (di bawah lg) dan sub-menu untuk rute gabungan. Di desktop keduanya disembunyikan; sidebar tetap jadi navigasi.
import { useLayoutEffect, useRef } from 'react'
import { Gauge, LayoutGrid, Map as MapIcon, Server, type Icon } from '../icons'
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

// Sistem desain 04 (.tabs/.tab): garis atas 1 px, empat tab sama lebar, kapsul aktif 56 x 32 (--nav) di belakang ikon 20, label 12 medium (aturan repo: label navbar >= 12, mobileSpec)
// di bawah ikon. Tab aktif berteks utama, tab lain abu tersier. Tanpa titik alarm di tab (mockup): alarm terbuka dibaca dari titik lonceng
// dan hitungan Alarm di lembar avatar.
export function BottomNav() {
  const path = useRoute((s) => s.path)
  const listRef = useRef<HTMLUListElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const list = listRef.current
    const pill = pillRef.current
    if (!list || !pill) return
    let raf = 0
    const place = (instant = false) => {
      raf = 0
      const activeSlot = list.querySelector<HTMLElement>('[aria-current="page"] [data-nav-slot]')
      const listRect = list.getBoundingClientRect()
      const slotRect = activeSlot?.getBoundingClientRect()
      if (!activeSlot || !slotRect || !listRect.width || !slotRect.width) {
        pill.style.opacity = '0'
        delete list.dataset.navGlideReady
        delete pill.dataset.glideAnim
        return
      }
      if (instant) delete pill.dataset.glideAnim
      pill.style.width = `${slotRect.width}px`
      pill.style.height = `${slotRect.height}px`
      pill.style.transform = `translate3d(${slotRect.left - listRect.left}px, ${slotRect.top - listRect.top}px, 0)`
      pill.style.opacity = '1'
      if (list.dataset.navGlideReady === undefined) {
        list.dataset.navGlideReady = ''
        raf = requestAnimationFrame(() => {
          raf = 0
          pill.dataset.glideAnim = ''
        })
      } else if (instant) {
        raf = requestAnimationFrame(() => {
          raf = 0
          pill.dataset.glideAnim = ''
        })
      }
    }
    place()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => place(true)) : null
    ro?.observe(list)
    return () => {
      ro?.disconnect()
      if (raf) cancelAnimationFrame(raf)
    }
  }, [path])

  return (
    <nav aria-label="Navigasi utama ponsel" data-vt-bottomnav style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} className="nm-material relative z-7 flex-none border-t border-line lg:hidden">
      {/* Layar pendek (ponsel miring): ringkas tanpa label, sama dengan predikat max-height:500px editor */}
      <ul ref={listRef} className="relative isolate m-0 grid h-16 list-none grid-cols-4 px-2 py-0 short:h-14">
        <span aria-hidden="true" data-nav-pill="" ref={pillRef} className="ui-nav-pill pointer-events-none absolute top-0 left-0 -z-10 h-8 w-14 rounded-pill bg-surface-active opacity-0" />
        {ITEMS.map(({ href, label, icon: Ic, on }) => {
          const active = on.some((p) => isActive(path, p))
          return (
            <li key={href} className="flex">
              <a
                href={href}
                onClick={(e) => onLinkClick(e)}
                aria-current={active ? 'page' : undefined}
                style={{ WebkitTapHighlightColor: 'transparent' }}
                className={cn('relative flex min-h-12 min-w-0 flex-1 cursor-pointer flex-col items-center justify-start gap-1 pt-2 text-caption font-emphasis no-underline ctl-motion select-none active:scale-95 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-interactive short:justify-center short:pt-0', active ? 'text-fg' : 'text-fg-subtle active:text-fg')}
              >
                <span data-nav-slot="" className={cn('relative grid h-8 w-14 flex-none place-items-center rounded-pill bg-transparent transition-colors duration-150 ease-out motion-reduce:transition-none', active && 'nm-nav-ind')}>
                  <Ic aria-hidden="true" className="size-5" />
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
  const rootRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const root = rootRef.current
    const pill = pillRef.current
    if (!root || !pill) return
    let raf = 0
    const place = (instant = false) => {
      raf = 0
      const sel = root.querySelector<HTMLElement>('[aria-current="page"]')
      const layerRect = pill.getBoundingClientRect()
      const selRect = sel?.getBoundingClientRect()
      if (!sel || !selRect || !layerRect.width || !selRect.width) {
        pill.style.opacity = '0'
        delete root.dataset.subReady
        delete pill.dataset.glideAnim
        return
      }
      if (instant) delete pill.dataset.glideAnim
      const left = Math.max(0, selRect.left - layerRect.left)
      const right = Math.max(0, layerRect.right - selRect.right)
      pill.style.clipPath = `inset(0px ${right}px 0px ${left}px round var(--radius-pill))`
      pill.style.opacity = '1'
      if (root.dataset.subReady === undefined) {
        root.dataset.subReady = ''
        raf = requestAnimationFrame(() => {
          raf = 0
          pill.dataset.glideAnim = ''
        })
      } else if (instant) {
        raf = requestAnimationFrame(() => {
          raf = 0
          pill.dataset.glideAnim = ''
        })
      }
    }
    place()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => place(true)) : null
    ro?.observe(root)
    return () => {
      ro?.disconnect()
      if (raf) cancelAnimationFrame(raf)
    }
  }, [path, group])

  if (!group) return null
  return (
    <nav aria-label="Sub-menu" className="lg:hidden">
      <div ref={rootRef} className="relative isolate grid w-full auto-cols-fr grid-flow-col rounded-pill bg-surface-hover p-1">
        <span aria-hidden="true" data-sub-pill="" ref={pillRef} className="ui-glide-pill pointer-events-none absolute inset-1 -z-10 rounded-pill bg-control-thumb opacity-0" />
        {group.map((item) => {
          const active = isActive(path, item.href)
          return (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => onLinkClick(e, { transition: false })}
              aria-current={active ? 'page' : undefined}
              className={cn('nm-hit flex h-9 coarse:min-h-11 max-lg:coarse:min-h-0 items-center justify-center rounded-pill px-3 text-body font-emphasis no-underline transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action', active ? 'bg-control-thumb text-on-action shadow-none' : 'text-fg-muted hover:text-fg')}
            >
              {item.label}
            </a>
          )
        })}
      </div>
    </nav>
  )
}

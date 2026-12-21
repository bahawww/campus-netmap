// Navbar bawah ponsel (di bawah lg) dan sub-menu untuk rute gabungan. Di desktop keduanya disembunyikan; sidebar tetap jadi navigasi.
import { useEffect, useLayoutEffect, useRef } from 'react'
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
  const rafRef = useRef(0)
  const placeRef = useRef<(instant?: boolean) => void>(() => {})

  placeRef.current = (instant = false) => {
    const list = listRef.current
    const pill = pillRef.current
    if (!list || !pill) return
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
    if (list.dataset.navGlideReady === undefined || instant) {
      list.dataset.navGlideReady = ''
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0
        pill.dataset.glideAnim = ''
      })
    }
  }

  useLayoutEffect(() => {
    placeRef.current(false)
  }, [path])

  useEffect(() => {
    const list = listRef.current
    if (!list || typeof ResizeObserver !== 'function') return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current) }
    let lastW = list.getBoundingClientRect().width
    let lastH = list.getBoundingClientRect().height
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      const w = r ? r.width : list.getBoundingClientRect().width
      const h = r ? r.height : list.getBoundingClientRect().height
      if (Math.abs(w - lastW) < 0.5 && Math.abs(h - lastH) < 0.5) return
      lastW = w
      lastH = h
      placeRef.current(true)
    })
    ro.observe(list)
    return () => {
      ro.disconnect()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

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
                className={cn('relative flex min-h-12 min-w-0 flex-1 cursor-pointer flex-col items-center justify-start gap-1 pt-2 text-caption font-emphasis no-underline ctl-motion duration-base select-none active:scale-95 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-interactive short:justify-center short:pt-0', active ? 'text-fg' : 'text-fg-subtle active:text-fg')}
              >
                <span data-nav-slot="" className={cn('relative grid h-8 w-14 flex-none place-items-center rounded-pill bg-transparent transition-colors duration-base ease-out motion-reduce:transition-none', active && 'nm-nav-ind')}>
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

let lastSubClip: { key: string; clip: string; at: number } | null = null

// Pilihan Pemantauan | Laporan. Di luar rute gabungan tidak ada yang dirender. Halaman memasangnya tepat di bawah PageHeader (hanya di bawah lg).
export function SubSwitch() {
  const path = useRoute((s) => s.path)
  const group = subGroupFor(path)
  const groupKey = group ? group.map((g) => g.href).join('|') : ''
  const rootRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const rafRef = useRef(0)
  const raf2Ref = useRef(0)
  const placeRef = useRef<(instant?: boolean) => void>(() => {})

  placeRef.current = (instant = false) => {
    const root = rootRef.current
    const pill = pillRef.current
    if (!root || !pill || !groupKey) return
    const sel = root.querySelector<HTMLElement>('[aria-current="page"]')
    const layerRect = pill.getBoundingClientRect()
    const selRect = sel?.getBoundingClientRect()
    if (!sel || !selRect || !layerRect.width || !selRect.width) {
      pill.style.opacity = '0'
      delete root.dataset.subReady
      delete pill.dataset.glideAnim
      return
    }
    const left = Math.max(0, selRect.left - layerRect.left)
    const right = Math.max(0, layerRect.right - selRect.right)
    const nextClip = `inset(0px ${right}px 0px ${left}px round var(--radius-pill))`
    const firstMount = root.dataset.subReady === undefined
    const prev = firstMount && !instant && lastSubClip && lastSubClip.key === groupKey && lastSubClip.clip !== nextClip && Date.now() - lastSubClip.at < 1200 ? lastSubClip : null
    lastSubClip = { key: groupKey, clip: nextClip, at: Date.now() }

    if (prev) {
      delete pill.dataset.glideAnim
      pill.style.clipPath = prev.clip
      pill.style.opacity = '1'
      root.dataset.subReady = ''
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      if (raf2Ref.current) cancelAnimationFrame(raf2Ref.current)
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0
        pill.dataset.glideAnim = ''
        raf2Ref.current = requestAnimationFrame(() => {
          raf2Ref.current = 0
          pill.style.clipPath = nextClip
        })
      })
      return
    }

    if (instant) delete pill.dataset.glideAnim
    pill.style.clipPath = nextClip
    pill.style.opacity = '1'
    if (firstMount || instant) {
      root.dataset.subReady = ''
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0
        pill.dataset.glideAnim = ''
      })
    }
  }

  useLayoutEffect(() => {
    placeRef.current(false)
  }, [path, groupKey])

  useEffect(() => {
    const root = rootRef.current
    if (!root || typeof ResizeObserver !== 'function') {
      return () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current)
        if (raf2Ref.current) cancelAnimationFrame(raf2Ref.current)
      }
    }
    let lastW = root.getBoundingClientRect().width
    let lastH = root.getBoundingClientRect().height
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      const w = r ? r.width : root.getBoundingClientRect().width
      const h = r ? r.height : root.getBoundingClientRect().height
      if (Math.abs(w - lastW) < 0.5 && Math.abs(h - lastH) < 0.5) return
      lastW = w
      lastH = h
      placeRef.current(true)
    })
    ro.observe(root)
    return () => {
      ro.disconnect()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      if (raf2Ref.current) cancelAnimationFrame(raf2Ref.current)
    }
  }, [groupKey])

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
              className={cn('nm-hit flex h-9 coarse:min-h-11 max-lg:coarse:min-h-0 items-center justify-center rounded-pill px-3 text-body font-emphasis no-underline transition-colors duration-base ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action', active ? 'bg-control-thumb text-on-action shadow-none' : 'text-fg-muted hover:text-fg')}
            >
              {item.label}
            </a>
          )
        })}
      </div>
    </nav>
  )
}

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode, type Ref } from 'react'
import { Button, Kbd, Skeleton } from '../ui'
import { ArrowLeft, ChevronRight } from '../icons'
import { durations, easings, prefersReducedMotion } from '../formwork/motionTokens'
import { onLinkClick } from '../router'
import * as stylex from '@stylexjs/stylex'
import { EmptyFigure, type FigureName } from './EmptyFigure'
import { cn } from '../ui/cn'
import './SplitPane.css'

// Panel terbelah gaya Linear/Mail: daftar di kiri (gulir sendiri), detail di kanan. Di bawah lg keduanya jadi dua tampilan
// bergantian (showDetail) dengan tombol kembali. Posisi gulir daftar dijaga saat detail menutupnya.
// band: pita halaman di atas kedua kolom (PageHeader density="compact" + tab), dipisah garis rambut.
// Pita, kepala daftar, dan isi baris berbagi satu inset kiri (--split-x, tokens.css), jadi h1, label daftar, dan lead baris segaris;
// inset dan padding atas pita sama dengan talang konten Shell, jadi h1 duduk di x/y yang sama dengan halaman bukan terbelah.
export function SplitPane({
  listLabel,
  detailLabel,
  listHeader,
  list,
  detail,
  detailRef,
  detailKey,
  showDetail,
  onBack,
  backLabel,
  band,
  listKey,
}: {
  listLabel: string
  detailLabel: string
  listHeader: ReactNode
  list: ReactNode
  detail: ReactNode
  detailRef: Ref<HTMLElement> & { current: HTMLElement | null }
  detailKey: string // berganti saat seleksi berganti: gulir detail kembali ke atas
  showDetail: boolean // layar sempit: tampilkan detail, sembunyikan daftar
  onBack: () => void
  backLabel: string
  band?: ReactNode
  listKey?: string // berganti saat saringan/urutan berganti: daftar digulir kembali ke atas supaya hasil pertama terlihat
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const glideRef = useRef<HTMLDivElement>(null)
  const saved = useRef(0)
  const firstKey = useRef(true)

  // Elemen display:none kehilangan scrollTop; simpan saat daftar terlihat, pulihkan saat daftar kembali
  useLayoutEffect(() => {
    if (!showDetail && scrollRef.current) scrollRef.current.scrollTop = saved.current
  }, [showDetail])
  useLayoutEffect(() => { detailRef.current?.scrollTo(0, 0) }, [detailKey, detailRef])
  const prevListKey = useRef(listKey)
  useLayoutEffect(() => {
    if (prevListKey.current === listKey) return
    prevListKey.current = listKey
    saved.current = 0
    scrollRef.current?.scrollTo(0, 0)
  }, [listKey])

  // M5 detail-enter: isi detail memudar masuk saat seleksi berganti. Hanya opacity (detail bisa memuat peta), tanpa remount.
  useEffect(() => {
    if (firstKey.current) { firstKey.current = false; return }
    const el = detailRef.current
    if (!el || prefersReducedMotion() || typeof el.animate !== 'function') return
    const a = el.animate({ opacity: [0, 1] }, { duration: parseInt(durations.swap), easing: easings.out })
    return () => a.cancel()
  }, [detailKey, detailRef])

  // M2 split-glide: satu lapisan sorotan meluncur ke baris terpilih lewat clip-path (tanpa tween tinggi).
  // Diukur ulang saat seleksi, ukuran, atau isi daftar berubah. Posisi pertama tanpa luncuran.
  useLayoutEffect(() => {
    const box = listRef.current
    const layer = glideRef.current
    if (!box || !layer) return
    let raf = 0
    const place = () => {
      raf = 0
      const sel = box.querySelector<HTMLElement>('[role=option][aria-selected=true]')
      if (!sel || sel.offsetParent === null) {
        layer.style.opacity = '0'
        delete box.dataset.glideReady
        delete layer.dataset.glideAnim
        return
      }
      const b = box.getBoundingClientRect()
      const rect = sel.getBoundingClientRect()
      const top = rect.top - b.top
      layer.style.clipPath = `inset(${top}px 0.5rem ${Math.max(0, b.height - top - rect.height)}px 0.5rem round var(--radius-ctl))`
      layer.style.opacity = '1'
      if (box.dataset.glideReady === undefined) {
        box.dataset.glideReady = ''
        requestAnimationFrame(() => { layer.dataset.glideAnim = '' })
      }
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(place) }
    place()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
    ro?.observe(box)
    const mo = typeof MutationObserver === 'function' ? new MutationObserver(schedule) : null
    mo?.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-selected'] })
    return () => { ro?.disconnect(); mo?.disconnect(); if (raf) cancelAnimationFrame(raf) }
  }, [detailKey, showDetail])

  return (
    // M3: di bawah lg (ponsel, tablet) tidak ada scroll bersarang: daftar dan detail ikut scroll halaman.
    // Mulai lg baru dua kolom dengan scroll masing-masing.
    <div data-split className="flex min-h-0 w-full min-w-0 flex-col bg-split print:block print:h-auto lg:h-full">
      {band && <SplitBand hideNarrow={showDetail}>{band}</SplitBand>}
      <div className="flex min-w-0 flex-1 print:block lg:min-h-0">
        {/* Lebar daftar = 22rem/24rem isi + 2 x 0,75rem: inset 2rem (sm+) tidak memotong meta baris yang muat di inset 1,25rem */}
        <section
          aria-label={listLabel}
          className={cn('flex min-h-0 min-w-0 flex-1 flex-col print:hidden lg:w-94 lg:flex-none lg:rule-r xl:w-102', showDetail && 'max-lg:hidden')}
        >
          <div className="flex shrink-0 flex-col gap-2 px-split py-3 rule-b">{listHeader}</div>
          <div
            ref={scrollRef}
            onScroll={(e) => { if (!showDetail) saved.current = e.currentTarget.scrollTop }}
            className="relative lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain"
          >
            {/* Lapisan luncur membentang setinggi daftar (wadah relatif), di bawah baris (z negatif dalam konteks z-0) */}
            <div ref={listRef} className="relative z-0">
              <div
                ref={glideRef}
                aria-hidden="true"
                className="nm-split-glide pointer-events-none absolute inset-0 -z-10 bg-surface-accent opacity-0 print:hidden"
              />
              {list}
            </div>
            {/* M2: ruang di bawah daftar setinggi tombol bulat bar bawah yang naik, supaya baris terakhir tidak tertutup */}
            <div aria-hidden="true" className="h-8 lg:hidden print:hidden" />
          </div>
        </section>
        <section
          ref={detailRef}
          tabIndex={-1}
          aria-label={detailLabel}
          className={cn('relative min-w-0 flex-1 lg:overscroll-contain lg:min-h-0 lg:overflow-y-auto focus:outline-none print:overflow-y-visible print:overflow-x-visible', !showDetail && 'max-lg:hidden print:block')}
        >
          <div className="sticky top-0 z-10 bg-split p-2 rule-b lg:hidden print:hidden">
            <Button label={backLabel} variant="ghost" size="md" icon={<ArrowLeft aria-hidden="true" size={16} />} onClick={onBack} />
          </div>
          {detail}
          <div aria-hidden="true" className="h-8 lg:hidden print:hidden" />
        </section>
      </div>
    </div>
  )
}

// Pita halaman panel terbelah. Diekspor terpisah untuk halaman yang tabnya berganti antara tampilan terbelah dan bukan
// (Alarm, Akses): pita dipasang di luar SplitPane supaya TabList tidak remount dan garis tabnya tetap meluncur.
// Tab di dalam pita duduk rata di garis rambut bawahnya (pb-0) dan ditarik sebesar padding tab (--spacing-3 Astryx, bisa
// dirapatkan lokal di TabList) supaya teks tab pertama segaris dengan h1. hideNarrow: di bawah lg dengan detail terbuka, pita disembunyikan.
export function SplitBand({ hideNarrow, children }: { hideNarrow?: boolean; children: ReactNode }) {
  return (
    <div className={cn('nm-band-tabs flex shrink-0 flex-col gap-3 bg-split px-split pt-4 sm:pt-6 rule-b print:border-b-0', hideNarrow && 'max-lg:hidden')}>
      {children}
    </div>
  )
}

// Detail kosong (D10): figur, judul, deskripsi, dan petunjuk tombol, titik tengah di sekitar 40% tinggi panel.
export function SplitEmpty({ figure, label, title, description }: { figure: FigureName; label: string; title: string; description?: ReactNode }) {
  return (
    <div className="grid min-h-full px-6 py-8" style={{ gridTemplateRows: '2fr auto 3fr' }}>
      <div className="row-start-2 flex flex-col items-center gap-3 text-center">
        <EmptyFigure name={figure} label={label} page surface="var(--color-bg)" />
        <p className="text-title font-title text-fg">{title}</p>
        {description && <p className="max-w-96 text-body text-muted">{description}</p>}
        <p className="flex items-center gap-2 text-caption text-muted">
          <Kbd keys="j" /> <Kbd keys="k" /> atau panah untuk berpindah
        </p>
      </div>
    </div>
  )
}

// Baris daftar: tautan sungguhan (bisa dibuka di tab baru) berperan option. Tabindex berjalan (roving) dari useSplitNav;
// content-visibility membuat daftar panjang (500 alarm) murah tanpa virtualisasi, dan fokus/gulir tetap bekerja.
// tree: anak di bawah induk (mis. alarm terdampak), siku garis rambut di indentasi 20px. Lead baris = titik 8px rata kiri.
export function SplitOption({ id, href, selected, tabbable, pending, tree, twoLine, lead, children, className, xstyle }: {
  id: string
  href: string
  selected: boolean
  tabbable: boolean
  pending?: string // status op tertunda (data-pending): garis putus = belum dikonfirmasi server
  tree?: 'mid' | 'last'
  lead?: string // lebar elemen lead (ikon/titik/avatar + jarak) sebelum teks judul: pemisah baris mulai di tepi teks, bukan tepi lead
  twoLine?: boolean // judul + meta: baris ponsel min 72 (satu baris min 56)
  children: ReactNode
  className?: string
  xstyle?: stylex.StyleXStyles // transisi Fase 4: hapus xstyle
}) {
  const sx = stylex.props(xstyle)
  return (
    <a
      data-id={id}
      data-pending={pending}
      href={href}
      role="option"
      aria-selected={selected}
      tabIndex={tabbable ? 0 : -1}
      style={{ ...(lead ? ({ '--row-lead': lead } as CSSProperties) : null), ...sx.style }}
      onClick={(e) => onLinkClick(e)}
      className={cn(
        'nm-split-option relative block min-h-11 mx-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
        twoLine ? 'max-lg:min-h-18' : 'max-lg:min-h-14',
        // Pilihan ala iOS: pil bersudut kontrol; sudut hanya pada baris terpilih (garis pemisah baris biasa tetap lurus)
        selected ? 'rounded-ctl bg-surface-accent' : 'hover:bg-fill-tertiary',
        tree && (tree === 'mid' ? 'tree-mid' : 'tree-last'),
        tree && 'nm-split-tree',
        className,
        sx.className,
      )}
    >
      {children}
      {/* Layar sempit: baris membuka halaman detail, jadi diberi chevron seperti daftar iOS (Akun) */}
      <ChevronRight aria-hidden="true" size={20} className="shrink-0 pointer-events-none absolute end-2 top-1/2 block -translate-y-1/2 text-muted lg:hidden" />
    </a>
  )
}

export function ListSkeleton({ rows = 8, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 px-split py-3 rule-b">
          <Skeleton width="67%" height={16} />
          <Skeleton width="50%" height={14} />
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  )
}


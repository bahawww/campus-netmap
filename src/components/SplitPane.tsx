import { useEffect, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Kbd } from '@astryxdesign/core/Kbd'
import { ArrowLeft } from '../icons'
import { durations, easings, prefersReducedMotion } from '../formwork/motionTokens'
import { onLinkClick } from '../router'
import { cx } from '../ui'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { EmptyFigure, type FigureName } from './EmptyFigure'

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
      const r = sel.getBoundingClientRect()
      const top = r.top - b.top
      layer.style.clipPath = `inset(${top}px 0 ${Math.max(0, b.height - top - r.height)}px 0)`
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
    <div data-split className="flex min-h-0 w-full min-w-0 flex-col bg-(--color-bg) lg:h-full print:block print:h-auto">
      {band && <SplitBand hideNarrow={showDetail}>{band}</SplitBand>}
      <div className="flex min-w-0 flex-1 lg:min-h-0 print:block">
        {/* Lebar daftar = 22rem/24rem isi + 2 x 0,75rem: inset 2rem (sm+) tidak memotong meta baris yang muat di inset 1,25rem */}
        <section
          aria-label={listLabel}
          className={cx(
            'flex min-h-0 min-w-0 flex-1 flex-col lg:w-94 lg:flex-none lg:rule-r xl:w-102',
            showDetail && 'max-lg:hidden',
            'print:hidden',
          )}
        >
          <div className="flex shrink-0 flex-col gap-2 rule-b px-(--split-x) py-3">{listHeader}</div>
          <div
            ref={scrollRef}
            onScroll={(e) => { if (!showDetail) saved.current = e.currentTarget.scrollTop }}
            className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain"
          >
            {/* Lapisan luncur membentang setinggi daftar (wadah relatif), di bawah baris (z negatif dalam konteks z-0) */}
            <div ref={listRef} className="relative z-0">
              <div
                ref={glideRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10 border-l-3 border-l-(--color-accent) bg-(--color-surface-accent) opacity-0 data-glide-anim:transition-[clip-path] data-glide-anim:duration-(--motion-dur-glide) data-glide-anim:ease-(--motion-ease-out) print:hidden"
              />
              {list}
            </div>
            {/* M2: ruang di bawah daftar setinggi tombol bulat bar bawah yang naik, supaya baris terakhir tidak tertutup */}
            <div aria-hidden="true" className="h-8 lg:hidden" />
          </div>
        </section>
        <section
          ref={detailRef}
          tabIndex={-1}
          aria-label={detailLabel}
          className={cx('min-w-0 flex-1 focus:outline-none lg:min-h-0 lg:overflow-y-auto print:overflow-visible', !showDetail && 'max-lg:hidden print:block')}
        >
          <div className="sticky top-0 z-10 rule-b bg-(--color-bg) p-2 lg:hidden print:hidden">
            <Button label={backLabel} variant="ghost" icon={<ArrowLeft aria-hidden="true" className="size-4" />} onClick={onBack} />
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
    <div className={cx('flex shrink-0 flex-col gap-3 rule-b px-(--split-x) pt-4 pb-3 sm:pt-6 has-[.astryx-tab-list]:pb-0 [&>.astryx-tab-list]:-ms-(--spacing-3)', hideNarrow && 'max-lg:hidden', 'print:border-0')}>
      {children}
    </div>
  )
}

// Detail kosong (D10): figur, judul, deskripsi, dan petunjuk tombol, titik tengah di sekitar 40% tinggi panel.
export function SplitEmpty({ figure, label, title, description }: { figure: FigureName; label: string; title: string; description?: ReactNode }) {
  return (
    <div className="grid min-h-full grid-rows-[2fr_auto_3fr] px-6 py-8">
      <div className="row-start-2 flex flex-col items-center gap-3 text-center">
        <EmptyFigure name={figure} label={label} page surface="var(--color-bg)" />
        <p className="text-title font-title text-(--color-fg)">{title}</p>
        {description && <p className="max-w-sm text-body text-(--color-muted)">{description}</p>}
        <p className="flex items-center gap-1.5 text-caption text-(--color-muted)">
          <Kbd keys="j" /> <Kbd keys="k" /> atau panah untuk berpindah
        </p>
      </div>
    </div>
  )
}

// Baris daftar: tautan sungguhan (bisa dibuka di tab baru) berperan option. Tabindex berjalan (roving) dari useSplitNav;
// content-visibility membuat daftar panjang (500 alarm) murah tanpa virtualisasi, dan fokus/gulir tetap bekerja.
// tree: anak di bawah induk (mis. alarm terdampak), siku garis rambut di indentasi 20px. Lead baris = titik 8px rata kiri.
export function SplitOption({ id, href, selected, tabbable, rule, pending, tree, children, className }: {
  id: string
  href: string
  selected: boolean
  tabbable: boolean
  rule?: string // warna garis kiri saat tidak terpilih (mis. status alarm)
  pending?: string // status op tertunda (data-pending): garis putus = belum dikonfirmasi server
  tree?: 'mid' | 'last'
  children: ReactNode
  className?: string
}) {
  return (
    <a
      data-id={id}
      data-pending={pending}
      href={href}
      role="option"
      aria-selected={selected}
      tabIndex={tabbable ? 0 : -1}
      onClick={(e) => onLinkClick(e)}
      className={cx(
        'block min-h-11 rule-b border-l-3 py-2.5 pr-(--split-x) transition-[background-color] duration-(--motion-dur-fast) ease-(--motion-ease-out) [contain-intrinsic-size:auto_4rem] [content-visibility:auto] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--color-accent)',
        selected ? 'border-l-(--color-accent) bg-(--color-surface-accent)' : cx(rule || 'border-l-transparent', 'hover:bg-(--color-surface)'),
        // Siku: garis tegak tepat di bawah pusat titik lead induk (isi mulai di --split-x, titik 8px rata kiri: pusat +4px dari
        // tepi isi = --split-x + 1px di kotak padding setelah garis kiri 3px); garis datar 12px berhenti ~4px sebelum titik anak (indentasi 20px).
        tree
          ? cx(tree === 'mid' ? 'tree-mid' : 'tree-last', 'pl-[calc(var(--split-x)_+_17px)] [--tree-w:12px] [--tree-x:calc(var(--split-x)_+_1px_-_var(--rule-w)/2)]')
          : 'pl-[calc(var(--split-x)_-_3px)]', // isi mulai tepat di --split-x setelah garis kiri 3px
        className,
      )}
    >
      {children}
    </a>
  )
}

export function ListSkeleton({ rows = 8, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 rule-b px-(--split-x) py-3">
          <Skeleton width="67%" height={16} />
          <Skeleton width="50%" height={14} />
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  )
}

import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react'
import { ArrowLeft } from '../../icons'
import { onLinkClick } from '../../router'
import { Button } from '@astryxdesign/core/Button'
import { cx } from './cx'
import { Skeleton } from '@astryxdesign/core/Skeleton'

// Panel terbelah gaya Linear/Mail: daftar di kiri (gulir sendiri), detail di kanan. Di bawah lg keduanya jadi dua tampilan
// bergantian (showDetail) dengan tombol kembali. Posisi gulir daftar dijaga saat detail menutupnya.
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
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const saved = useRef(0)

  // Elemen display:none kehilangan scrollTop; simpan saat daftar terlihat, pulihkan saat daftar kembali
  useLayoutEffect(() => {
    if (!showDetail && scrollRef.current) scrollRef.current.scrollTop = saved.current
  }, [showDetail])
  useLayoutEffect(() => { detailRef.current?.scrollTo(0, 0) }, [detailKey, detailRef])

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 bg-(--color-bg) print:block print:h-auto">
      <section
        aria-label={listLabel}
        className={cx(
          'flex min-h-0 min-w-0 flex-1 flex-col border-(--color-border) lg:w-88 lg:flex-none lg:border-r xl:w-96',
          showDetail && 'max-lg:hidden',
          'print:hidden',
        )}
      >
        <div className="flex shrink-0 flex-col gap-2 border-b border-(--color-border) p-3">{listHeader}</div>
        <div
          ref={scrollRef}
          onScroll={(e) => { if (!showDetail) saved.current = e.currentTarget.scrollTop }}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          {list}
        </div>
      </section>
      <section
        ref={detailRef}
        tabIndex={-1}
        aria-label={detailLabel}
        className={cx('min-h-0 min-w-0 flex-1 overflow-y-auto focus:outline-none print:overflow-visible', !showDetail && 'max-lg:hidden print:block')}
      >
        <div className="sticky top-0 z-10 border-b border-(--color-border) bg-(--color-bg) p-2 lg:hidden print:hidden">
          <Button label={backLabel} variant="ghost" icon={<ArrowLeft aria-hidden="true" className="size-4" />} onClick={onBack} />
        </div>
        {detail}
      </section>
    </div>
  )
}

// Baris daftar: tautan sungguhan (bisa dibuka di tab baru) berperan option. Tabindex berjalan (roving) dari useSplitNav;
// content-visibility membuat daftar panjang (500 alarm) murah tanpa virtualisasi, dan fokus/gulir tetap bekerja.
export function SplitOption({ id, href, selected, tabbable, rule, pending, children, className }: {
  id: string
  href: string
  selected: boolean
  tabbable: boolean
  rule?: string // warna garis kiri saat tidak terpilih (mis. status alarm)
  pending?: string // status op tertunda (data-pending): garis putus = belum dikonfirmasi server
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
        'block min-h-11 border-b border-l-3 border-b-(--color-border) px-3 py-2.5 [contain-intrinsic-size:auto_4rem] [content-visibility:auto] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--color-accent)',
        selected ? 'border-l-(--color-accent) bg-(--color-surface-accent)' : cx(rule || 'border-l-transparent', 'hover:bg-(--color-surface)'),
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
        <div key={i} className="flex flex-col gap-2 border-b border-(--color-border) px-3 py-3">
          <Skeleton width="67%" height={16} />
          <Skeleton width="50%" height={14} />
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  )
}

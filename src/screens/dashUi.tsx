// Primitif dasbor (Ringkasan, Pemantauan, Laporan, Detail perangkat): pita KPI bergaris rambut, kartu dasbor berkepala/berkaki,
// dan daftar berkelompok (baris inset, garis rambut yang mulai setelah lead, chevron).
// Token B: halaman putih/hitam, satu warna garis, tanpa bayangan diam; radius kartu 16, ubin 12, baris 8.
import { useId, useLayoutEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { CheckCircle2, ChevronRight } from '../icons'
import { nms as fetchNms, type Nms } from '../live'
import { currentTransition, onLinkClick } from '../router'
import { cn } from '../ui/cn'
import { Ticker } from '../components/Row'
import { Card, ProgressBar, Skeleton, StatusDot } from '../ui'

// Pembungkus Panel lama (Pemantauan): radius kartu, tanpa bayangan diam (shadow-1 = none di token B)
export const DASH_CARD = 'rounded-card shadow-none'
// Kotak dalam kartu (peta): 12px
export const DASH_TILE = 'rounded-panel'
// Tinggi kotak peta Ringkasan: ponsel 192, tablet 288, desktop 352 (mockup); di sini agar kerangka Overview tidak mengimpor maplibre
export const MAP_H = 'h-48 sm:h-72 lg:h-88'
export const MAP_SUB = <span className="max-sm:hidden">Warna gedung mengikuti perangkat terburuk di dalamnya.</span>

// Telemetri 24 jam terakhir selama sesi, dipakai bersama Ringkasan dan Pemantauan: kunjungan ulang langsung berisi, lalu disegarkan
let nmsSeen: Nms | null = null
export const lastNms = () => nmsSeen
export const loadNms = () => fetchNms().then((s) => (nmsSeen = s))

/** false sampai gerak halaman yang memasang komponen ini selesai: peta WebGL dan grafik dipasang sesudahnya, di tempat yang sudah dipesan.
 * Tanpa gerak (muat pertama, Back, reduced motion) langsung true sebelum layar digambar.
 * morphToo = false: pada morf ke/dari Digital twin tidak menunggu, supaya peta twin mengecil menjadi peta, bukan kotak kosong. */
export function useSettled(morphToo = true) {
  const [ready, setReady] = useState(false)
  useLayoutEffect(() => {
    let live = true
    const go = () => { if (live) setReady(true) }
    const vt = currentTransition()
    if (vt && (morphToo || !vt.types.includes('morph'))) void vt.finished.then(go)
    else go()
    return () => { live = false }
  }, [morphToo])
  return ready
}

// Legenda kerangka peta kampus: memakai teks kembar tak terlihat agar lebarnya sama persis dengan legenda asli
// di semua ukuran layar sehingga subjudul kartu tidak berpindah baris saat data tiba (CLS).
export function MapLegendSkeleton() {
  return (
    <div aria-hidden="true" className="hidden items-center gap-4 text-caption tabular-nums @xl:flex">
      {(['Normal 0', 'Peringatan 0', 'Kritis 0'] as const).map((sample, i) => (
        <span key={sample} className="relative inline-flex items-center gap-2">
          <span className="invisible inline-flex items-center gap-2">
            <span className="size-2 shrink-0" />
            <span>{sample}</span>
          </span>
          <Skeleton index={i} radius={1} className="absolute inset-0" />
        </span>
      ))}
    </div>
  )
}

// Tinggi plot grafik kartu Pemantauan, dan tinggi legenda + alat zoom di atasnya (ponsel: dua baris)
export const CHART_H = 240
export const chartHead = (narrow: boolean, coarse = false) => (narrow ? (coarse ? 68 : 56) : (coarse ? 48 : 36))

// Kerangka grafik AreaChart zoomable: tinggi legenda + alat zoom (h-ctl-sm, turun baris di ponsel) + celah 4 + plot `height`.
export function ChartSkeleton({ height = CHART_H, fill = false, label }: { height?: number; fill?: boolean; label: string }) {
  return (
    <div role="status" aria-label={label} className={cn('flex flex-col gap-1', fill && 'grow')}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Skeleton width={112} height={16} radius={1} />
        <span className="ml-auto inline-flex h-ctl-sm items-center max-sm:w-full max-sm:justify-end">
          <Skeleton width={144} height={24} radius={2} />
        </span>
      </div>
      <div className={cn('relative', fill && 'grow')} style={{ minHeight: height }}>
        <Skeleton width="100%" height={fill ? undefined : height} radius={3} className={cn(fill && 'absolute inset-0')} />
      </div>
      <span className="sr-only">{label}…</span>
    </div>
  )
}

// Tempat grafik (formwork/AreaChart) yang belum dipasang: tinggi plot + kepala legenda/zoom, sama persis dengan grafiknya
export function ChartSlot({ ready, height, zoomable = false, fill, children }: { ready: boolean; height: number; zoomable?: boolean; fill?: boolean; children: ReactNode }) {
  if (ready) return <div className={cn('fade-in flex flex-col', fill && 'grow')}>{children}</div>
  if (!zoomable) return <div className={cn(fill && 'grow')} style={{ minHeight: height + 20 }} />
  return (
    <div className={cn('flex flex-col gap-1', fill && 'grow')}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="h-4 w-4 shrink-0" />
        <span className="ml-auto inline-flex h-ctl-sm max-sm:w-full" />
      </div>
      <div className={cn(fill && 'grow')} style={{ minHeight: height }} />
    </div>
  )
}

export type Tone = 'down' | 'warn' | 'up' | 'neutral'
const DOT: Record<Tone, 'error' | 'warning' | 'success' | 'neutral'> = { down: 'error', warn: 'warning', up: 'success', neutral: 'neutral' }
// Teks catatan berwarna hanya bila pemanggil memintanya (noteTone); titik status tetap di depan catatan.
// Pita 2x2 (ponsel, mockup 390): tanpa titik/ikon, warna pindah ke teks, jadi 'up' = teks hijau.
const NOTE_TEXT: Record<Tone, string> = { down: 'text-status-danger', warn: 'text-status-warn', up: 'text-fg-muted @max-3xl:text-status-ok', neutral: 'text-fg-muted' }

export interface Kpi {
  id: string
  label: string
  /** Label pendek di pita 2x2 ponsel ("Online"); bawaan = label. */
  short?: string
  value: string | number
  /** Satuan kecil di belakang angka ("/64", "%", "ms"); ikut tabular. */
  unit?: string
  /** Satuan pendek di pita 2x2 ponsel ("/8" untuk "/8 gedung"); bawaan = unit. */
  shortUnit?: string
  note?: ReactNode
  /** Catatan pendek di pita 2x2 ponsel ("Di atas SLA"); bawaan = note. */
  shortNote?: ReactNode
  /** Titik status di depan catatan (dulu di depan label). */
  tone?: Tone
  /** Warna teks catatan. 'up' = ikon centang hijau dengan teks abu, bukan titik. */
  noteTone?: Tone
  /** Batang tipis di bawah catatan (utilisasi), 0-100. */
  bar?: { value: number; label: string; tone?: 'neutral' | 'warning' | 'error' }
  /** Tahan slot batang utilisasi selama memuat agar tinggi pita KPI tidak bergeser saat data tiba. */
  barLoading?: boolean
  /** Hanya di wadah lebar: di pita 2x2 ponsel ubin ini disembunyikan. */
  wideOnly?: boolean
}

// Kolom pita lebar mengikuti jumlah ubin (maks 5); kelas ditulis utuh supaya Tailwind menemukannya
const WIDE_COLS: Record<number, string> = { 1: '@3xl:grid-cols-1', 2: '@3xl:grid-cols-2', 3: '@3xl:grid-cols-3', 4: '@3xl:grid-cols-4', 5: '@3xl:grid-cols-5' }

// Pita KPI: satu baris bergaris rambut atas-bawah, pemisah tegak antar ubin (5 kolom desktop, 2x2 ponsel).
// Garis = celah 1px di atas latar hairline; ubin berlatar halaman. Ubin kolom kiri rata ke talang halaman (tanpa padding kiri).
// Ubin wideOnly ditaruh paling akhir: odd: menghitung anak DOM, jadi ubin tersembunyi di tengah menggeser kolom kiri.
// Jumlah ganjil di pita 2 kolom: ubin terakhir merentang 2 kolom supaya tidak ada sel kosong berwarna garis.
export function KpiTiles({ items, label }: { items: readonly Kpi[]; label: string }) {
  const narrow = items.filter((it) => !it.wideOnly)
  const lastNarrow = narrow.length % 2 ? narrow[narrow.length - 1].id : null
  const wide = Math.min(items.length, 5)
  const wideSpan = items.length > 5 && items.length % 5 ? items[items.length - 1].id : null
  return (
    <div className="@container">
      <section aria-label={label} className={cn('grid grid-cols-2 gap-px border-y border-line bg-line', WIDE_COLS[wide])}>
        {items.map((it) => (
          <div
            key={it.id}
            className={cn(
              'flex min-w-0 flex-col gap-1 bg-canvas py-3 pr-4 pl-4 @3xl:gap-2 @3xl:py-5 @3xl:pr-6 @3xl:pl-6 @3xl:first:pl-0 @max-3xl:odd:pl-0',
              it.wideOnly && '@max-3xl:hidden',
              it.id === lastNarrow && '@max-3xl:col-span-2',
              it.id === wideSpan && '@3xl:col-span-full',
            )}
          >
            <div className="text-caption min-w-0 text-fg-muted"><Narrow wide={it.label} narrow={it.short} /></div>
            {/* Angka 40/44 dengan satuan 16 abu yang menempel (mockup: "62/64", "4,8ms"). Ponsel (mockup 390, pband): angka 28,
                satuan 13, catatan 12/16 */}
            <div className="flex min-w-0 items-baseline gap-1 text-fg">
              <span className="text-heading font-emphasis tabular-nums slashed-zero wrap-anywhere phone:text-heading"><Ticker value={it.value} /></span>
              {it.unit && <span className="text-body text-fg-muted tabular-nums slashed-zero phone:text-caption"><Narrow wide={it.unit} narrow={it.shortUnit} /></span>}
            </div>
            {it.note && (
              <div className={cn('text-caption flex min-w-0 items-start gap-2 wrap-break-word tabular-nums slashed-zero phone:text-caption', NOTE_TEXT[it.noteTone ?? 'neutral'])}>
                {/* Titik/ikon setinggi baris pertama catatan (catatan 2 baris tetap rata atas). Di pita 2x2 hilang bila warnanya
                    sudah pindah ke teks (noteTone); tanpa noteTone titik tetap tampil supaya status tidak hilang */}
                {(it.noteTone === 'up' || (it.tone && it.tone !== 'neutral')) && (
                  <span className={cn('flex h-5 shrink-0 items-center phone:h-4', it.noteTone && it.noteTone !== 'neutral' && '@max-3xl:hidden')}>
                    {it.noteTone === 'up'
                      ? <CheckCircle2 aria-hidden="true" size={16} className="shrink-0 text-status-ok" />
                      : <StatusDot variant={DOT[it.tone ?? 'neutral']} label={it.label} />}
                  </span>
                )}
                <span className="min-w-0"><Narrow wide={it.note} narrow={it.shortNote} /></span>
              </div>
            )}
            {/* Batang utilisasi: isi tinta di jalur muted (mockup Uplink); peringatan/galat tetap berwarna status */}
            {it.bar ? (
              <ProgressBar value={it.bar.value} variant={!it.bar.tone || it.bar.tone === 'neutral' ? 'accent' : it.bar.tone} label={it.bar.label} isLabelHidden className="mt-1" />
            ) : it.barLoading ? (
              <span aria-hidden="true" className="mt-1 block h-1 w-full overflow-hidden rounded-pill">
                <Skeleton width="100%" height={4} radius={0} />
              </span>
            ) : null}
          </div>
        ))}
      </section>
    </div>
  )
}

// Teks dua versi: versi pendek hanya di pita 2x2 (@max-3xl), versi panjang di pita lebar. Tanpa versi pendek = satu teks.
function Narrow({ wide, narrow }: { wide: ReactNode; narrow?: ReactNode }) {
  if (narrow === undefined) return <>{wide}</>
  return (
    <>
      <span className="@max-3xl:hidden">{wide}</span>
      <span className="@3xl:hidden">{narrow}</span>
    </>
  )
}

// Kartu dasbor: kepala [judul + jumlah + subjudul | aksi], isi, kaki 44 bergaris rambut. Di ponsel (flat) kartu melebur ke halaman:
// tanpa garis, radius, dan padding sisi, seperti bagian halaman biasa (mockup Ringkasan 390).
// as="section": landmark berlabel judul kartu.
export function DashCard({
  title,
  titleId,
  count,
  subtitle,
  action,
  footer,
  flat,
  className,
  bodyClassName,
  children,
}: {
  title: string
  titleId?: string
  count?: ReactNode
  subtitle?: ReactNode
  action?: ReactNode
  footer?: ReactNode
  flat?: boolean
  className?: string
  bodyClassName?: string
  children: ReactNode
}) {
  const auto = useId()
  const id = titleId ?? auto
  return (
    <section aria-labelledby={id} className={cn('@container flex min-w-0 flex-col', className)}>
      <Card padding={0} className={cn('flex grow flex-col', flat && 'max-sm:overflow-visible max-sm:rounded-none max-sm:bg-transparent max-sm:border-0')}>
        <div className={cn('flex items-start justify-between gap-3 px-6 pt-5', flat && 'max-sm:px-0 max-sm:pt-0')}>
          <div className="flex min-w-0 flex-col">
            <div className="flex min-w-0 items-center gap-2">
              <h2 id={id} className="text-body font-emphasis text-fg">{title}</h2>
              {count}
            </div>
            {subtitle && <p className="text-body text-fg-muted">{subtitle}</p>}
          </div>
          {action && <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1">{action}</div>}
        </div>
        <div className={cn('flex grow flex-col pt-4', bodyClassName)}>{children}</div>
        {footer && <div className={cn('flex min-h-11 flex-wrap items-center justify-between gap-x-4 border-t border-line px-6 py-2', flat && 'max-sm:px-0')}>{footer}</div>}
      </Card>
    </section>
  )
}

// Daftar berkelompok: <ul> tanpa gaya; tiap <GroupRow> memberi garis rambut inset di atasnya kecuali baris pertama.
export function GroupList({ children, id, label }: { children: ReactNode; id?: string; label?: string }) {
  return <ul id={id} aria-label={label} className="flex flex-col -mx-2">{children}</ul>
}

// Baris daftar: [lead] [judul + meta yang membungkus] [trail] [chevron bila href]. Seluruh baris = satu tautan (44px min).
// after: kontrol terpisah di luar tautan (mis. tombol peta), supaya tidak ada elemen interaktif bersarang.
export function GroupRow({
  first,
  lead,
  title,
  meta,
  trail,
  href,
  label,
  onClick,
  onHover,
  after,
  className,
  style,
}: {
  first?: boolean
  lead?: ReactNode
  title: ReactNode
  meta?: ReactNode
  trail?: ReactNode
  href?: string
  label?: string
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void
  onHover?: (on: boolean) => void // sorot pasangan baris di tempat lain (gedung di peta) saat baris disorot/difokus
  after?: ReactNode
  className?: string
  style?: React.CSSProperties
}) {
  const body = (
    <>
      {lead !== undefined && <span className="flex w-2 shrink-0 items-center justify-center self-start" style={{ height: 'var(--text-body--line-height)' }}>{lead}</span>}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-body font-emphasis text-fg wrap-anywhere">{title}</span>
        {meta && <span className="text-caption text-fg-muted wrap-anywhere tabular-nums">{meta}</span>}
      </span>
      {trail !== undefined && <span className="text-caption shrink-0 text-right text-fg-muted tabular-nums">{trail}</span>}
      {href && <ChevronRight aria-hidden="true" size={16} className="shrink-0 text-fg-muted max-lg:w-5 max-lg:h-5" />}
    </>
  )
  return (
    <li className={cn('relative flex items-center gap-1', className)} style={style}>
      {!first && <span aria-hidden="true" className={cn('rule-t pointer-events-none absolute top-0 right-2', lead !== undefined ? 'left-7' : 'left-2')} />}
      {href ? (
        <a
          href={href}
          aria-label={label}
          onClick={onClick ?? ((e) => onLinkClick(e))}
          onMouseEnter={onHover && (() => onHover(true))}
          onMouseLeave={onHover && (() => onHover(false))}
          onFocus={onHover && (() => onHover(true))}
          onBlur={onHover && (() => onHover(false))}
          className="flex min-w-0 flex-1 min-h-11 items-center gap-3 rounded-control px-2 py-3 text-fg no-underline max-lg:min-h-14 cursor-pointer transition-colors duration-fast ease-out hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-interactive focus-visible:-outline-offset-2"
        >{body}</a>
      ) : (
        <div className="flex min-w-0 flex-1 min-h-11 items-center gap-3 rounded-control px-2 py-3 text-fg no-underline max-lg:min-h-14">{body}</div>
      )}
      {after}
    </li>
  )
}

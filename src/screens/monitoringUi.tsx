// Bagian khusus halaman Pemantauan (hanya dipakai screens/Monitoring.tsx): pita KPI 5 angka dengan sparkline,
// daftar Perlu perhatian, garis waktu ketersediaan per gedung (sel per jam, warna = status terburuk gedung),
// dan tautan kartu. Semua warna lewat token tema; angka tabular dengan nol bergaris miring.
// Bentuk mengikuti mockup hi-fi Pemantauan (token B, 18 Des): kpi 20/24, baris daftar 12/24, timeline 56 | sel | 72 | 136.
import type { ReactNode } from 'react'
import { ArrowRight, CheckCircle2 } from '../icons'
import { CELL_LABEL, type Cell } from './monitoringData'
import { Sparkline } from '../formwork/Sparkline'
import type { Tone as SparkTone } from '../formwork/styles'
import { Ticker } from '../components/Row'
import { onLinkClick } from '../router'
import { useMedia } from '../shell/phone'
import { StatusDot } from '../ui'
import { cn } from '../ui/cn'

// ---------- Pita KPI ----------

export type KpiTone = 'success' | 'warning' | 'error' | 'neutral'
// Catatan: sukses = ikon centang hijau + teks abu (sama dengan KpiTiles Ringkasan), peringatan/mati = titik + teks berwarna
// Pita 2x2 ponsel (mockup 390): tanpa ikon/titik, warna pindah ke teks ("Di atas SLA" hijau, "Naik sejak 14.27" oranye)
const NOTE_TONE: Record<KpiTone, string> = { success: 'text-fg-muted @max-3xl:text-status-ok', warning: 'text-status-warn', error: 'text-status-danger', neutral: 'text-fg-muted' }
const TEXT_TONE: Record<KpiTone, string> = { success: 'text-status-ok', warning: 'text-status-warn', error: 'text-status-danger', neutral: 'text-fg' }

export interface BandKpi {
  id: string
  label: string
  /** Label pendek di pita 2x2 ponsel ("Ketersediaan"); bawaan = label. */
  short?: string
  value: string
  unit?: string
  note?: ReactNode
  /** Catatan pendek satu baris di pita 2x2 ponsel ("Di atas SLA"); bawaan = note. */
  shortNote?: ReactNode
  tone?: KpiTone
  spark?: readonly number[]
  sparkLabel?: string
  /** Hanya di pita lebar: di pita 2x2 ponsel ubin ini disembunyikan (mockup HP: 4 angka). Taruh paling akhir. */
  wideOnly?: boolean
}

// Bentuk sama dengan KpiTiles Ringkasan (garis rambut atas-bawah lewat celah 1 px, pemisah tegak, kolom kiri rata talang),
// ditambah sparkline di bawah angka (mockup Pemantauan). Desktop: label 13, angka 40/44 + satuan 16, sparkline 32,
// catatan 13 dengan ikon/titik. Ponsel: 2x2, angka 32/36 + satuan 13, sparkline 24, ubin wideOnly disembunyikan.
export function KpiBand({ items, label }: { items: readonly BandKpi[]; label: string }) {
  // Lebar sparkline = ruang isi ubin: 176 di layar >= 1440 (ubin 224 - 48), selebihnya 128 (ubin 5 kolom di 1280, ponsel 320)
  const narrow = useMedia('(width < 40rem)')
  const roomy = useMedia('(width >= 90rem)')
  const visible = items.filter((it) => !it.wideOnly)
  const lastNarrow = visible.length % 2 ? visible[visible.length - 1].id : null
  return (
    <div className="@container">
      <section aria-label={label} className="grid grid-cols-2 gap-px border-y border-line bg-line @3xl:grid-cols-5">
        {items.map((it) => (
          <div
            key={it.id}
            className={cn(
              'flex min-w-0 flex-col gap-1 bg-canvas py-3 pr-4 pl-4 @3xl:gap-2 @3xl:py-5 @3xl:pr-6 @3xl:pl-6 @3xl:first:pl-0 @max-3xl:odd:pl-0',
              it.wideOnly && '@max-3xl:hidden',
              it.id === lastNarrow && '@max-3xl:col-span-2',
            )}
          >
            <div className="min-w-0 text-caption text-fg-muted"><Narrow wide={it.label} narrow={it.short} /></div>
            {/* Angka 40/44; ponsel (mockup 390) 28 dengan satuan 13 */}
            <div className="flex min-w-0 items-baseline gap-1 text-fg">
              <span className="text-heading font-emphasis tabular-nums slashed-zero wrap-anywhere phone:text-heading"><Ticker value={it.value} /></span>
              {it.unit && <span className="text-caption text-fg-muted tabular-nums @3xl:text-body">{it.unit}</span>}
            </div>
            <div className="flex h-6 items-center overflow-hidden @3xl:mt-1 @3xl:h-8" aria-hidden={it.spark && it.spark.length > 1 ? undefined : true}>
              {it.spark && it.spark.length > 1 && (
                <Sparkline values={it.spark} label={it.sparkLabel ?? `Tren ${it.label}`} tone={sparkTone(it.tone)} width={roomy ? 176 : 128} height={narrow ? 24 : 32} />
              )}
            </div>
            {it.note && (
              <div className={cn('flex min-w-0 items-center gap-2 text-caption tabular-nums slashed-zero wrap-break-word phone:text-caption', NOTE_TONE[it.tone ?? 'neutral'])}>
                {it.tone === 'success'
                  ? <CheckCircle2 aria-hidden="true" size={16} className="shrink-0 text-status-ok @max-3xl:hidden" />
                  : (it.tone === 'warning' || it.tone === 'error') && <StatusDot variant={it.tone} label={it.label} className="@max-3xl:hidden" />}
                <span className="min-w-0"><Narrow wide={it.note} narrow={it.shortNote} /></span>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}
// Teks dua versi: versi pendek hanya di pita 2x2 (@max-3xl), versi panjang di pita lebar
function Narrow({ wide, narrow }: { wide: ReactNode; narrow?: ReactNode }) {
  if (narrow === undefined) return <>{wide}</>
  return (
    <>
      <span className="@max-3xl:hidden">{wide}</span>
      <span className="@3xl:hidden">{narrow}</span>
    </>
  )
}
const sparkTone = (t: KpiTone | undefined): SparkTone => (t === 'warning' || t === 'error' ? t : 'neutral')

// ---------- Tautan kartu ----------

// Tautan teks aksen 13 + panah (mockup "Buka di alarm", "Alarm"): bukan tombol, garis bawah saat hover
export function CardLink({ href, label, ariaLabel }: { href: string; label: string; ariaLabel?: string }) {
  return (
    <a
      href={href}
      aria-label={ariaLabel}
      onClick={(e) => onLinkClick(e)}
      className="nm-hit inline-flex shrink-0 items-center gap-1 rounded-badge text-caption text-interactive no-underline underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive"
    >
      {label}
      <ArrowRight aria-hidden="true" size={16} className="shrink-0" />
    </a>
  )
}

// ---------- Perlu perhatian ----------

// Daftar tanpa inset: tiap baris bergaris rambut selebar kartu (mockup), tanpa chevron
export function AttentionList({ label, children }: { label: string; children: ReactNode }) {
  return <ul aria-label={label} className="flex flex-col">{children}</ul>
}

// Baris: [titik] [nama + tempat] [tren (desktop)] [nilai 14/500 berwarna + keterangan 12]. Seluruh baris satu tautan.
export function AttentionRow({
  tone,
  dotLabel,
  title,
  meta,
  spark,
  value,
  sub,
  href,
  label,
}: {
  tone: 'error' | 'warning'
  dotLabel: string
  title: string
  meta?: ReactNode
  spark?: ReactNode
  value: ReactNode
  sub?: ReactNode
  href: string
  label: string
}) {
  return (
    <li className="border-t border-line">
      <a
        href={href}
        aria-label={label}
        onClick={(e) => onLinkClick(e)}
        className="flex min-h-14 items-center gap-3 px-6 py-3 text-fg no-underline transition-colors duration-fast ease-out hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive max-sm:px-0"
      >
        <StatusDot variant={tone} label={dotLabel} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-body font-emphasis">{title}</span>
          {meta && <span className="truncate text-caption text-fg-muted tabular-nums">{meta}</span>}
        </span>
        {spark}
        <span className="flex w-24 shrink-0 flex-col items-end text-right max-sm:w-auto">
          <span className={cn('whitespace-nowrap text-body font-emphasis tabular-nums slashed-zero', tone === 'error' ? 'text-status-danger' : 'text-status-warn')}>{value}</span>
          {sub && <span className="inline-flex items-center gap-1 whitespace-nowrap text-caption text-fg-muted tabular-nums">{sub}</span>}
        </span>
      </a>
    </li>
  )
}

// ---------- Garis waktu ketersediaan per gedung ----------

const CELL_BG: Record<Cell, string> = {
  up: 'bg-status-ok-dot/45',
  warn: 'bg-status-warn-dot',
  down: 'bg-status-danger-dot',
  none: 'bg-surface-hover',
}

export interface TimelineRow {
  id: string
  name: string
  href: string
  cells: Cell[]
  avail: string
  state: ReactNode
  tone: KpiTone
}

// Baris 32: nama gedung 13/500 (tautan ke peta), sel per jam 20 (celah 2 px, radius 4), persen 13/500, status sekarang 13.
// Wadah >= 42rem: kolom 56 | sel | 72 | 136, celah 16. Lebih sempit (ponsel): 40 | sel | 56, celah 12, tanpa kolom status.
// Sel memakai title untuk hover; tiap baris punya label aksesibel ringkas (jam bermasalah dihitung).
export function AvailabilityTimeline({ rows, ticks }: { rows: readonly TimelineRow[]; ticks: readonly { at: number; label: string }[] }) {
  const span = rows[0]?.cells.length ?? 0
  return (
    <div className="@container flex flex-col gap-2">
      <ul aria-label="Ketersediaan per gedung" className="flex flex-col">
        {rows.map((r) => {
          const bad = r.cells.filter((c) => c === 'down').length
          const warn = r.cells.filter((c) => c === 'warn').length
          return (
            <li key={r.id} className="flex h-8 items-center gap-3 @2xl:gap-4">
              <a
                href={r.href}
                onClick={(e) => onLinkClick(e)}
                className="w-10 shrink-0 truncate rounded-badge text-caption font-emphasis text-fg no-underline underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive @2xl:w-14"
                title={r.name}
              >
                {r.name}
              </a>
              <span
                role="img"
                aria-label={`${r.name}: ${bad ? `${bad} jam mati` : 'tanpa jam mati'}${warn ? `, ${warn} jam peringatan` : ''}, ketersediaan ${r.avail}`}
                className="flex min-w-0 flex-1 gap-1"
              >
                {r.cells.map((c, i) => (
                  <span key={i} aria-hidden="true" title={`${r.name} ${ticksLabel(ticks, i)}: ${CELL_LABEL[c]}`} className={cn('h-5 min-w-0 flex-1 rounded-badge', CELL_BG[c])} />
                ))}
              </span>
              <span className={cn('w-14 shrink-0 text-right text-caption font-emphasis tabular-nums slashed-zero @2xl:w-18', TEXT_TONE[r.tone])}>{r.avail}</span>
              <span className={cn('hidden w-34 shrink-0 truncate text-caption @2xl:block', r.tone === 'neutral' ? 'text-fg-muted' : TEXT_TONE[r.tone])}>{r.state}</span>
            </li>
          )
        })}
      </ul>
      {span > 0 && (
        <div aria-hidden="true" className="flex items-center gap-3 @2xl:gap-4">
          <span className="w-10 shrink-0 @2xl:w-14" />
          <span className="relative h-4 min-w-0 flex-1">
            {ticks.map((t) => (
              <span
                key={t.at}
                className="absolute top-0 text-caption text-fg-muted tabular-nums slashed-zero"
                style={{ left: `${(t.at / span) * 100}%`, transform: t.at === span - 1 ? 'translateX(-100%)' : undefined }}
              >
                {t.label}
              </span>
            ))}
          </span>
          <span className="w-14 shrink-0 @2xl:w-18" />
          <span className="hidden w-34 shrink-0 @2xl:block" />
        </div>
      )}
    </div>
  )
}
const ticksLabel = (ticks: readonly { at: number; label: string }[], i: number) => {
  const t = [...ticks].reverse().find((x) => x.at <= i)
  return t && t.at === i ? t.label : `jam ke-${i + 1}`
}

// Legenda status garis waktu: titik + kata (identitas tidak hanya dari warna), lalu catatan Terputus tanpa penanda (mockup)
export function TimelineLegend({ className }: { className?: string }) {
  return (
    <ul aria-label="Legenda" className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-fg-muted', className)}>
      {(['up', 'warn', 'down'] as const).map((c) => (
        <li key={c} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className={cn('size-2 rounded-full', c === 'up' ? 'bg-status-ok-dot' : CELL_BG[c])} />
          {CELL_LABEL[c]}
        </li>
      ))}
      <li>Terputus tidak dihitung mati</li>
    </ul>
  )
}

// Cincin putus-putus abu: perangkat Terputus (di bawah perangkat mati), tidak dihitung sebagai mati
export function DisconnectedMark() {
  return <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full border border-dashed border-line-strong" />
}

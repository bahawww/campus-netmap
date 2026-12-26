// Bagian khusus halaman Pemantauan (hanya dipakai screens/Monitoring.tsx):
// daftar Perlu perhatian, garis waktu ketersediaan per gedung (sel per jam, warna = status terburuk gedung),
// dan tautan kartu. Semua warna lewat token tema; angka tabular dengan nol bergaris miring.
import type { ReactNode } from 'react'
import { ArrowRight } from '../icons'
import { CELL_LABEL, type Cell } from './monitoringData'
import { onLinkClick } from '../router'
import { StatusDot } from '../ui'
import { cn } from '../ui/cn'

export type KpiTone = 'success' | 'warning' | 'error' | 'neutral'
const TEXT_TONE: Record<KpiTone, string> = { success: 'text-status-ok', warning: 'text-status-warn', error: 'text-status-danger', neutral: 'text-fg' }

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
    <li className="border-t border-line first:border-t-0">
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

// Legenda status garis waktu: titik + kata (identitas tidak hanya dari warna)
export function TimelineLegend({ className }: { className?: string }) {
  return (
    <ul aria-label="Legenda" className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-fg-muted', className)}>
      {(['up', 'warn', 'down'] as const).map((c) => (
        <li key={c} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className={cn('size-2 rounded-full', c === 'up' ? 'bg-status-ok-dot' : CELL_BG[c])} />
          {CELL_LABEL[c]}
        </li>
      ))}
    </ul>
  )
}

// Cincin putus-putus abu: perangkat Terputus (di bawah perangkat mati), tidak dihitung sebagai mati
export function DisconnectedMark() {
  return <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full border border-dashed border-line-strong" />
}

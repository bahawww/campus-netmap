// Bagian khusus halaman Pemantauan (hanya dipakai screens/Monitoring.tsx): pita KPI 5 angka dengan sparkline,
// garis waktu ketersediaan per gedung (sel per jam, warna = status terburuk gedung), dan agregasi deret per jam
// dari /api/nms. Semua warna lewat token tema; angka tabular dengan nol bergaris miring.
import type { ReactNode } from 'react'
import { CELL_LABEL, type Cell } from './monitoringData'
import { Sparkline } from '../formwork/Sparkline'
import type { Tone as SparkTone } from '../formwork/styles'
import { cn } from '../ui/cn'

// ---------- Pita KPI ----------

export type KpiTone = 'success' | 'warning' | 'error' | 'neutral'
const NOTE_TONE: Record<KpiTone, string> = { success: 'text-success', warning: 'text-warning', error: 'text-error', neutral: 'text-muted' }

export interface BandKpi {
  id: string
  label: string
  value: string
  unit?: string
  note?: ReactNode
  tone?: KpiTone
  spark?: readonly number[]
  sparkLabel?: string
}

// Lima angka dalam satu pita bergaris rambut (bukan lima kartu): label 13, angka 40/44 (HP 32/36) dengan satuan kecil,
// sparkline netral (berwarna status bila catatannya berstatus), catatan 13. HP: 2 kolom, angka kelima selebar penuh.
export function KpiBand({ items, label }: { items: readonly BandKpi[]; label: string }) {
  const odd = items.length % 2 === 1
  return (
    <div className="@container">
      <section aria-label={label} className="grid grid-cols-2 border-y border-hairline @4xl:grid-cols-5">
        {items.map((it, i) => (
          <div
            key={it.id}
            className={cn(
              'flex min-w-0 flex-col gap-2 border-hairline py-4 @4xl:py-5',
              i % 2 === 1 ? 'border-l pl-4' : 'pr-4',
              i > 0 && i % 2 === 0 && '@4xl:border-l @4xl:pl-4',
              i >= 2 && 'border-t @4xl:border-t-0',
              odd && i === items.length - 1 && 'col-span-2 @4xl:col-span-1',
            )}
          >
            <div className="text-caption text-muted">{it.label}</div>
            <div className="flex min-w-0 items-baseline gap-1 text-fg">
              <span className="text-value font-title tabular-nums slashed-zero wrap-anywhere">{it.value}</span>
              {it.unit && <span className="text-title text-muted">{it.unit}</span>}
            </div>
            <div className="flex h-7 items-center" aria-hidden={it.spark && it.spark.length > 1 ? undefined : true}>
              {it.spark && it.spark.length > 1 && (
                <Sparkline values={it.spark} label={it.sparkLabel ?? `Tren ${it.label}`} tone={sparkTone(it.tone)} width={144} height={28} />
              )}
            </div>
            {it.note && <div className={cn('text-caption tabular-nums slashed-zero wrap-break-word', NOTE_TONE[it.tone ?? 'neutral'])}>{it.note}</div>}
          </div>
        ))}
      </section>
    </div>
  )
}
const sparkTone = (t: KpiTone | undefined): SparkTone => (t === 'warning' || t === 'error' ? t : 'neutral')

// ---------- Garis waktu ketersediaan per gedung ----------

const CELL_BG: Record<Cell, string> = {
  up: 'bg-dot-success/40',
  warn: 'bg-warning-dot',
  down: 'bg-error-dot',
  none: 'bg-fill-tertiary',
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

// Baris: nama gedung (tautan ke peta), sel per jam (celah 2 px), persen 24 jam, keterangan status sekarang.
// Sel memakai title untuk hover; tiap baris punya label aksesibel ringkas (jam bermasalah dihitung).
export function AvailabilityTimeline({ rows, ticks }: { rows: readonly TimelineRow[]; ticks: readonly { at: number; label: string }[] }) {
  const span = rows[0]?.cells.length ?? 0
  return (
    <div className="@container flex flex-col gap-2">
      <ul aria-label="Ketersediaan per gedung" className="flex flex-col gap-2">
        {rows.map((r) => {
          const bad = r.cells.filter((c) => c === 'down').length
          const warn = r.cells.filter((c) => c === 'warn').length
          return (
            <li key={r.id} className="flex items-center gap-3 @2xl:gap-4">
              <a href={r.href} className="w-12 shrink-0 truncate text-caption font-title text-fg no-underline hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" title={r.name}>
                {r.name}
              </a>
              <span
                role="img"
                aria-label={`${r.name}: ${bad ? `${bad} jam mati` : 'tanpa jam mati'}${warn ? `, ${warn} jam peringatan` : ''}, ketersediaan ${r.avail}`}
                className="flex min-w-0 flex-1 gap-0.5"
              >
                {r.cells.map((c, i) => (
                  <span key={i} aria-hidden="true" title={`${r.name} ${ticksLabel(ticks, i)}: ${CELL_LABEL[c]}`} className={cn('h-4 min-w-0 flex-1 rounded-chip', CELL_BG[c])} />
                ))}
              </span>
              <span className={cn('w-16 shrink-0 text-right text-caption tabular-nums slashed-zero', r.tone === 'neutral' ? 'text-fg' : NOTE_TONE[r.tone])}>{r.avail}</span>
              <span className={cn('hidden w-32 shrink-0 truncate text-caption @2xl:block', NOTE_TONE[r.tone])}>{r.state}</span>
            </li>
          )
        })}
      </ul>
      {span > 0 && (
        <div aria-hidden="true" className="flex items-center gap-3 @2xl:gap-4">
          <span className="w-12 shrink-0" />
          <span className="relative h-5 min-w-0 flex-1">
            {ticks.map((t) => (
              <span
                key={t.at}
                className="absolute top-0 text-micro text-muted tabular-nums slashed-zero"
                style={{ left: `${(t.at / span) * 100}%`, transform: t.at === span - 1 ? 'translateX(-100%)' : undefined }}
              >
                {t.label}
              </span>
            ))}
          </span>
          <span className="w-16 shrink-0" />
          <span className="hidden w-32 shrink-0 @2xl:block" />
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
export function TimelineLegend() {
  return (
    <ul aria-label="Legenda" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted">
      {(['up', 'warn', 'down'] as const).map((c) => (
        <li key={c} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className={cn('size-2 rounded-full', c === 'up' ? 'bg-dot-success' : CELL_BG[c])} />
          {CELL_LABEL[c]}
        </li>
      ))}
      <li className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="size-2 rounded-full border border-dashed border-border-strong" />
        Terputus tidak dihitung mati
      </li>
    </ul>
  )
}

// Cincin putus-putus abu: perangkat Terputus (di bawah perangkat mati), tidak dihitung sebagai mati
export function DisconnectedMark() {
  return <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full border border-dashed border-border-strong" />
}

// Primitif dasbor Ringkasan + Pemantauan (hanya dipakai dua halaman ini): ubin KPI berkartu, daftar berkelompok gaya iOS
// (baris inset, garis rambut yang mulai setelah lead, chevron), dan gaya kartu 18px untuk Panel bersama.
// Semua warna lewat token peran; radius lewat r.* (kartu 18 / ubin 12 / kontrol 10), sama dengan Card Astryx di semua halaman.
import type { MouseEvent, ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { ChevronRight } from '../icons'
import { onLinkClick } from '../router'
import { r } from '../styles/app.stylex'
import { cn } from '../ui/cn'
import { withClass } from '../styles/ui'
import { Ticker } from '../components/Row'
import { StatusDot } from '../ui'

const SHADOW_1 = 'var(--shadow-1)'

// Pembungkus Panel: bayangan lembut + radius sama dengan Card di dalamnya. Tema gelap: bayangan nyaris tak terlihat, permukaan + garis rambut yang bekerja
export const DASH_CARD = 'rounded-card shadow-1'
// Kotak dalam kartu (peta): 12px
export const DASH_TILE = 'rounded-tile'

// transisi Fase 4: hapus dash (Monitoring, NetworkPressure masih memakainya lewat xstyle); gantinya DASH_CARD/DASH_TILE
export const dash = stylex.create({
  card: { borderRadius: r.card, boxShadow: SHADOW_1 },
  tile: { borderRadius: r.tile },
})

export type Tone = 'down' | 'warn' | 'up' | 'neutral'
const DOT: Record<Tone, 'error' | 'warning' | 'success' | 'neutral'> = { down: 'error', warn: 'warning', up: 'success', neutral: 'neutral' }

export interface Kpi { id: string; label: string; value: string | number; note?: ReactNode; tone?: Tone }

// Ubin KPI: label tenang 13px, angka besar tabular, catatan yang membungkus (tidak pernah dipotong).
// Dua kolom di wadah sempit, empat mulai 46rem lebar wadah.
export function KpiTiles({ items, label }: { items: readonly Kpi[]; label: string }) {
  return (
    <div className="@container">
      <section aria-label={label} className="grid grid-cols-2 gap-3 @3xl:grid-cols-4 @3xl:gap-4">
        {items.map((it) => (
          <div key={it.id} className="flex min-w-0 flex-col gap-1 rounded-card border border-hairline bg-surface p-4 shadow-1 sm:p-5" style={{ borderWidth: 'var(--rule-w)' }}>
            <div className="text-caption flex min-w-0 items-center gap-2 text-muted">
              {it.tone && it.tone !== 'neutral' && <span aria-hidden="true" className="inline-flex"><StatusDot variant={DOT[it.tone]} label={it.label} /></span>}
              <span>{it.label}</span>
            </div>
            <div className="text-value font-title text-fg tabular-nums wrap-anywhere"><Ticker value={it.value} /></div>
            {it.note && <div className="text-caption text-muted wrap-break-word tabular-nums">{it.note}</div>}
          </div>
        ))}
      </section>
    </div>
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
  xstyle,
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
  xstyle?: stylex.StyleXStyles // transisi Fase 4: hapus xstyle
  style?: React.CSSProperties
}) {
  const body = (
    <>
      {lead !== undefined && <span className="flex w-2 shrink-0 items-center justify-center self-start" style={{ height: 'var(--text-body--line-height)' }}>{lead}</span>}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-body font-title text-fg wrap-anywhere">{title}</span>
        {meta && <span className="text-caption text-muted wrap-anywhere tabular-nums">{meta}</span>}
      </span>
      {trail !== undefined && <span className="text-caption shrink-0 text-right text-muted tabular-nums">{trail}</span>}
      {href && <ChevronRight aria-hidden="true" size={16} className="shrink-0 text-subtle max-lg:w-5 max-lg:h-5" />}
    </>
  )
  return (
    <li {...withClass(cn('relative flex items-center gap-1', className), stylex.props(xstyle))} style={style}>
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
          className="flex min-w-0 flex-1 min-h-11 items-center gap-3 rounded-ctl px-2 py-3 text-fg no-underline max-lg:min-h-14 cursor-pointer transition-colors duration-fast ease-out hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2"
        >{body}</a>
      ) : (
        <div className="flex min-w-0 flex-1 min-h-11 items-center gap-3 rounded-ctl px-2 py-3 text-fg no-underline max-lg:min-h-14">{body}</div>
      )}
      {after}
    </li>
  )
}

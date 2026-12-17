// Primitif dasbor Ringkasan + Pemantauan (hanya dipakai dua halaman ini): ubin KPI berkartu, daftar berkelompok gaya iOS
// (baris inset, garis rambut yang mulai setelah lead, chevron), dan gaya kartu 18px untuk Panel bersama.
// Semua warna lewat token peran; radius lewat r.* (kartu 18 / ubin 12 / kontrol 10), sama dengan Card Astryx di semua halaman.
import type { MouseEvent, ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { ChevronRight } from '../icons'
import { onLinkClick } from '../router'
import { bp, c, r } from '../styles/app.stylex'
import { Ticker } from '../components/Row'

const SHADOW_1 = 'var(--shadow-1)'

export const dash = stylex.create({
  // Pembungkus Panel (xstyle): bayangan lembut + radius sama dengan Card di dalamnya. Tema gelap: bayangan nyaris tak terlihat, permukaan + garis rambut yang bekerja
  // TODO(tw): used-outside-props
  card: { borderRadius: r.card, boxShadow: SHADOW_1 },
  // Kotak dalam kartu (peta): 12px
  // TODO(tw): used-outside-props
  tile: { borderRadius: r.tile },
})

export type Tone = 'down' | 'warn' | 'up' | 'neutral'
const DOT: Record<Tone, 'error' | 'warning' | 'success' | 'neutral'> = { down: 'error', warn: 'warning', up: 'success', neutral: 'neutral' }

export interface Kpi { id: string; label: string; value: string | number; note?: ReactNode; tone?: Tone }

// Ubin KPI: label tenang 13px, angka besar tabular, catatan yang membungkus (tidak pernah dipotong).
// Dua kolom di wadah sempit, empat mulai 46rem lebar wadah.
export function KpiTiles({ items, label }: { items: readonly Kpi[]; label: string }) {
  return (
    <div {...stylex.props(k.wrap)}>
      <section aria-label={label} {...stylex.props(k.grid)}>
        {items.map((it) => (
          <div key={it.id} {...stylex.props(k.tile)}>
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

const k = stylex.create({
  // TODO(tw): property:containerType
  wrap: { containerType: 'inline-size' },
  // TODO(tw): condition:@container (width >= 46rem)
  grid: { display: 'grid', gap: { default: '0.75rem', '@container (width >= 46rem)': '1rem' }, gridTemplateColumns: { default: 'repeat(2, minmax(0, 1fr))', '@container (width >= 46rem)': 'repeat(4, minmax(0, 1fr))' } },
  // TODO(tw): value:borderWidth:var(--rule-w)
  tile: {
    display: 'flex',
    minWidth: 0,
    flexDirection: 'column',
    gap: '0.25rem',
    borderRadius: r.card,
    borderWidth: 'var(--rule-w)',
    borderStyle: 'solid',
    borderColor: c.hairline, // garis rambut struktural yang sama dengan kartu Akun dan daftar
    backgroundColor: 'var(--color-background-surface)',
    boxShadow: SHADOW_1,
    paddingInline: { default: '1rem', [bp.sm]: '1.25rem' },
    paddingBlock: { default: '1rem', [bp.sm]: '1.25rem' },
  },
  // Angka KPI = token --text-value (28), satu ukuran di semua lebar dan semua halaman dasbor
})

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
  xstyle?: stylex.StyleXStyles
  style?: React.CSSProperties
}) {
  const body = (
    <>
      {lead !== undefined && <span {...stylex.props(g.lead)}>{lead}</span>}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-body font-title text-fg wrap-anywhere">{title}</span>
        {meta && <span className="text-caption text-muted wrap-anywhere tabular-nums">{meta}</span>}
      </span>
      {trail !== undefined && <span className="text-caption shrink-0 text-right text-muted tabular-nums">{trail}</span>}
      {href && <ChevronRight aria-hidden="true" size={16} className="shrink-0 text-subtle max-lg:w-5 max-lg:h-5" />}
    </>
  )
  return (
    <li {...stylex.props(g.li, !first && (lead !== undefined ? g.sepInset : g.sep), xstyle)} style={style}>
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

const sepLine = {
  content: '""',
  position: 'absolute',
  top: 0,
  right: '0.5rem', // cermin inset kiri daftar (marginInline -0.5rem): garis berhenti di tepi isi kartu
  height: 'var(--rule-w, 1px)',
  backgroundColor: 'var(--rule-color)',
  pointerEvents: 'none',
} as const

const g = stylex.create({
  // TODO(tw): call:arg:Identifier
  li: { position: 'relative', display: 'flex', alignItems: 'center', gap: '0.25rem' },
  // TODO(tw): pseudo-element:::before
  sep: { '::before': { ...sepLine, left: '0.5rem' } },
  // Garis mulai di tepi teks, bukan di tepi titik status (iOS inset separator)
  // TODO(tw): pseudo-element:::before
  sepInset: { '::before': { ...sepLine, left: '1.75rem' } },
  // Titik status sejajar baris judul (bukan tengah blok judul + meta yang bisa membungkus 2-3 baris)
  // TODO(tw): value:height:var(--text-body--line-height)
  lead: { display: 'flex', width: '0.5rem', height: 'var(--text-body--line-height)', alignSelf: 'flex-start', flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
})

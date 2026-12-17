// Primitif dasbor Ringkasan + Pemantauan (hanya dipakai dua halaman ini): ubin KPI berkartu, daftar berkelompok gaya iOS
// (baris inset, garis rambut yang mulai setelah lead, chevron), dan gaya kartu 18px untuk Panel bersama.
// Semua warna lewat token peran; radius lewat r.* (kartu 18 / ubin 12 / kontrol 10), sama dengan Card Astryx di semua halaman.
import type { MouseEvent, ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { ChevronRight } from '../icons'
import { onLinkClick } from '../router'
import { bp, c, motion, r } from '../styles/app.stylex'
import { fw, t } from '../styles/ui'
import { Ticker } from '../components/Row'

const SHADOW_1 = 'var(--shadow-1)'

export const dash = stylex.create({
  // Pembungkus Panel (xstyle): bayangan lembut + radius sama dengan Card di dalamnya. Tema gelap: bayangan nyaris tak terlihat, permukaan + garis rambut yang bekerja
  card: { borderRadius: r.card, boxShadow: SHADOW_1 },
  // Kotak dalam kartu (peta): 12px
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
            <div {...stylex.props(t.caption, k.label)}>
              {it.tone && it.tone !== 'neutral' && <span aria-hidden="true" {...stylex.props(k.dot)}><StatusDot variant={DOT[it.tone]} label={it.label} /></span>}
              <span>{it.label}</span>
            </div>
            <div {...stylex.props(t.value, fw.title, k.value)}><Ticker value={it.value} /></div>
            {it.note && <div {...stylex.props(t.caption, k.note)}>{it.note}</div>}
          </div>
        ))}
      </section>
    </div>
  )
}

const k = stylex.create({
  wrap: { containerType: 'inline-size' },
  grid: { display: 'grid', gap: { default: '0.75rem', '@container (width >= 46rem)': '1rem' }, gridTemplateColumns: { default: 'repeat(2, minmax(0, 1fr))', '@container (width >= 46rem)': 'repeat(4, minmax(0, 1fr))' } },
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
  dot: { display: 'inline-flex' },
  label: { display: 'flex', minWidth: 0, alignItems: 'center', gap: '0.5rem', color: c.muted },
  // Angka KPI = token --text-value (28), satu ukuran di semua lebar dan semua halaman dasbor
  value: { color: c.fg, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' },
  note: { color: c.muted, overflowWrap: 'break-word', fontVariantNumeric: 'tabular-nums' },
})

// Daftar berkelompok: <ul> tanpa gaya; tiap <GroupRow> memberi garis rambut inset di atasnya kecuali baris pertama.
export function GroupList({ children, id, label }: { children: ReactNode; id?: string; label?: string }) {
  return <ul id={id} aria-label={label} {...stylex.props(g.list)}>{children}</ul>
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
      <span {...stylex.props(g.text)}>
        <span {...stylex.props(t.body, fw.title, g.title)}>{title}</span>
        {meta && <span {...stylex.props(t.caption, g.meta)}>{meta}</span>}
      </span>
      {trail !== undefined && <span {...stylex.props(t.caption, g.trail)}>{trail}</span>}
      {href && <ChevronRight aria-hidden="true" size={16} {...stylex.props(g.chev)} />}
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
          {...stylex.props(g.row, g.link)}
        >{body}</a>
      ) : (
        <div {...stylex.props(g.row)}>{body}</div>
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
  list: { display: 'flex', flexDirection: 'column', marginInline: '-0.5rem' },
  li: { position: 'relative', display: 'flex', alignItems: 'center', gap: '0.25rem' },
  sep: { '::before': { ...sepLine, left: '0.5rem' } },
  // Garis mulai di tepi teks, bukan di tepi titik status (iOS inset separator)
  sepInset: { '::before': { ...sepLine, left: '1.75rem' } },
  row: {
    display: 'flex',
    minWidth: 0,
    flex: 1,
    minHeight: { default: '2.75rem', [bp.maxLg]: '3.5rem' }, // ponsel: baris daftar min 56
    alignItems: 'center',
    gap: '0.75rem',
    borderRadius: r.ctl,
    paddingInline: '0.5rem',
    paddingBlock: '0.75rem',
    color: c.fg,
    textDecorationLine: 'none',
  },
  link: {
    cursor: 'pointer',
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface2 } },
    transitionProperty: 'background-color',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
    outlineOffset: { default: null, ':focus-visible': -2 },
  },
  // Titik status sejajar baris judul (bukan tengah blok judul + meta yang bisa membungkus 2-3 baris)
  lead: { display: 'flex', width: '0.5rem', height: 'var(--text-body--line-height)', alignSelf: 'flex-start', flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  text: { display: 'flex', minWidth: 0, flex: 1, flexDirection: 'column', gap: '0.25rem' },
  title: { color: c.fg, overflowWrap: 'anywhere' },
  meta: { color: c.muted, overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' },
  trail: { flexShrink: 0, textAlign: 'right', color: c.muted, fontVariantNumeric: 'tabular-nums' },
  chev: { flexShrink: 0, color: c.subtle, width: { default: null, [bp.maxLg]: '1.25rem' }, height: { default: null, [bp.maxLg]: '1.25rem' } },
})

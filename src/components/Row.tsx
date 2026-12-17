// Anatomi baris daftar (PLAN D4) dan sel angka (D5) bersama: satu grid lead | judul+meta | trail untuk semua daftar,
// supaya badge, judul, dan angka di satu daftar mulai di x yang sama.
import { Fragment, useState, type ButtonHTMLAttributes, type CSSProperties, type ElementType, type HTMLAttributes, type ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { bp, c } from '../styles/app.stylex'
import { t, u, withClass } from '../styles/ui'
import { num } from '../format'
import { cn } from '../ui/cn'

// Meta baris: item dipisah titik tengah. Item falsy dibuang; semua item tidak menyusut kecuali yang terakhir,
// yang terpotong dengan title (lastTitle, atau teksnya sendiri bila string). Pemisah sebelum item terakhir adalah teks semu
// (meta-sep) di dalam elemen yang terpotong: bila baris terlalu sempit, item dan titiknya hilang bersama, tanpa · menggantung.
// wrapNarrow: di ponsel (< 40rem) item boleh menyusut dan berganti baris (lokasi perangkat dua baris, M7).
export function Meta({ items, lastTitle, wrapNarrow, className, xstyle }: { items: readonly ReactNode[]; lastTitle?: string; wrapNarrow?: boolean; className?: string; xstyle?: stylex.StyleXStyles }) {
  // Angka 0 sengaja ikut dibuang (pola `n && '…'`): meta "0 alarm" tidak berguna di baris
  const shown = items.filter((x) => x !== null && x !== undefined && x !== false && x !== '' && x !== 0)
  return (
    <span {...withClass(className, stylex.props(s.meta, t.caption, xstyle))}>
      {shown.map((item, i) => {
        const last = i === shown.length - 1
        return last ? (
          <span key={i} {...stylex.props(s.minW0, u.truncate, i > 0 && u.metaSep, wrapNarrow && s.narrowLast)} title={lastTitle ?? (typeof item === 'string' ? item : undefined)}>
            {item}
          </span>
        ) : (
          <Fragment key={i}>
            {i > 0 && <span aria-hidden="true" className={cn('mx-1 text-subtle', !wrapNarrow && 'shrink-0', wrapNarrow && 'shrink-0 max-sm:shrink')}>·</span>}
            <span className={cn(!wrapNarrow && 'shrink-0 whitespace-nowrap', wrapNarrow && 'shrink-0 whitespace-nowrap max-sm:shrink max-sm:whitespace-normal')}>{item}</span>
          </Fragment>
        )
      })}
    </span>
  )
}

// Angka yang berganti (M10): span ber-key nilai memutar ulang animasi tick. Bukan untuk jam atau "x dtk lalu".
// Render pertama tanpa tick, begitu pula data pertama yang menggantikan placeholder ('-'/'—'): animasi hanya saat nilai berganti.
// Angka (number) tampil dengan format id-ID (1446 -> 1.446); string tampil apa adanya.
const PLACEHOLDER = new Set(['', '-', '—'])
export function Ticker({ value, children, className, xstyle }: { value: string | number; children?: ReactNode; className?: string; xstyle?: stylex.StyleXStyles }) {
  const key = String(value)
  const [prev, setPrev] = useState(key)
  const [changed, setChanged] = useState(false)
  if (prev !== key) { setPrev(key); if (!PLACEHOLDER.has(prev)) setChanged(true) }
  return <span key={key} {...withClass(className, stylex.props(changed && u.tick, s.ticker, xstyle))}>{children ?? (typeof value === 'number' ? num(value) : value)}</span>
}

// Sel angka (D5): slot ikon 16px selalu ada di KIRI angka, jadi digit sejajar walau sebagian baris tanpa ikon.
export function NumCell({ value, icon, className, xstyle }: { value: ReactNode; icon?: ReactNode; className?: string; xstyle?: stylex.StyleXStyles }) {
  return (
    <span {...withClass(className, stylex.props(s.num, xstyle))}>
      <span data-slot="icon" className="inline-flex w-4 h-4 shrink-0 items-center justify-center">{icon}</span>
      {/* Garis dasar kotak = garis dasar angka (bukan dasar slot ikon kosong), jadi sejajar dengan sel teks di baris yang sama */}
      <span className="self-baseline">{value}</span>
    </span>
  )
}

// type/disabled ikut diterima supaya as="button" type="button" lolos typecheck
type RowProps = Omit<HTMLAttributes<HTMLElement>, 'title'> & Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'disabled'> & {
  lead?: ReactNode
  leadWidth?: string // lebar kolom lead tetap: '1rem' untuk titik/ikon (bawaan), '5rem' untuk badge teks
  title: ReactNode
  titleText?: string // teks penuh untuk title saat judul terpotong (otomatis bila title berupa string)
  emphasis?: boolean // semibold hanya untuk item terbuka/belum selesai (D2)
  meta?: ReactNode // biasanya <Meta items={...} />
  trail?: ReactNode // nilai utama rata kanan, tabular
  trailSub?: ReactNode // keterangan kecil di bawah trail
  tree?: 'mid' | 'last' // anak di bawah induk: siku garis rambut + indentasi 20px
  as?: ElementType
  href?: string
  xstyle?: stylex.StyleXStyles
}

// Baris daftar: grid [lead | judul+meta | trail]. Judul terpotong satu baris di elemen teksnya sendiri.
export function ListRow({ lead, leadWidth = '1rem', title, titleText, emphasis, meta, trail, trailSub, tree, as: As = 'div', className, xstyle, style, ...rest }: RowProps) {
  const present = (x: ReactNode) => x !== undefined && x !== null && x !== false && x !== ''
  const hasLead = present(lead)
  const hasTrail = present(trail) || present(trailSub)
  const cols = hasLead
    ? (hasTrail ? s.colsLeadTrail : s.colsLead)
    : (hasTrail ? s.colsTrail : s.colsOnly)
  const sp = stylex.props(s.row, cols, tree && (tree === 'mid' ? u.treeMid : u.treeLast), tree && s.tree, xstyle)
  return (
    <As
      {...rest}
      {...withClass(className, sp)}
      style={{ ...sp.style, ...(hasLead ? { '--lead': leadWidth } : null), ...style } as CSSProperties}
    >
      {hasLead && <span className="flex min-w-0 items-center">{lead}</span>}
      <span className="flex min-w-0 flex-col">
        <span
          className={cn('truncate text-body text-fg', emphasis && 'font-title')}
          title={titleText ?? (typeof title === 'string' ? title : undefined)}
        >
          {title}
        </span>
        {meta}
      </span>
      {hasTrail && (
        <span className="flex flex-col items-end whitespace-nowrap tabular-nums">
          {present(trail) && <span className="text-body text-fg">{trail}</span>}
          {present(trailSub) && <span className="text-caption text-muted">{trailSub}</span>}
        </span>
      )}
    </As>
  )
}

const s = stylex.create({
  // TODO(tw): call:arg:Identifier
  meta: { display: 'flex', minWidth: 0, alignItems: 'center', color: c.muted },
  // TODO(tw): call:conflict:overflow/whiteSpace
  minW0: { minWidth: 0 },
  // Titik mewarisi white-space dari Meta (Tailwind lama: hanya shrink di ponsel), jadi tanpa nowrap
  // TODO(tw): call:conflict:overflow/whiteSpace
  narrowLast: { whiteSpace: { default: 'nowrap', [bp.maxSm]: 'normal' } },
  // TODO(tw): call:arg:Identifier
  ticker: { display: 'inline-block', fontVariantNumeric: 'tabular-nums' },
  // TODO(tw): call:arg:Identifier
  num: { display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.25rem', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
  // TODO(tw): call:arg:Identifier
  row: { display: 'grid', alignItems: 'center', columnGap: '0.75rem' },
  // TODO(tw): value:gridTemplateColumns:var(--lead) minmax(0,1fr) auto
  colsLeadTrail: { gridTemplateColumns: 'var(--lead) minmax(0,1fr) auto' },
  // TODO(tw): value:gridTemplateColumns:var(--lead) minmax(0,1fr)
  colsLead: { gridTemplateColumns: 'var(--lead) minmax(0,1fr)' },
  // TODO(tw): value:gridTemplateColumns:minmax(0,1fr) auto
  colsTrail: { gridTemplateColumns: 'minmax(0,1fr) auto' },
  // TODO(tw): value:gridTemplateColumns:minmax(0,1fr)
  colsOnly: { gridTemplateColumns: 'minmax(0,1fr)' },
  // TODO(tw): call:arg:Identifier
  tree: { paddingLeft: '1.25rem' },
})

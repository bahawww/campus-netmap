import { Skeleton } from '@astryxdesign/core/Skeleton'
import * as stylex from '@stylexjs/stylex'
import { bp, c } from '../styles/app.stylex'
import { u } from '../styles/ui'

// Kerangka muat per layar: bentuknya meniru konten asli (grid 4px), tanpa dekorasi baru.
export function TableSkeleton({ rows = 5, cols = 4, label = 'Memuat tabel…' }: { rows?: number; cols?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} {...stylex.props(s.col2)}>
      <Skeleton width="100%" height={32} />
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} {...stylex.props(s.grid2)} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }, (_, c) => <Skeleton key={c} width="100%" height={36} />)}
        </div>
      ))}
      <span {...stylex.props(u.srOnly)}>{label}</span>
    </div>
  )
}

export function PanelSkeleton({ label = 'Memuat data…' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} {...stylex.props(s.panel)}>
      <Skeleton width="100%" height={36} />
      <div {...stylex.props(s.row2)}>
        <div {...stylex.props(s.grow)}><Skeleton width="100%" height={32} /></div>
        <div {...stylex.props(s.grow)}><Skeleton width="100%" height={32} /></div>
        <div {...stylex.props(s.grow)}><Skeleton width="100%" height={32} /></div>
      </div>
      <div {...stylex.props(s.cols3)}>
        <Skeleton width="100%" height={56} />
        <Skeleton width="100%" height={56} />
        <Skeleton width="100%" height={56} />
      </div>
      <Skeleton width="100%" height={64} />
      <Skeleton width="100%" height={64} />
      <Skeleton width="100%" height={64} />
      <span {...stylex.props(u.srOnly)}>{label}</span>
    </div>
  )
}

export function DeviceHistorySkeleton() {
  return (
    <div role="status" aria-label="Memuat riwayat perangkat" {...stylex.props(s.history)}>
      <div {...stylex.props(s.historyHead, s.gapBelow2)}>
        <Skeleton width={112} height={16} />
        <Skeleton width={64} height={16} />
      </div>
      <Skeleton width="100%" height={40} xstyle={s.gapBelow2} />
      <span {...stylex.props(u.srOnly)}>Memuat riwayat perangkat…</span>
    </div>
  )
}

export function MonitoringSkeleton() {
  return (
    <div role="status" aria-label="Memuat dashboard monitoring">
      <div {...stylex.props(s.kpis, s.gapBelow4)}>
        <Skeleton width="100%" height={96} />
        <Skeleton width="100%" height={96} />
        <Skeleton width="100%" height={96} />
        <Skeleton width="100%" height={96} />
      </div>
      <Skeleton width="100%" height={224} xstyle={s.gapBelow4} />
      <Skeleton width="100%" height={256} xstyle={s.gapBelow4} />
      <span {...stylex.props(u.srOnly)}>Memuat dashboard monitoring…</span>
    </div>
  )
}

// Kerangka daftar kartu gedung di bawah peta Ringkasan: memesan tinggi daftar supaya baris panel di bawahnya tidak melompat saat data tiba (CLS)
export function CardListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div aria-hidden="true" {...stylex.props(s.container)}>
      <div {...stylex.props(s.cards)}>
        {Array.from({ length: count }, (_, i) => <Skeleton key={i} width="100%" height={56} />)}
      </div>
    </div>
  )
}

const s = stylex.create({
  col2: { display: 'flex', flexDirection: 'column', gap: '0.5rem' },
  grid2: { display: 'grid', gap: '0.5rem' },
  panel: { display: 'flex', height: '100%', flexDirection: 'column', gap: '0.75rem', padding: '1rem' },
  row2: { display: 'flex', gap: '0.5rem' },
  grow: { flex: 1 },
  cols3: { display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: '0.5rem' },
  history: { marginTop: '1rem', borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: c.border, paddingTop: '0.75rem' },
  historyHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  kpis: {
    display: 'grid',
    gridTemplateColumns: { default: 'repeat(2,minmax(0,1fr))', [bp.sm]: 'repeat(4,minmax(0,1fr))' },
    gap: '0.75rem',
  },
  // space-y-N Tailwind: margin bawah di semua anak kecuali yang terakhir (span sr-only)
  gapBelow2: { marginBlockEnd: '0.5rem' },
  gapBelow4: { marginBlockEnd: '1rem' },
  container: { containerType: 'inline-size' },
  cards: {
    display: 'grid',
    gridTemplateColumns: { default: 'repeat(1,minmax(0,1fr))', '@container (width >= 28rem)': 'repeat(2,minmax(0,1fr))' },
    gap: '0.5rem',
  },
})

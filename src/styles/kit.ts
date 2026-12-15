// Gaya StyleX bersama untuk elemen native yang tetap dipakai (isian editor, pencarian, datalist, pegangan peta).
// Pengganti string kelas Tailwind di src/ui.ts dengan nama yang sama: className={hint} -> {...stylex.props(kit.hint)}.
// Anak langsung (dulu [&>input]:mt-1, [&>button]:flex-1) kini diberi gaya di anaknya sendiri: kit.labelField, kit.toolsItem.
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from './app.stylex'

export const kit = stylex.create({
  // Kolom cari: resep bilah atas (isian tersier tanpa garis, garis aksen saat fokus), satu bentuk cari di seluruh aplikasi
  search: {
    borderColor: { default: 'transparent', ':focus-visible': c.accent },
    backgroundColor: 'var(--fill-tertiary)',
  },
  // Isian native: token peran saja
  field: {
    minWidth: 0,
    width: '100%',
    borderRadius: r.pill,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: {
      default: c.borderStrong,
      ':enabled:hover': { default: null, [bp.hover]: 'color-mix(in oklab, var(--color-fg) 70%, transparent)' },
      ':focus-visible': c.accent,
      ':disabled': c.border,
      ':is([aria-invalid=true])': c.error,
    },
    backgroundColor: {
      default: c.bg,
      ':disabled': c.surface,
      ':is([aria-invalid=true])': 'color-mix(in oklab, var(--color-surface-error) 30%, transparent)',
    },
    color: { default: c.fg, ':disabled': c.subtle },
    '::placeholder': { color: c.subtle },
    transitionProperty: { default: 'background-color, border-color, color', [bp.reduce]: 'none' },
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent, ':is([aria-invalid=true]):focus-visible': c.error },
    cursor: { default: null, ':disabled': 'not-allowed' },
    opacity: { default: null, ':disabled': 0.7 },
    minHeight: { default: null, [bp.coarse]: '2.75rem' },
  },
  input: { height: r.ctlH, paddingInline: '0.75rem', fontSize: 'var(--text-body)', lineHeight: 'var(--text-body--line-height)' },
  select: { cursor: 'pointer' },
  check: { width: '1rem', height: '1rem', flexShrink: 0, cursor: 'pointer', accentColor: c.accent },
  range: { width: '100%', cursor: 'pointer', accentColor: c.accent },

  // Teks
  hint: { fontSize: 'var(--text-caption)', lineHeight: 1.625, color: c.muted },
  err: { fontSize: 'var(--text-caption)', lineHeight: 'var(--text-caption--line-height)', fontWeight: 'var(--font-weight-title)', color: c.error },
  h2: { marginTop: '1.25rem', marginBottom: '0.5rem', fontSize: 'var(--text-caption)', lineHeight: 'var(--text-caption--line-height)', fontWeight: 'var(--font-weight-title)', color: c.fg },
  h3: { marginTop: '0.75rem', marginBottom: '0.25rem', fontSize: 'var(--text-caption)', lineHeight: 'var(--text-caption--line-height)', fontWeight: 'var(--font-weight-title)', color: c.muted },
  label: { marginTop: '0.5rem', display: 'block', fontSize: 'var(--text-caption)', lineHeight: 'var(--text-caption--line-height)', color: c.muted },
  /** input/select/textarea langsung di dalam kit.label */
  labelField: { marginTop: '0.25rem' },
  chk: { marginBlock: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: 'var(--text-caption)', lineHeight: 'var(--text-caption--line-height)', color: c.muted, cursor: 'pointer' },
  kbd: {
    borderRadius: r.chip,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: c.border,
    backgroundColor: c.surface,
    paddingInline: '0.5rem',
    paddingBlock: 1,
    fontFamily: 'var(--font-mono)',
    fontSize: 'var(--text-micro)',
    lineHeight: 'var(--text-micro--line-height)',
    whiteSpace: 'nowrap',
    color: c.fg,
  },

  // Tata letak
  row: { marginBlock: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' },
  tools: { marginBlock: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' },
  /** tombol langsung di dalam kit.tools */
  toolsItem: { flex: 1 },
  grid2: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: '0.5rem' },

  // Daftar yang bisa diklik: kit.item + (terpilih ? kit.itemOn : kit.itemOff)
  item: { cursor: 'pointer', borderRadius: r.ctl, paddingInline: '0.75rem', paddingBlock: '0.5rem', fontSize: 'var(--text-body)', lineHeight: 'var(--text-body--line-height)', transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke', transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
  itemOn: { backgroundColor: c.surfaceAccent, color: c.accent, boxShadow: '0 0 0 1px color-mix(in oklab, var(--color-accent) 30%, transparent)' },
  itemOff: { color: c.fg, backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } } },
  sub: { marginTop: '0.125rem', display: 'block', fontSize: 'var(--text-caption)', lineHeight: 'var(--text-caption--line-height)', color: c.muted },

  // Bagian lipat (details): kit.section pada <details>, kit.summary pada <summary>; panah ▶ berputar saat [open]
  section: { marginTop: '1rem', borderTopWidth: 1, borderTopStyle: 'solid', borderColor: c.border, paddingTop: '0.75rem' }, // border-t border-(--c): warna di keempat sisi
  summary: {
    display: 'flex',
    cursor: 'pointer',
    listStyle: 'none',
    alignItems: 'center',
    gap: '0.5rem',
    fontSize: 'var(--text-body)',
    lineHeight: 'var(--text-body--line-height)',
    fontWeight: 'var(--font-weight-title)',
    color: { default: c.muted, ':hover': { default: null, [bp.hover]: c.fg } },
    userSelect: 'none',
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke', transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
    '::-webkit-details-marker': { display: 'none' },
    '::before': {
      content: '"▶"',
      display: 'inline-block',
      fontSize: 'var(--text-micro)',
      lineHeight: 'var(--text-micro--line-height)',
      color: c.subtle,
      transitionProperty: 'transform, translate, scale, rotate',
      transitionDuration: motion.fast,
      transitionTimingFunction: motion.ease,
      rotate: { default: null, [stylex.when.ancestor('[open]')]: '90deg' },
    },
  },

  // Chip filter (checkbox berlabel)
  chip: {
    display: 'inline-flex',
    cursor: 'pointer',
    alignItems: 'center',
    gap: '0.5rem',
    borderRadius: r.pill,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: { default: c.border, ':has(:checked)': 'color-mix(in oklab, var(--color-accent) 40%, transparent)' },
    backgroundColor: { default: c.bg, ':hover': { default: null, [bp.hover]: c.surface }, ':has(:checked)': c.surfaceAccent },
    paddingInline: '0.75rem',
    paddingBlock: '0.25rem',
    fontSize: 'var(--text-caption)',
    lineHeight: 'var(--text-caption--line-height)',
    fontWeight: 'var(--font-weight-title)',
    color: { default: c.fg, ':has(:checked)': c.accent },
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke', transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
  },

  // Status UP / DOWN
  stUp: { fontWeight: 'var(--font-weight-title)', color: c.success },
  stDown: { fontWeight: 'var(--font-weight-title)', color: c.error },
})

// Pegangan edit di atas peta (Marker): area sentuh diperbesar lewat ::after, layar sentuh lebih besar lagi.
// Pakai: stylex.props(handle.base, handle.ring, handle.vertex). mid tidak membesar saat hover: tambah handle.noScale.
export const handle = stylex.create({
  base: {
    position: 'relative',
    touchAction: 'none',
    scale: { default: null, ':hover': { default: null, [bp.hover]: '1.25' } },
    '::after': { content: '""', position: 'absolute', inset: { default: '-0.5rem', [bp.coarse]: '-1rem' }, borderRadius: r.pill },
  },
  noScale: { scale: null },
  ring: { boxShadow: '0 0 0 1px var(--color-border-strong)' },
  vertex: { width: '0.875rem', height: '0.875rem', cursor: 'grab', borderRadius: r.pill, borderWidth: 2, borderStyle: 'solid', borderColor: c.sigSelect, backgroundColor: c.bg },
  mid: { width: '0.625rem', height: '0.625rem', cursor: 'copy', borderRadius: r.pill, backgroundColor: 'color-mix(in oklab, var(--color-sig-select) 35%, transparent)' },
  resize: { width: '0.875rem', height: '0.875rem', cursor: 'nwse-resize', borderWidth: 2, borderStyle: 'solid', borderColor: c.bg, backgroundColor: c.sigSelect },
  rotate: { width: '1.125rem', height: '1.125rem', cursor: 'grab', borderRadius: r.pill, borderWidth: 2, borderStyle: 'solid', borderColor: c.bg, backgroundColor: c.fg },
  move: { width: '1.5rem', height: '1.5rem', cursor: 'move', borderRadius: r.pill, borderWidth: 2, borderStyle: 'solid', borderColor: c.bg, backgroundColor: 'color-mix(in oklab, var(--color-sig-select) 60%, transparent)' },
  dev: { width: '1.625rem', height: '1.625rem', cursor: 'move', borderRadius: r.pill, borderWidth: 3, borderStyle: 'solid', borderColor: c.sigSelect, backgroundColor: 'color-mix(in oklab, var(--color-sig-select) 20%, transparent)' },
})

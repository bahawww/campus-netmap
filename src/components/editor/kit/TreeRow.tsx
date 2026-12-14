import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { ChevronRight, type Icon } from '../../../icons'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../../styles/app.stylex'
import { fw, t, u } from '../../../styles/ui'
import { k } from './base'
import { rowMarker } from './marker.stylex'

export interface TreeRowProps {
  /** kedalaman, mulai 1 */
  level: number
  icon?: Icon
  label: string
  /** meta kanan mono 11 px, mis. "96 m²" */
  meta?: string
  selected?: boolean
  /** undefined = daun; boolean = baris induk */
  expanded?: boolean
  dim?: boolean
  /** penanda keadaan yang selalu tampil (titik peringatan, gembok, mata tertutup) */
  status?: ReactNode
  /** roving tabindex: pemakai memberi 0 pada satu baris saja; bawaan 0 */
  tabIndex?: 0 | -1
  /** kunci baris untuk pemakai yang memindahkan fokus lewat DOM */
  rowKey?: string
  /** aksi hover/fokus (mata, gembok): IconButton kecil; tampil saat hover atau fokus di dalam baris */
  actions?: ReactNode
  onSelect: (e: MouseEvent | KeyboardEvent) => void
  onToggle?: () => void
}

// Satu baris Lapisan: 30 px, indent 14 px per level. Panah kanan/kiri membuka/menutup, Enter/Spasi memilih.
export function TreeRow({ level, icon: Ic, label, meta, selected = false, expanded, dim, status, tabIndex = 0, rowKey, actions, onSelect, onToggle }: TreeRowProps) {
  const parent = expanded !== undefined
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(e) }
    else if (parent && ((e.key === 'ArrowRight' && !expanded) || (e.key === 'ArrowLeft' && expanded))) { e.preventDefault(); onToggle?.() }
  }
  return (
    <div
      role="treeitem"
      tabIndex={tabIndex}
      data-key={rowKey}
      aria-level={level}
      aria-selected={selected}
      aria-expanded={parent ? expanded : undefined}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      style={{ paddingLeft: 8 + (level - 1) * 14 }}
      {...stylex.props(rowMarker, s.row, t.body, k.colors, k.ringIn, selected ? [s.sel, fw.title] : [s.hov, dim ? s.dim : s.fg])}
    >
      {parent
        ? <span aria-hidden onClick={(e) => { e.stopPropagation(); onToggle?.() }} {...stylex.props(s.hit)}><ChevronRight {...stylex.props(k.i16, k.shrink, k.muted, k.turnFast, expanded && k.open)} /></span>
        : <span aria-hidden {...stylex.props(k.i16, k.shrink)} />}
      {Ic && <Ic aria-hidden {...stylex.props(k.i16, k.shrink, selected ? s.accent : k.muted)} />}
      <span {...stylex.props(s.label, u.truncate)} title={label}>{label}</span>
      {status}
      {actions && <span onClick={(e) => e.stopPropagation()} {...stylex.props(s.actions)}>{actions}</span>}
      {meta && <span {...stylex.props(s.meta, t.micro, !!actions && s.metaHide)}>{meta}</span>}
    </div>
  )
}

const s = stylex.create({
  row: { display: 'flex', height: { default: 30, [bp.coarse]: '2.75rem' }, cursor: 'pointer', alignItems: 'center', gap: '0.5rem', borderRadius: r.ctl, paddingRight: '0.5rem' },
  sel: { backgroundColor: c.surfaceAccent, color: c.accent },
  hov: { backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } } },
  dim: { color: c.muted },
  fg: { color: c.fg },
  accent: { color: c.accent },
  hit: { display: 'grid', width: { default: '1rem', [bp.coarse]: '2.75rem' }, height: { default: '1rem', [bp.coarse]: '2.75rem' }, flexShrink: 0, placeItems: 'center' },
  label: { minWidth: 0, flex: 1 },
  actions: {
    display: {
      default: 'none',
      [bp.coarse]: 'flex',
      [stylex.when.ancestor(':hover', rowMarker)]: { default: null, [bp.hover]: 'flex' },
      [stylex.when.ancestor(':focus-within', rowMarker)]: 'flex',
    },
    flexShrink: 0, alignItems: 'center', gap: '0.125rem', color: c.muted,
  },
  meta: { flexShrink: 0, fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums', color: c.muted },
  metaHide: {
    display: {
      default: null,
      [bp.coarse]: 'none',
      [stylex.when.ancestor(':hover', rowMarker)]: { default: null, [bp.hover]: 'none' },
      [stylex.when.ancestor(':focus-within', rowMarker)]: 'none',
    },
  },
})

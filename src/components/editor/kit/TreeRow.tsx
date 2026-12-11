import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { ChevronRight, type Icon } from '../../../icons'
import { cx } from '../../../ui'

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
      className={cx(
        'group/row flex h-[30px] cursor-pointer items-center gap-2 rounded-ctl pr-2 text-body transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--color-accent) pointer-coarse:h-11',
        selected ? 'bg-(--color-surface-accent) font-title text-(--color-accent)' : cx('hover:bg-(--color-surface)', dim ? 'text-(--color-muted)' : 'text-(--color-fg)'),
      )}
    >
      {parent
        ? <span aria-hidden onClick={(e) => { e.stopPropagation(); onToggle?.() }} className="grid size-4 shrink-0 place-items-center pointer-coarse:size-11"><ChevronRight className={cx('size-4 shrink-0 text-(--color-muted) transition-transform duration-(--motion-dur-fast) motion-reduce:transition-none', expanded && 'rotate-90')} /></span>
        : <span aria-hidden className="size-4 shrink-0" />}
      {Ic && <Ic aria-hidden className={cx('size-4 shrink-0', selected ? 'text-(--color-accent)' : 'text-(--color-muted)')} />}
      <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
      {status}
      {actions && <span onClick={(e) => e.stopPropagation()} className="hidden shrink-0 items-center gap-0.5 text-(--color-muted) pointer-coarse:flex group-hover/row:flex group-focus-within/row:flex">{actions}</span>}
      {meta && <span className={cx('shrink-0 font-mono text-micro tabular-nums text-(--color-muted)', !!actions && 'group-hover/row:hidden group-focus-within/row:hidden pointer-coarse:hidden')}>{meta}</span>}
    </div>
  )
}

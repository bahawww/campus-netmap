import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { ChevronRight, type Icon } from '../../../icons'
import { cn } from '../../../ui/cn'

export interface TreeRowProps {
  /** kedalaman, mulai 1 */
  level: number
  icon?: Icon
  label: string
  /** meta kanan 12 px angka tabular, mis. "96 m²" */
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

// Satu baris Lapisan: 32 px, radius 8, teks 13. Anak (level 2) sejajar ikon induknya. Panah kanan/kiri membuka/menutup, Enter/Spasi memilih.
export function TreeRow({ level, icon: Ic, label, meta, selected = false, expanded, dim, status, tabIndex = 0, rowKey, actions, onSelect, onToggle }: TreeRowProps) {
  const parent = expanded !== undefined
  const child = !parent && level > 1 // anak: tanpa ruang chevron, ikon sejajar ikon induk
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(e) }
    else if (parent && ((e.key === 'ArrowRight' && !expanded) || (e.key === 'ArrowLeft' && expanded))) {
      e.preventDefault()
      e.stopPropagation()
      e.nativeEvent?.stopPropagation?.()
      onToggle?.()
    }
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
      style={{ paddingLeft: child ? 8 + (level - 1) * 24 : 8 }}
      className={cn(
        'group/row flex h-8 coarse:h-11 cursor-pointer items-center gap-2 rounded-inset pr-2 text-caption',
        'transition-colors duration-fast ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive',
        selected ? 'bg-surface-selected text-interactive font-emphasis' : cn('hover:bg-surface-subtle', dim ? 'text-fg-subtle' : 'text-fg'),
      )}
    >
      {parent
        ? <span aria-hidden onClick={(e) => { e.stopPropagation(); onToggle?.() }} className="grid w-4 h-4 shrink-0 place-items-center coarse:w-11 coarse:h-11"><ChevronRight className={cn('w-4 h-4 shrink-0 text-fg-subtle transition-transform duration-fast motion-reduce:transition-none', expanded && 'rotate-90')} /></span>
        : !child && <span aria-hidden className="w-4 h-4 shrink-0" />}
      {Ic && <Ic aria-hidden className={cn('w-4 h-4 shrink-0', selected ? 'text-interactive' : 'text-fg-subtle')} />}
      <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
      {status}
      {actions && <span onClick={(e) => e.stopPropagation()} className={cn('shrink-0 items-center gap-1', selected ? 'flex text-interactive' : 'hidden text-fg-subtle coarse:flex group-hover/row:flex group-focus-within/row:flex')}>{actions}</span>}
      {meta && <span className={cn('shrink-0 tabular-nums slashed-zero text-fg-subtle text-caption', !!actions && (selected ? 'hidden' : 'coarse:hidden group-hover/row:hidden group-focus-within/row:hidden'))}>{meta}</span>}
    </div>
  )
}

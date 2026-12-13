import { useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Eye, EyeOff, Lock, Unlock } from '../../../icons'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import * as stylex from '@stylexjs/stylex'
import { bp, c } from '../../../styles/app.stylex'
import { TreeRow } from '../kit'
import { rowMarker } from '../kit/marker.stylex'
import { ICONS } from './icons'
import type { TNode } from './model'

export interface TreeProps {
  label: string
  nodes: TNode[]
  selected: ReadonlySet<string>
  onActivate: (n: TNode, e: MouseEvent | KeyboardEvent) => void
  onToggle: (n: TNode) => void
  onEye?: (n: TNode) => void
  onLock?: (n: TNode) => void
}

const HINT_VIEW = 'Hanya berlaku di tampilanmu, tersimpan di browser ini'

function Status({ n }: { n: TNode }) {
  if (!n.issue && !n.hidden && !n.locked) return null
  return (
    <span {...stylex.props(s.status)}>
      {n.issue && <span role="img" aria-label={n.issue === 'err' ? 'Ada masalah' : 'Ada saran'} {...stylex.props(s.dot, n.issue === 'err' ? s.err : s.warn)} />}
      {n.hidden && <EyeOff aria-label="Disembunyikan" size={14} {...stylex.props(s.mark, s.quiet)} />}
      {n.locked && <Lock aria-label="Terkunci" size={14} {...stylex.props(s.mark, s.quiet)} />}
    </span>
  )
}

/** Pohon role="tree": satu tab-stop (roving), ↑/↓/Home/End pindah fokus, ← ke induk, → ke anak pertama, Enter memilih. */
export function Tree({ label, nodes, selected, onActivate, onToggle, onEye, onLock }: TreeProps) {
  const [active, setActive] = useState('')
  const stop = nodes.some((n) => n.key === active) ? active : nodes.find((n) => selected.has(n.id ?? ''))?.key ?? nodes[0]?.key
  const focusKey = (root: HTMLElement, key: string) => {
    setActive(key)
    ;(Array.from(root.querySelectorAll<HTMLElement>('[role="treeitem"]')).find((el) => el.dataset.key === key))?.focus()
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
    const i = nodes.findIndex((n) => n.key === (e.target as HTMLElement).dataset.key)
    if (i < 0) return
    const n = nodes[i]
    let to = -1
    if (e.key === 'ArrowDown') to = i + 1
    else if (e.key === 'ArrowUp') to = i - 1
    else if (e.key === 'Home') to = 0
    else if (e.key === 'End') to = nodes.length - 1
    else if (e.key === 'ArrowRight' && n.expanded) to = i + 1
    else if (e.key === 'ArrowLeft') for (let j = i - 1; j >= 0 && to < 0; j--) if (nodes[j].level < n.level) to = j
    if (to < 0 || to >= nodes.length) return
    e.preventDefault()
    focusKey(e.currentTarget, nodes[to].key)
  }
  return (
    <div role="tree" aria-label={label} aria-multiselectable onKeyDown={onKeyDown} onFocus={(e) => { const k = (e.target as HTMLElement).dataset.key; if (k) setActive(k) }} {...stylex.props(s.tree)}>
      {nodes.map((n) => {
        const grp = n.kind === 'group'
        const canEye = (grp && n.group !== 'view') || n.kind === 'cat'
        const canLock = canEye || (n.kind === 'room' && n.cat !== undefined)
        const actions = onEye && onLock && canLock ? (
          <>
            {canEye && <ToggleButton size="sm" xstyle={s.touch} isIconOnly isPressed={!n.hidden} label={`Tampilkan ${n.label}`} tooltip={HINT_VIEW} icon={n.hidden ? <EyeOff aria-hidden size={16} /> : <Eye aria-hidden size={16} />} onPressedChange={() => onEye(n)} />}
            <ToggleButton size="sm" xstyle={s.touch} isIconOnly isPressed={!!n.locked} label={`Kunci ${n.label}`} tooltip={n.kind === 'room' ? 'Kunci ruangan (L), ikut data' : HINT_VIEW} icon={n.locked ? <Lock aria-hidden size={16} /> : <Unlock aria-hidden size={16} />} onPressedChange={() => onLock(n)} />
          </>
        ) : undefined
        return (
          <TreeRow
            key={n.key}
            rowKey={n.key}
            tabIndex={n.key === stop ? 0 : -1}
            level={n.level}
            icon={n.icon ? ICONS[n.icon] : undefined}
            label={n.label}
            meta={n.meta}
            dim={n.dim}
            expanded={grp ? n.expanded : undefined}
            selected={n.id ? selected.has(n.id) : false}
            status={<Status n={n} />}
            actions={actions}
            onSelect={(e) => onActivate(n, e)}
            onToggle={() => onToggle(n)}
          />
        )
      })}
    </div>
  )
}

const s = stylex.create({
  tree: { display: 'flex', flexDirection: 'column', gap: 1 },
  status: { display: 'flex', flexShrink: 0, alignItems: 'center', gap: '0.375rem' },
  dot: { width: '0.375rem', height: '0.375rem', borderRadius: 'calc(infinity * 1px)' },
  err: { backgroundColor: c.error },
  warn: { backgroundColor: c.warning },
  mark: { width: '0.875rem', height: '0.875rem', color: c.muted },
  // sembunyi saat baris di-hover/difokus: aksi mata/gembok menggantikan penanda
  quiet: {
    display: {
      default: null,
      [stylex.when.ancestor(':hover', rowMarker)]: { default: null, [bp.hover]: 'none' },
      [stylex.when.ancestor(':focus-within', rowMarker)]: 'none',
    },
  },
  // default 0 = min-width bawaan Astryx; null akan menghapusnya
  touch: { minHeight: { default: null, [bp.coarse]: '2.75rem' }, minWidth: { default: 0, [bp.coarse]: '2.75rem' } },
})

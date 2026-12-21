import { useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Eye, EyeOff, Lock, Unlock } from '../../../icons'
import { ToggleButton } from '../../../ui'
import { TreeRow } from '../kit'
import { ICONS } from './icons'
import type { GroupId, IconKey, TNode } from './model'

const GROUP_ICON: Record<GroupId, IconKey> = { room: 'room', door: 'door', device: 'server', link: 'link', view: 'label' }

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
    <span className="flex shrink-0 items-center gap-2">
      {n.issue && <span role="img" aria-label={n.issue === 'err' ? 'Ada masalah' : 'Ada saran'} className={n.issue === 'err' ? 'h-2 w-2 rounded-pill bg-status-danger-dot' : 'h-2 w-2 rounded-pill bg-status-warn-dot'} />}
      {n.hidden && <EyeOff aria-label="Disembunyikan" size={14} className="h-3.5 w-3.5 shrink-0 text-fg-subtle group-hover/row:hidden group-focus-within/row:hidden" />}
      {n.locked && <Lock aria-label="Terkunci" size={14} className="h-3.5 w-3.5 shrink-0 text-fg-subtle group-hover/row:hidden group-focus-within/row:hidden" />}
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
    const isArrow = e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'ArrowLeft'
    if (isArrow) { e.stopPropagation(); e.nativeEvent?.stopPropagation?.() }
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
    <div role="tree" aria-label={label} aria-multiselectable onKeyDown={onKeyDown} onFocus={(e) => { const k = (e.target as HTMLElement).dataset.key; if (k) setActive(k) }} className="flex flex-col gap-px">
      {nodes.map((n) => {
        const grp = n.kind === 'group'
        const canEye = (grp && n.group !== 'view') || n.kind === 'cat'
        const canLock = canEye || (n.kind === 'room' && n.cat !== undefined)
        const actions = onEye && onLock && canLock ? (
          <>
            {canEye && <ToggleButton size="sm" className="min-w-0 text-current coarse:min-h-11 coarse:min-w-11" isIconOnly isPressed={!n.hidden} label={`Tampilkan ${n.label}`} tooltip={HINT_VIEW} icon={n.hidden ? <EyeOff aria-hidden size={16} /> : <Eye aria-hidden size={16} />} onPressedChange={() => onEye(n)} />}
            <ToggleButton size="sm" className="min-w-0 text-current coarse:min-h-11 coarse:min-w-11" isIconOnly isPressed={!!n.locked} label={`Kunci ${n.label}`} tooltip={n.kind === 'room' ? 'Kunci ruangan (L), ikut data' : HINT_VIEW} icon={n.locked ? <Lock aria-hidden size={16} /> : <Unlock aria-hidden size={16} />} onPressedChange={() => onLock(n)} />
          </>
        ) : undefined
        return (
          <TreeRow
            key={n.key}
            rowKey={n.key}
            tabIndex={n.key === stop ? 0 : -1}
            level={n.level}
            icon={n.icon ? ICONS[n.icon] : grp && n.group ? ICONS[GROUP_ICON[n.group]] : undefined}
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

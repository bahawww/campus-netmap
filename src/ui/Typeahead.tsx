import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { cn } from './cn'
import { FIELD_SKIN, Field, StatusIcon, fieldBorder, type FieldStatus } from './formField'
import { FOCUS, HEIGHT, type ControlSize } from './control'
import { Popup } from './popup'
import { X } from '../icons'

// Tipe sama dengan @astryxdesign/core/Typeahead (CommandPalette mengimpornya).
export interface SearchableItem<TAuxData = unknown> {
  id: string
  label: string
  action?: ReactNode
  element?: ReactNode
  auxiliaryData?: TAuxData
}
export interface SearchContext<T extends SearchableItem = SearchableItem> {
  /** Sumber bertahap: ganti hasil yang tampil selagi pencarian masih berjalan. */
  update(items: T[]): void
}
export interface SearchSource<T extends SearchableItem = SearchableItem> {
  search(query: string, context?: SearchContext<T>): Promise<T[]> | T[]
  bootstrap(): Promise<T[]> | T[]
  cancel?(): void
}

export type TypeaheadProps<T extends SearchableItem> = {
  label: string
  size?: ControlSize
  searchSource: SearchSource<T>
  value: T | null
  onChange: (item: T | null) => void
  renderItem?: (item: T) => ReactNode
  placeholder?: string
  isLabelHidden?: boolean
  description?: string
  isRequired?: boolean
  isDisabled?: boolean
  status?: FieldStatus
  startIcon?: ReactNode
  width?: string | number
  hasClear?: boolean
  hasAutoFocus?: boolean
  /** Tampilkan `bootstrap()` saat fokus, sebelum ada ketikan. */
  hasEntriesOnFocus?: boolean
  maxMenuItems?: number
  minQueryLength?: number
  emptySearchText?: ReactNode
  debounceMs?: number
  onChangeQuery?: (query: string) => void
  onOpenChange?: (isOpen: boolean) => void
  className?: string
}

export function Typeahead<T extends SearchableItem>({ label, size = 'md', searchSource, value, onChange, renderItem, placeholder, isLabelHidden, description, isRequired, isDisabled, status, startIcon, width, hasClear, hasAutoFocus, hasEntriesOnFocus, maxMenuItems = 8, minQueryLength = 1, emptySearchText, debounceMs = 150, onChangeQuery, onOpenChange, className }: TypeaheadProps<T>) {
  const id = useId()
  const list = `${id}-list`
  const [query, setQuery] = useState<string | null>(null) // null = tidak sedang mengetik, tampilkan value
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<T[]>([])
  const [loaded, setLoaded] = useState(false)
  const [active, setActive] = useState(0)
  const anchor = useRef<HTMLDivElement>(null)
  const seq = useRef(0)
  const setOpenBoth = (o: boolean) => { setOpen(o); onOpenChange?.(o) }

  useEffect(() => {
    if (!open) return
    const q = query ?? ''
    const my = ++seq.current
    const show = (r: T[]) => { if (my === seq.current) { setItems(r.slice(0, maxMenuItems)); setLoaded(true); setActive(0) } }
    if (q.length < minQueryLength) {
      if (!hasEntriesOnFocus || q.length > 0) { show([]); return }
      Promise.resolve(searchSource.bootstrap()).then(show)
      return
    }
    const timer = setTimeout(() => {
      searchSource.cancel?.()
      Promise.resolve(searchSource.search(q, { update: show })).then(show)
    }, debounceMs)
    return () => clearTimeout(timer)
  }, [open, query]) // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (it: T) => { onChange(it); setQuery(null); setOpenBoth(false) }
  const text = query ?? value?.label ?? ''
  const showEmpty = open && loaded && items.length === 0 && (query ?? '').length >= minQueryLength
  const errId = `${id}-err`
  return (
    <Field size={size} label={label} htmlFor={`${id}-input`} isLabelHidden={isLabelHidden} isRequired={isRequired} description={description} status={status} errId={errId} width={width} className={className}>
      <div ref={anchor} className={cn(FIELD_SKIN, HEIGHT[size], 'bg-surface', fieldBorder(!!status), isDisabled && 'opacity-50')}>
        {startIcon && <span aria-hidden="true" className="flex shrink-0 text-muted">{startIcon}</span>}
        <input
          id={`${id}-input`}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? list : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open && items[active] ? `${list}-${active}` : undefined}
          aria-required={isRequired || undefined}
          aria-invalid={status ? true : undefined}
          aria-describedby={status ? errId : undefined}
          autoComplete="off"
          autoFocus={hasAutoFocus}
          disabled={isDisabled}
          placeholder={placeholder}
          value={text}
          onFocus={() => { if (hasEntriesOnFocus) setOpenBoth(true) }}
          onChange={(e) => { setQuery(e.target.value); onChangeQuery?.(e.target.value); if (!open) setOpenBoth(true); if (value && e.target.value !== value.label) onChange(null) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) setOpenBoth(true); else setActive((a) => Math.min(items.length - 1, a + 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
            else if (e.key === 'Enter' && open && items[active]) { e.preventDefault(); pick(items[active]) }
            else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpenBoth(false) }
          }}
          className="h-5 coarse:h-full min-w-0 flex-1 bg-transparent text-secondary text-fg outline-none placeholder:text-subtle disabled:cursor-not-allowed coarse:text-coarse"
        />
        {hasClear && text && !isDisabled && (
          <button type="button" aria-label={`Hapus ${label}`} onClick={() => { setQuery(null); onChange(null); onChangeQuery?.('') }} className={cn('flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-pill text-border-strong hover:bg-fill-tertiary', FOCUS)}>
            <X aria-hidden="true" className="size-4 shrink-0" />
          </button>
        )}
        {status && <StatusIcon />}
      </div>
      {open && (items.length > 0 || showEmpty) && (
        <Popup anchor={anchor} onDismiss={() => setOpenBoth(false)}>
          <div id={list} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto p-1">
            {items.length === 0 && <div role="status" className="px-2 py-3 text-center text-secondary text-muted">{emptySearchText ?? 'Hasil tidak ditemukan'}</div>}
            {items.map((it, i) => (
              <div key={it.id} id={`${list}-${i}`} role="option" aria-selected={value?.id === it.id} onPointerMove={() => setActive(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(it)}
                className={cn('flex w-full cursor-pointer items-center gap-2 rounded-ctl px-2 text-secondary select-none coarse:text-coarse', size === 'md' ? 'h-9 coarse:h-10' : 'h-7 coarse:h-8', i === active && 'bg-fill-tertiary')}>
                {renderItem ? renderItem(it) : it.label}
              </div>
            ))}
          </div>
        </Popup>
      )}
    </Field>
  )
}

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { cn } from './cn'
import { CLEAR_BTN, FIELD_INPUT, FIELD_SKIN, Field, describedBy, fieldSize, fieldState, type FieldStatus } from './formField'
import { FOCUS, type ControlSize } from './control'
import { Popup } from './popup'
import { MENU_ROW } from './Popover'
import { X } from '../icons'

// Tipe sama dengan Typeahead pustaka lama (CommandPalette mengimpornya).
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
  const descId = `${id}-hint`
  const s = fieldSize(size, { icon: !!startIcon, pr: hasClear && 'pr-2' })
  return (
    <Field label={label} htmlFor={`${id}-input`} isLabelHidden={isLabelHidden} isRequired={isRequired} description={description} descId={descId} status={status} errId={errId} width={width} className={className}>
      <div ref={anchor} className={cn(FIELD_SKIN, s.h, s.pad, s.text, fieldState({ error: !!status, disabled: isDisabled, within: true }))}>
        {startIcon && <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center text-fg-subtle">{startIcon}</span>}
        <input
          id={`${id}-input`}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? list : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open && items[active] ? `${list}-${active}` : undefined}
          aria-required={isRequired || undefined}
          aria-invalid={status ? true : undefined}
          aria-describedby={describedBy(description !== undefined && descId, !!status && errId)}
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
          className={FIELD_INPUT}
        />
        {hasClear && text && !isDisabled && (
          <button type="button" aria-label={`Hapus ${label}`} onClick={() => { setQuery(null); onChange(null); onChangeQuery?.('') }} className={cn(CLEAR_BTN, FOCUS)}>
            <X aria-hidden="true" className="size-4 shrink-0" />
          </button>
        )}
      </div>
      {open && (items.length > 0 || showEmpty) && (
        <Popup anchor={anchor} onDismiss={() => setOpenBoth(false)}>
          <div id={list} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto">
            {items.length === 0 && <div role="status" className="px-3 py-4 text-center text-caption text-fg-muted">{emptySearchText ?? 'Hasil tidak ditemukan'}</div>}
            {items.map((it, i) => (
              <div key={it.id} id={`${list}-${i}`} role="option" aria-selected={value?.id === it.id} data-highlighted={i === active ? '' : undefined} onPointerMove={() => setActive(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(it)}
                className={cn(MENU_ROW, value?.id === it.id && 'font-emphasis')}>
                {renderItem ? renderItem(it) : <span className="min-w-0 flex-1 truncate py-1">{it.label}</span>}
              </div>
            ))}
          </div>
        </Popup>
      )}
    </Field>
  )
}

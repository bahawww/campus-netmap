import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import * as RS from '@radix-ui/react-select'
import { cn } from './cn'
import { FOCUS, HEIGHT, type ControlSize } from './control'
import { Field, StatusIcon, fieldBorder, type FieldStatus } from './formField'
import { Popup } from './popup'
import { Check, ChevronDown, Search, X } from '../icons'

export type SelectorOption = { value: string; label: string; isDisabled?: boolean }

// Radix menolak Item value="" (itu "kosongkan pilihan"), sedangkan app memakai '' sebagai opsi sah ("Bawaan").
const EMPTY = '\u0000empty'
const enc = (v: string) => (v === '' ? EMPTY : v)
const dec = (v: string) => (v === EMPTY ? '' : v)

export type SelectorProps = {
  label: string
  size: ControlSize
  /** input = isian berisi; ghost = tanpa isi sampai disorot (bilah atas). */
  variant?: 'input' | 'ghost'
  /** undefined = belum memilih (tampilkan placeholder). */
  value: string | undefined
  onChange: (value: string) => void
  options: SelectorOption[]
  placeholder?: string
  isLabelHidden?: boolean
  width?: string | number
  /** Ganti teks nilai terpilih di pemicu. */
  renderValue?: () => ReactNode
  status?: FieldStatus
  isRequired?: boolean
  isDisabled?: boolean
  /** Kotak cari di dalam daftar; opsi disaring tanpa membedakan huruf besar/kecil. */
  hasSearch?: boolean
  searchPlaceholder?: string
  emptySearchText?: ReactNode
  className?: string
}

const OPTION = 'flex w-full cursor-pointer items-center justify-between gap-2 rounded-ctl px-2 text-secondary select-none data-disabled:cursor-not-allowed data-disabled:opacity-50 coarse:text-coarse'
const OPT_H: Record<ControlSize, string> = { md: 'h-9 coarse:h-10', sm: 'h-7 coarse:h-8' }
const PANEL = 'rounded-card border border-hairline bg-surface text-fg shadow-3'

function triggerClasses(size: ControlSize, variant: 'input' | 'ghost', error: boolean) {
  return cn(
    'relative z-1 flex w-full cursor-pointer items-center justify-between gap-2 rounded-pill border px-3 text-secondary text-fg coarse:text-coarse disabled:cursor-not-allowed disabled:opacity-50',
    'data-placeholder:text-muted',
    variant === 'input' ? cn('bg-surface', fieldBorder(error)) : 'border-0 font-ctl enabled:hover:bg-fill-tertiary',
    HEIGHT[size],
    FOCUS,
  )
}

const ROW: Record<ControlSize, number> = { md: 36, sm: 28 }
const ROW_COARSE: Record<ControlSize, number> = { md: 40, sm: 32 }

export function Selector(p: SelectorProps) {
  const [overlap, setOverlap] = useState(0) // Astryx: daftar menimpa pemicu, baris terpilih sejajar tepi atas pemicu
  const trig = useRef<HTMLButtonElement>(null)
  const { label, size, variant = 'input', value, onChange, options, placeholder, isLabelHidden, width, renderValue, status, isRequired, isDisabled, hasSearch, className } = p
  const id = useId()
  const errId = `${id}-err`
  return (
    <Field size={size} label={label} labelId={`${id}-label`} htmlFor={`${id}-trigger`} isLabelHidden={isLabelHidden} isRequired={isRequired} status={status} errId={errId} width={width} className={className}>
      {hasSearch
        ? <SearchSelect {...p} id={id} errId={errId} />
        : (
          <RS.Root value={value === undefined ? '' : enc(value)} onValueChange={(v) => onChange(dec(v))} required={isRequired} disabled={isDisabled} onOpenChange={(o) => {
            if (!o) return
            const coarse = window.matchMedia('(pointer: coarse)').matches
            const row = (coarse ? ROW_COARSE : ROW)[size]
            const h = trig.current?.offsetHeight ?? 0
            // fine: baris terpilih sejajar tepi atas pemicu (md +1 px); coarse: baris terpilih sejajar tengah pemicu (diukur dari Astryx)
            setOverlap(5 - (coarse ? (h - row) / 2 : size === 'md' ? 1 : 0) + Math.max(0, options.findIndex((x) => x.value === value)) * row + h)
          }}>
            <RS.Trigger ref={trig} id={`${id}-trigger`} aria-labelledby={`${id}-label`} aria-invalid={status ? true : undefined} aria-describedby={status ? errId : undefined} className={triggerClasses(size, variant, !!status)}>
              <span className="min-w-0 flex-1 truncate text-left"><RS.Value placeholder={placeholder ?? 'Pilih…'}>{renderValue?.()}</RS.Value></span>
              <RS.Icon>{status ? <StatusIcon /> : <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-border-strong" />}</RS.Icon>
            </RS.Trigger>
            <RS.Portal>
              <RS.Content position="popper" align="start" sideOffset={-overlap} collisionPadding={8} className={cn('z-40 max-h-72 overflow-hidden', PANEL)} style={{ width: 'var(--radix-select-trigger-width)' }}>
                <RS.Viewport className="py-1 px-list">
                  {options.map((o) => (
                    <RS.Item key={o.value} value={enc(o.value)} disabled={o.isDisabled} className={cn(OPTION, OPT_H[size], 'nm-sel-item data-highlighted:bg-fill-tertiary data-highlighted:outline-none')}>
                      <RS.ItemText>{o.label}</RS.ItemText>
                      <RS.ItemIndicator><Check aria-hidden="true" className="size-4 shrink-0 text-cta" /></RS.ItemIndicator>
                    </RS.Item>
                  ))}
                </RS.Viewport>
              </RS.Content>
            </RS.Portal>
          </RS.Root>
        )}
    </Field>
  )
}

function SearchSelect({ id, errId, label, size, variant = 'input', value, onChange, options, placeholder, renderValue, status, isDisabled, searchPlaceholder, emptySearchText }: SelectorProps & { id: string; errId: string }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const [nav, setNav] = useState(false) // sorotan baru tampil setelah papan ketik/pointer dipakai
  const anchor = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = `${id}-list`
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase()
    return n ? options.filter((o) => o.label.toLowerCase().includes(n)) : options
  }, [options, q])
  const close = (refocus: boolean) => { setOpen(false); setQ(''); if (refocus) trigger.current?.focus() }
  const pick = (o: SelectorOption) => { if (o.isDisabled) return; onChange(o.value); close(true) }
  const move = (dir: 1 | -1, from = active < 0 && dir < 0 ? shown.length : active) => {
    setNav(true)
    for (let i = from + dir; i >= 0 && i < shown.length; i += dir) if (!shown[i].isDisabled) return setActive(i)
  }
  useEffect(() => { // buka: sorot opsi terpilih, atau yang pertama aktif
    if (!open) return
    setNav(false)
    setActive(q ? Math.max(0, shown.findIndex((o) => !o.isDisabled)) : -1) // tanpa ketikan: tak ada sorotan sampai papan ketik/pointer
  }, [open, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const selected = options.find((o) => o.value === value)
  return (
    <div ref={anchor} className={triggerClasses(size, variant, !!status).replace('cursor-pointer', '')}>
      <button
        ref={trigger}
        id={`${id}-trigger`}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? list : undefined}
        aria-labelledby={`${id}-label`}
        aria-invalid={status ? true : undefined}
        aria-describedby={status ? errId : undefined}
        disabled={isDisabled}
        data-placeholder={selected || renderValue ? undefined : ''}
        onClick={() => (open ? close(false) : setOpen(true))}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true) } }}
        className={cn('flex h-full min-w-0 flex-1 cursor-pointer items-center truncate text-left outline-none disabled:cursor-not-allowed', FOCUS)}
      >
        <span className="min-w-0 flex-1 truncate">{renderValue ? renderValue() : (selected?.label ?? <span className="text-muted">{placeholder ?? 'Pilih…'}</span>)}</span>
      </button>
      {status ? <StatusIcon /> : <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-border-strong', open && 'rotate-180')} />}
      {open && (
        <Popup anchor={anchor} onDismiss={() => close(false)}>
          <div className="flex flex-col">
            <div className="py-1 px-list">
              <div className="flex h-8 items-center gap-2 rounded-ctl px-2 coarse:h-9">
                <Search aria-hidden="true" className="size-4 shrink-0 text-border-strong" />
                <input
                  autoFocus
                  type="text"
                  role="combobox"
                  aria-label="Cari opsi"
                  aria-expanded
                  aria-controls={list}
                  aria-autocomplete="list"
                  aria-activedescendant={shown[active] ? `${list}-item-${active}` : undefined}
                  placeholder={searchPlaceholder ?? 'Cari…'}
                  value={q}
                  enterKeyHint="search"
                  autoCorrect="off"
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
                    else if (e.key === 'Home') { e.preventDefault(); move(1, -1) }
                    else if (e.key === 'End') { e.preventDefault(); move(-1, shown.length) }
                    else if (e.key === 'Enter') { e.preventDefault(); if (shown[active]) pick(shown[active]) }
                    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true) }
                    else if (e.key === 'Tab') close(false)
                  }}
                  className="min-w-0 flex-1 bg-transparent text-secondary text-fg outline-none placeholder:text-muted coarse:text-coarse"
                />
                {q && (
                  <button type="button" aria-label="Hapus pencarian" tabIndex={-1} onClick={() => setQ('')} className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-pill text-border-strong hover:bg-fill-tertiary">
                    <X aria-hidden="true" className="size-4 shrink-0" />
                  </button>
                )}
              </div>
            </div>
            <div role="separator" aria-orientation="horizontal" className="h-px bg-hairline" />
            <div id={list} role="listbox" aria-label={label} className="max-h-75 overflow-y-auto py-1 px-list">
              {shown.length === 0 && <div role="status" className="px-2 py-3 text-center text-secondary text-muted">{emptySearchText ?? 'Hasil tidak ditemukan'}</div>}
              {shown.map((o, i) => (
                <div
                  key={o.value}
                  id={`${list}-item-${i}`}
                  role="option"
                  aria-selected={o.value === value}
                  aria-disabled={o.isDisabled || undefined}
                  data-disabled={o.isDisabled ? '' : undefined}
                  onPointerMove={() => { if (!o.isDisabled) { setNav(true); setActive(i) } }}
                  onClick={() => pick(o)}
                  className={cn(OPTION, OPT_H[size], nav && i === active && 'bg-fill-tertiary', o.value === value && 'font-ctl')}
                >
                  <span className="min-w-0 truncate">{o.label}</span>
                  {o.value === value && <Check aria-hidden="true" className="size-4 shrink-0 text-cta" />}
                </div>
              ))}
            </div>
          </div>
        </Popup>
      )}
    </div>
  )
}

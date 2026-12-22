import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Select as RS } from '@base-ui/react/select'
import { cn } from './cn'
import { type ControlSize } from './control'
import { CLEAR_BTN, FIELD_INPUT, FIELD_SKIN, Field, SEARCH_STATE, fieldSize, fieldState, type FieldStatus } from './formField'
import { Popup } from './popup'
import { MENU_CAPTION, MENU_ROW, MENU_SEPARATOR, OFFSET, ORIGIN_MOTION, PANEL } from './Popover'
import { Check, ChevronDown, Search, X } from '../icons'

export type SelectorOption = { value: string; label: string; isDisabled?: boolean }
/** Grup bertajuk (bentuk API lama): tajuk tidak bisa dipilih, opsinya ikut navigasi papan ketik seperti opsi biasa. */
export type SelectorSection = { type: 'section'; title: string; options: SelectorOption[] }
export type SelectorItem = SelectorOption | SelectorSection

const isSection = (x: SelectorItem): x is SelectorSection => 'type' in x && x.type === 'section'
const flatten = (items: SelectorItem[]) => items.flatMap((x) => (isSection(x) ? x.options : [x]))

// Base UI memakai value null/'' sebagai "kosong", sedangkan app memakai '' sebagai opsi sah ("Bawaan"): disandikan.
const EMPTY = '\u0000empty'
const enc = (v: string) => (v === '' ? EMPTY : v)
const dec = (v: string) => (v === EMPTY ? '' : v)

export type SelectorProps = {
  label: string
  size: ControlSize
  /** input = isian bergaris; ghost = tanpa garis sampai disorot (bilah atas); filter = saringan di bilah alat (garis tegas terang
   * seperti tombol sekunder, hover muted; mockup "Jenis: Semua", "Gedung Semua gedung", "Semua peran"). */
  variant?: 'input' | 'ghost' | 'filter'
  /** undefined = belum memilih (tampilkan placeholder). */
  value: string | undefined
  onChange: (value: string) => void
  options: SelectorItem[]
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

// Pemicu = isian + chevron 16 (berputar saat terbuka). Panel token B: radius 16, padding 4, bayangan 2, jarak 8 dari pemicu,
// selebar pemicu atau lebih; baris 36 radius 12, terpilih medium + centang di kanan.
function triggerClasses(size: ControlSize, variant: 'input' | 'ghost' | 'filter', error: boolean, disabled: boolean | undefined, within = false) {
  const s = fieldSize(size)
  const focus = within ? 'focus-within:border-interactive focus-within:shadow-focus' : 'focus-visible:border-interactive focus-visible:shadow-focus'
  return cn(
    FIELD_SKIN, 'group w-full cursor-pointer justify-between outline-none', s.h, s.pad, s.text,
    'data-placeholder:text-fg-subtle',
    variant === 'input'
      ? fieldState({ error, disabled, within })
      : variant === 'filter'
      ? (error ? fieldState({ error, disabled, within }) : cn('aria-expanded:border-interactive aria-expanded:shadow-focus', disabled ? 'cursor-not-allowed border-line bg-surface-subtle text-fg-disabled' : cn('border-line-strong bg-surface hover:bg-surface-subtle', focus)))
      : cn('border-transparent font-emphasis', disabled ? 'cursor-not-allowed text-fg-disabled' : 'hover:bg-surface-subtle', focus),
  )
}
const CHEVRON = 'size-4 shrink-0 text-fg-subtle transition-transform duration-base ease-out motion-reduce:transition-none'
const OPTION = cn(MENU_ROW, 'justify-between')

export function Selector(p: SelectorProps) {
  const { label, size, variant = 'input', value, onChange, options, placeholder, isLabelHidden, width, renderValue, status, isRequired, isDisabled, hasSearch, className } = p
  const id = useId()
  const errId = `${id}-err`
  const flat = flatten(options)
  // Nilai yang tidak ada di opsi (mis. value="" sebagai "belum memilih") = tanpa pilihan, supaya placeholder tampil
  const known = value !== undefined && flat.some((o) => o.value === value)
  const item = (o: SelectorOption) => (
    <RS.Item key={o.value} value={enc(o.value)} label={o.label} disabled={o.isDisabled} className={cn(OPTION, known && o.value === value && 'font-emphasis')}>
      <span className="min-w-0 flex-1 truncate py-1"><RS.ItemText>{o.label}</RS.ItemText></span>
      <RS.ItemIndicator><Check aria-hidden="true" className="size-4 shrink-0 text-fg" /></RS.ItemIndicator>
    </RS.Item>
  )
  return (
    <Field label={label} labelId={`${id}-label`} htmlFor={`${id}-trigger`} isLabelHidden={isLabelHidden} isRequired={isRequired} status={status} errId={errId} width={width} className={className}>
      {hasSearch
        ? <SearchSelect {...p} id={id} errId={errId} />
        : (
          <RS.Root items={flat.map((o) => ({ value: enc(o.value), label: o.label }))} value={known ? enc(value) : null} onValueChange={(v) => { if (v !== null) onChange(dec(v as string)) }} required={isRequired} disabled={isDisabled}>
            <RS.Trigger id={`${id}-trigger`} aria-labelledby={`${id}-label`} aria-invalid={status ? true : undefined} aria-describedby={status ? errId : undefined} className={triggerClasses(size, variant, !!status, isDisabled)}>
              {renderValue
                ? <span className="flex min-w-0 flex-1 items-center text-left"><RS.Value placeholder={placeholder ?? 'Pilih…'}>{renderValue()}</RS.Value></span>
                : <span className="min-w-0 flex-1 truncate py-1 text-left"><RS.Value placeholder={placeholder ?? 'Pilih…'} /></span>}
              <RS.Icon><ChevronDown aria-hidden="true" className={cn(CHEVRON, 'group-aria-expanded:rotate-180')} /></RS.Icon>
            </RS.Trigger>
            <RS.Portal>
              <RS.Positioner alignItemWithTrigger={false} align="start" sideOffset={OFFSET} collisionPadding={8} className="z-popover">
              <RS.Popup className={cn('max-h-72 min-w-60 overflow-y-auto outline-none ui-origin-select ui-w-select-trigger', PANEL, ORIGIN_MOTION)}>
                <RS.List>
                  {options.map((x, gi) => (isSection(x)
                    ? <RS.Group key={`${gi}:${x.title}`}>{gi > 0 && <RS.Separator className={MENU_SEPARATOR} />}<RS.GroupLabel className={MENU_CAPTION}>{x.title}</RS.GroupLabel>{x.options.map(item)}</RS.Group>
                    : item(x)))}
                </RS.List>
              </RS.Popup>
              </RS.Positioner>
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
  // Grup tampil (tajuk + opsi yang lolos saringan); grup tanpa hasil disembunyikan. Opsi tanpa grup = grup tanpa tajuk.
  const groups = useMemo(() => {
    const n = q.trim().toLowerCase()
    const hit = (o: SelectorOption) => !n || o.label.toLowerCase().includes(n)
    const out: { title?: string; options: SelectorOption[] }[] = []
    for (const x of options) {
      if (isSection(x)) { const os = x.options.filter(hit); if (os.length) out.push({ title: x.title, options: os }) }
      else if (hit(x)) { const last = out.at(-1); if (last && last.title === undefined) last.options.push(x); else out.push({ options: [x] }) }
    }
    return out
  }, [options, q])
  const shown = useMemo(() => groups.flatMap((g) => g.options), [groups]) // urutan datar untuk papan ketik
  const close = (refocus: boolean) => { setOpen(false); setQ(''); if (refocus) trigger.current?.focus() }
  const pick = (o: SelectorOption) => { if (o.isDisabled) return; onChange(o.value); close(true) }
  const move = (dir: 1 | -1, from = active < 0 && dir < 0 ? shown.length : active) => {
    setNav(true)
    for (let i = from + dir; i >= 0 && i < shown.length; i += dir) if (!shown[i].isDisabled) return setActive(i)
  }
  useEffect(() => { // buka: tanpa ketikan tak ada sorotan sampai papan ketik/pointer; dengan ketikan sorot opsi aktif pertama
    if (!open) return
    setNav(false)
    setActive(q ? Math.max(0, shown.findIndex((o) => !o.isDisabled)) : -1)
  }, [open, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const selected = flatten(options).find((o) => o.value === value)
  const s = fieldSize('md', { icon: true, pr: 'pr-2' })
  return (
    <div ref={anchor} className={cn(triggerClasses(size, variant, !!status, isDisabled, true), 'cursor-default')}>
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
        className="flex h-full min-w-0 flex-1 cursor-pointer items-center text-left outline-none disabled:cursor-not-allowed"
      >
        {renderValue
          ? <span className="flex min-w-0 flex-1 items-center">{renderValue()}</span>
          : <span className="min-w-0 flex-1 truncate py-1">{selected?.label ?? <span className="text-fg-subtle">{placeholder ?? 'Pilih…'}</span>}</span>}
      </button>
      <ChevronDown aria-hidden="true" className={cn(CHEVRON, open && 'rotate-180')} />
      {open && (
        <Popup anchor={anchor} onDismiss={() => close(false)}>
          <div className="flex flex-col">
            <div className={cn(FIELD_SKIN, SEARCH_STATE, s.h, s.pad, s.text)}>
              <Search aria-hidden="true" className="size-4 shrink-0 text-fg-subtle" />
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
                className={FIELD_INPUT}
              />
              {q && (
                <button type="button" aria-label="Hapus pencarian" tabIndex={-1} onClick={() => setQ('')} className={CLEAR_BTN}>
                  <X aria-hidden="true" className="size-4 shrink-0" />
                </button>
              )}
            </div>
            <div id={list} role="listbox" aria-label={label} className="mt-1 max-h-75 overflow-y-auto">
              {shown.length === 0 && <div role="status" className="px-3 py-4 text-center text-caption text-fg-muted">{emptySearchText ?? 'Hasil tidak ditemukan'}</div>}
              {groups.map((g, gi) => {
                const start = groups.slice(0, gi).reduce((n, x) => n + x.options.length, 0)
                const rows = g.options.map((o, k) => {
                  const i = start + k
                  return (
                    <div
                      key={o.value}
                      id={`${list}-item-${i}`}
                      role="option"
                      aria-selected={o.value === value}
                      aria-disabled={o.isDisabled || undefined}
                      data-disabled={o.isDisabled ? '' : undefined}
                      data-highlighted={nav && i === active ? '' : undefined}
                      onPointerMove={() => { if (!o.isDisabled) { setNav(true); setActive(i) } }}
                      onClick={() => pick(o)}
                      className={cn(OPTION, o.value === value && 'font-emphasis')}
                    >
                      <span className="min-w-0 flex-1 truncate py-1">{o.label}</span>
                      {o.value === value && <Check aria-hidden="true" className="size-4 shrink-0 text-fg" />}
                    </div>
                  )
                })
                if (g.title === undefined) return rows
                const hid = `${list}-group-${gi}`
                return (
                  <div key={`${gi}:${g.title}`} role="group" aria-labelledby={hid}>
                    {gi > 0 && <div role="presentation" className={MENU_SEPARATOR} />}
                    <div id={hid} role="presentation" className={MENU_CAPTION}>{g.title}</div>
                    {rows}
                  </div>
                )
              })}
            </div>
          </div>
        </Popup>
      )}
    </div>
  )
}

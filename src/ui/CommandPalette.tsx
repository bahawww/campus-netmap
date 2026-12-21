import { createContext, useContext, useEffect, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Search } from '../icons'
import { cn } from './cn'
import { Dialog } from './Dialog'
import { strings } from './i18n'
import { Kbd } from './Kbd'

// Mockup "Cari cepat Ctrl K": baris cari 56 dengan ikon 20 dan teks 16, Esc di kanan; baris hasil radius 12, sorot abu;
// footer petunjuk tombol 12/16. Ikon menyusut bila dibiarkan: className shrink-0 dipasang di tiap pemakaian.
const ICON = 20

export interface SearchableItem<A = unknown> { id: string; label: string; auxiliaryData?: A }
/** Sinkron saja (palet app mencari di memori). bootstrap = isi saat query kosong; tanpa itu, search('') dipakai. */
export interface SearchSource<I extends SearchableItem = SearchableItem> { bootstrap?: () => I[]; search: (query: string) => I[] }

export interface CommandPaletteContextValue {
  search: string
  setSearch: (q: string) => void
  searchResults: SearchableItem[]
  selectableItems: SearchableItem[]
  isBusy: boolean
  highlightedIndex: number
  setHighlightedIndex: (i: number) => void
}
const Ctx = createContext<CommandPaletteContextValue | null>(null)
/** null di luar palet. */
export const useCommandPaletteContext = () => useContext(Ctx)
const Ids = createContext({ list: '', option: (i: number) => `${i}` })

export interface CommandPaletteProps<I extends SearchableItem> {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  searchSource: SearchSource<I>
  label: string
  width?: number
  maxHeight?: number
  /** Ganti isian bawaan (biasanya <CommandPaletteInput/> yang dikendalikan pemanggil). */
  input?: ReactNode
  /** undefined = petunjuk bawaan; fragmen kosong = tanpa footer. */
  footer?: ReactNode
  renderItem: (item: I, isSelected: boolean) => ReactNode
  emptySearchText?: ReactNode
  emptyBootstrapText?: ReactNode
  /** Dipanggil dengan id item yang dipilih (Enter atau klik). */
  onValueChange: (id: string) => void
}

export function CommandPalette<I extends SearchableItem>({ isOpen, onOpenChange, searchSource, label, width = 640, maxHeight = 480, input, footer, renderItem, emptySearchText, emptyBootstrapText, onValueChange }: CommandPaletteProps<I>) {
  const [search, setSearchRaw] = useState('')
  const [hi, setHi] = useState(-1)
  const listId = useId()
  const results = useMemo(() => (search === '' && searchSource.bootstrap ? searchSource.bootstrap() : searchSource.search(search)), [searchSource, search])
  // Sorotan dikosongkan per query: pemanggil menyorot hasil teratas sendiri bila mau.
  const setSearch = (q: string) => { setSearchRaw((p) => { if (p !== q) setHi(-1); return q }) }
  const ctx: CommandPaletteContextValue = { search, setSearch, searchResults: results, selectableItems: results, isBusy: false, highlightedIndex: hi, setHighlightedIndex: setHi }
  const optionId = (i: number) => `${listId}-o${i}`
  useEffect(() => { document.getElementById(optionId(hi))?.scrollIntoView({ block: 'nearest' }) }, [hi])
  const pick = (i: number) => { const it = results[i]; if (it) onValueChange(it.id) }
  return (
    <Ctx.Provider value={ctx}>
      <Ids.Provider value={{ list: listId, option: optionId }}>
        <Dialog label={label} isOpen={isOpen} onOpenChange={onOpenChange} width={width} maxHeight={maxHeight} position="top" motionClassName="ui-search-dialog">
          <div data-command-palette="" className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 border-b border-line">{input ?? <CommandPaletteInput />}</div>
            <div id={listId} role="listbox" aria-label={strings.paletteList} className="min-h-0 flex-1 flex flex-col gap-1 overflow-y-auto p-2 text-body">
              {results.length === 0
                ? (search ? emptySearchText ?? strings.paletteEmptySearch : emptyBootstrapText ?? strings.paletteEmptyBootstrap)
                : results.map((it, i) => (
                  <div
                    key={it.id}
                    id={optionId(i)}
                    role="option"
                    aria-selected={i === hi}
                    data-highlighted={i === hi ? '' : undefined}
                    onPointerMove={() => i !== hi && setHi(i)}
                    onClick={() => pick(i)}
                    className="flex cursor-pointer items-center rounded-control px-3 py-2 data-highlighted:bg-surface-subtle"
                  >
                    {renderItem(it, i === hi)}
                  </div>
                ))}
            </div>
            {footer === undefined
              ? (
                <CommandPaletteFooter>
                  <span className="flex flex-wrap items-center gap-4">
                    <span className="flex items-center gap-1"><Kbd keys="Atas" /><Kbd keys="Bawah" /> pindah</span>
                    <span className="flex items-center gap-1"><Kbd keys="enter" /> buka</span>
                    <span className="flex items-center gap-1"><Kbd keys="esc" /> tutup</span>
                  </span>
                </CommandPaletteFooter>
              )
              : footer}
          </div>
        </Dialog>
      </Ids.Provider>
    </Ctx.Provider>
  )
}

export function CommandPaletteFooter({ children }: { children?: ReactNode }) {
  return <div className="shrink-0 border-t border-line px-4 py-3 text-caption text-fg-muted coarse:hidden">{children}</div>
}

export interface CommandPaletteInputProps {
  label?: string
  placeholder?: string
  value?: string
  onValueChange?: (v: string) => void
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void
}

export function CommandPaletteInput({ label = strings.paletteInput, placeholder = strings.palettePlaceholder, value, onValueChange, onKeyDown }: CommandPaletteInputProps) {
  const ctx = useContext(Ctx)
  const ids = useContext(Ids)
  const n = ctx?.selectableItems.length ?? 0
  const hi = ctx?.highlightedIndex ?? -1
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e)
    if (e.defaultPrevented || !ctx) return
    if (e.key === 'ArrowDown' && n) { e.preventDefault(); ctx.setHighlightedIndex((hi + 1) % n) }
    else if (e.key === 'ArrowUp' && n) { e.preventDefault(); ctx.setHighlightedIndex(hi <= 0 ? n - 1 : hi - 1) }
    else if (e.key === 'Enter' && hi >= 0) { e.preventDefault(); document.getElementById(ids.option(hi))?.click() }
  }
  return (
    <div className="flex h-14 items-center gap-3 px-5">
      <Search aria-hidden="true" size={ICON} className="shrink-0 text-fg-subtle" />
      <input
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-autocomplete="list"
        aria-controls={ids.list}
        aria-activedescendant={hi >= 0 ? ids.option(hi) : undefined}
        aria-label={label}
        placeholder={placeholder}
        value={value ?? ctx?.search ?? ''}
        autoComplete="off"
        autoCorrect="off"
        enterKeyHint="search"
        onChange={(e) => { ctx?.setSearch(e.target.value); onValueChange?.(e.target.value) }}
        onKeyDown={key}
        className={cn('h-full min-w-0 flex-1 bg-transparent text-body text-fg outline-none placeholder:text-fg-subtle')}
      />
      <Kbd keys="esc" className="shrink-0 coarse:hidden" />
    </div>
  )
}

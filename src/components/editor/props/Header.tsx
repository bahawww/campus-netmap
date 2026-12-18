import { useState, type ReactNode } from 'react'
import { X, type Icon } from '../../../icons'

// Kepala Properti: ikon jenis + nama yang bisa langsung diketik + ringkasan kecil + lepas pilihan
export function Header({ icon: Ic, name, nameLabel = 'Nama', placeholder, onName, rename, meta, onClose, form, extra, valid }: {
  icon: Icon
  name: string
  /** aria-label isian nama, mis. "Nama ruangan" */
  nameLabel?: string
  placeholder?: string
  /** undefined = nama hanya teks */
  onName?: (v: string) => void
  /** isian ditandai [data-rename] untuk F2 */
  rename?: boolean
  meta?: string
  onClose?: () => void
  /** id formulir WebMCP yang ikut membaca isian nama */
  form?: string
  extra?: ReactNode
  /** nilai tak valid tetap di kotak (bertepi merah), data tidak berubah */
  valid?: (v: string) => boolean
}) {
  const [txt, setTxt] = useState(name)
  const [seen, setSeen] = useState(name)
  if (name !== seen) { setSeen(name); setTxt(name) } // nilai berubah dari luar (undo, kolaborator): ikuti
  const bad = valid ? !valid(txt) : false
  return (
    <header className="flex items-start gap-2 border-b border-border px-4 py-3">
      <Ic aria-hidden className="w-4 h-4 shrink-0 mt-2 text-accent" />
      <div className="min-w-0 flex-1">
        {onName ? (
          <input
            aria-label={nameLabel}
            name={form ? 'name' : undefined}
            form={form}
            data-rename={rename ? '' : undefined}
            value={txt}
            placeholder={placeholder}
            aria-invalid={bad || undefined}
            onChange={(e) => { setTxt(e.target.value); if (!valid || valid(e.target.value)) onName(e.target.value) }}
            style={{ width: 'calc(100% + 0.5rem)' }}
            className="-mx-1 h-7.5 coarse:h-11 rounded-pill border border-transparent bg-transparent px-1 text-fg font-title text-body transition-colors duration-fast motion-reduce:transition-none hover:border-border focus:border-accent focus:bg-bg focus-visible:outline-2 focus-visible:outline-accent aria-invalid:border-error"
          />
        ) : <h2 className="truncate py-1 text-fg font-title text-body" title={name}>{name}</h2>}
        {meta && <p className="text-caption text-pretty wrap-break-word text-muted tabular-nums">{meta}</p>}
        {extra}
      </div>
      {onClose && (
        <button type="button" aria-label="Lepas pilihan" title="Lepas pilihan (Esc)" onClick={onClose} className="grid h-7.5 w-7.5 coarse:h-11 coarse:w-11 shrink-0 cursor-pointer place-items-center rounded-pill text-muted hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent">
          <X aria-hidden className="w-4 h-4" />
        </button>
      )}
    </header>
  )
}

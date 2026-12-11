import { useState, type ReactNode } from 'react'
import { X, type Icon } from '../../../icons'
import { cx } from '../../../ui'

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
    <header className="flex items-start gap-2 border-b border-(--color-border) px-3.5 pt-3 pb-2.5">
      <Ic aria-hidden className="mt-1.5 size-4 shrink-0 text-(--color-accent)" />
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
            className={cx('-mx-1 h-[30px] w-[calc(100%+0.5rem)] rounded-ctl border border-transparent bg-transparent px-1 font-title text-body text-(--color-fg) transition-colors duration-(--motion-dur-fast) hover:border-(--color-border) focus:border-(--color-accent) aria-invalid:border-(--color-error) focus:bg-(--color-bg) focus-visible:outline-2 focus-visible:outline-(--color-accent) motion-reduce:transition-none pointer-coarse:h-11')}
          />
        ) : <h2 className="truncate py-1 font-title text-body text-(--color-fg)" title={name}>{name}</h2>}
        {meta && <p className="text-caption text-pretty break-words text-(--color-muted) tabular-nums">{meta}</p>}
        {extra}
      </div>
      {onClose && (
        <button type="button" aria-label="Lepas pilihan" title="Lepas pilihan (Esc)" onClick={onClose} className="grid size-[30px] shrink-0 cursor-pointer place-items-center rounded-ctl text-(--color-muted) hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-(--color-accent) pointer-coarse:size-11">
          <X aria-hidden className="size-4" />
        </button>
      )}
    </header>
  )
}

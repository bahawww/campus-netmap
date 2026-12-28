import { useState, type ReactNode } from 'react'
import { IconButton } from '../../../ui'
import { PanelRightClose, X, type Icon } from '../../../icons'

// Kepala Properti: ubin ikon 40 (tint aksen) + nama yang bisa langsung diketik (16/500) + ringkasan 12 abu + sembunyikan/lepas pilihan
export function Header({ icon: Ic, name, nameLabel = 'Nama', placeholder, onName, rename, meta, onMinimize, onClose, form, extra, valid }: {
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
  onMinimize?: () => void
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
    <header className="sticky top-0 z-1 flex items-start gap-3 border-b border-line bg-surface px-4 pt-4 pb-3">
      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-inset bg-surface-selected text-interactive"><Ic className="w-5 h-5 shrink-0" /></span>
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
            className="-mx-1 h-7 coarse:h-11 rounded-inset border border-transparent bg-transparent px-1 text-fg font-emphasis text-body transition-colors duration-fast motion-reduce:transition-none hover:border-line-strong focus:border-interactive focus:bg-surface focus:shadow-focus focus:outline-none aria-invalid:border-status-danger"
          />
        ) : <h2 className="truncate text-fg font-emphasis text-body" title={name}>{name}</h2>}
        {meta && <p className="text-caption text-pretty wrap-break-word text-fg-muted tabular-nums slashed-zero">{meta}</p>}
        {extra}
      </div>
      {(onMinimize || onClose) && (
        <div className="-mt-1 -mr-2 flex shrink-0 items-center">
          {onMinimize && (
            <span data-editor-props-close className="inline-flex">
              <IconButton
                label="Sembunyikan Properti"
                tooltip="Sembunyikan Properti (])"
                variant="ghost"
                size="sm"
                icon={<PanelRightClose aria-hidden="true" size={16} className="shrink-0" />}
                onClick={onMinimize}
              />
            </span>
          )}
          {onClose && (
            <IconButton
              label="Lepas pilihan"
              tooltip="Lepas pilihan (Esc)"
              variant="ghost"
              size="sm"
              icon={<X aria-hidden="true" size={16} className="shrink-0" />}
              onClick={onClose}
            />
          )}
        </div>
      )}
    </header>
  )
}

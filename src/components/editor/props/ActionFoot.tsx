import { Button, Kbd } from '../../../ui'
import { Copy, Trash } from '../../../icons'
import { editorActions } from '../../../editorActions'
import { actionKbd } from '../../../editorKeys'

// Kaki kartu Properti: Duplikat (sekunder), Hapus (teks merah), pintasan hapus di kanan. Aksi dari registry, sama dengan menu klik kanan.
export function ActionFoot({ deleteLabel, duplicate = true }: { deleteLabel: string; duplicate?: boolean }) {
  const acts = editorActions()
  const dup = duplicate ? acts.find((x) => x.id === 'duplicate') : undefined
  const del = acts.find((x) => x.id === 'delete')
  const delKbd = del && actionKbd(del)
  if (!dup && !del) return null
  return (
    <div className="flex items-center gap-2 px-4 py-3">
      {dup && <Button variant="secondary" size="sm" label="Duplikat" icon={<Copy aria-hidden="true" className="w-4 h-4 shrink-0" />} isDisabled={!dup.enabled()} tooltip={dup.label} onClick={() => dup.run()} />}
      {del && (
        // native: aksi hapus pertama berupa teks merah tanpa isi (design-rules §2: destructive hanya untuk konfirmasi)
        <button
          type="button"
          aria-label={deleteLabel}
          aria-keyshortcuts={delKbd}
          disabled={!del.enabled()}
          onClick={() => del.run()}
          className="inline-flex h-7 coarse:h-11 shrink-0 cursor-pointer items-center gap-2 rounded-pill px-3 text-body font-emphasis text-status-danger transition-colors duration-fast ease-out enabled:hover:bg-status-danger-surface disabled:cursor-default disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive"
        >
          <Trash aria-hidden="true" className="w-4 h-4 shrink-0" />Hapus
        </button>
      )}
      {delKbd && <span className="ml-auto coarse:hidden"><Kbd keys={delKbd} /></span>}
    </div>
  )
}

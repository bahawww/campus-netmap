import { useEffect, useState } from 'react'
import { useUndo } from '../../collab'
import { useDataStore } from '../../dataStore'
import { editorActions } from '../../editorActions'
import { menuItems, menuKind } from '../../editorMenu'
import { useEditor } from '../../editorStore'
import { Copy, ListChecks, MoreHorizontal, RotateCw, Trash, X, type Icon } from '../../icons'
import { ActionRow } from './kit'
import { cn } from '../../ui/cn'

// Aksi pilihan yang paling sering dipakai; sumbernya registry (sama dengan menu klik-kanan)
const QUICK: { id: string; label: string; icon: Icon; danger?: boolean }[] = [
  { id: 'delete', label: 'Hapus', icon: Trash, danger: true },
  { id: 'duplicate', label: 'Duplikat', icon: Copy },
  { id: 'rotate-cw', label: 'Putar', icon: RotateCw },
]

// Bilah pilihan mengambang untuk ponsel: jumlah terpilih, aksi cepat, "Pilih banyak", "Lainnya" (menu klik-kanan sebaris), dan lepas pilihan
export default function SelectionBar() {
  const editing = useEditor((s) => s.editing)
  const ids = useEditor((s) => s.selectedIds)
  const multiTap = useEditor((s) => s.multiTap)
  const [more, setMore] = useState(false)
  const canUndo = useUndo((s) => s.canUndo)
  const canRedo = useUndo((s) => s.canRedo)
  const data = useDataStore((s) => s.data)
  const empty = !editing || !ids.length
  useEffect(() => { if (empty) setMore(false) }, [empty]) // pilihan berikutnya mulai tertutup
  if (empty) return null

  const all = editorActions()
  const quick = QUICK.map((q) => ({ ...q, act: all.find((a) => a.id === q.id) }))
  const rest = menuItems(menuKind(ids, data), all, { undo: canUndo, redo: canRedo }).filter((i) => !i.disabled && i.id !== 'undo' && i.id !== 'redo' && !QUICK.some((q) => q.id === i.id)) // urungkan/ulangi ada di bilah atas

  return (
    <div className="pointer-events-auto w-full">
      <div role="region" aria-label="Pilihan" className="enter bg-surface border border-hairline rounded-card shadow-2 text-fg flex flex-col gap-1 p-2 text-caption">
        <div className="flex flex-wrap items-center gap-1">
          <span className="min-w-0 flex-1 px-1"><span className="inline-flex h-6 min-w-6 items-center justify-center rounded-pill bg-accent-fill px-2 text-on-fill tabular-nums font-title text-caption" title={`${ids.length} terpilih`}>{ids.length}<span className="sr-only"> terpilih</span></span></span>
          {quick.map(({ id, label, icon: Ic, danger, act }) => (
            <button key={id} type="button" aria-label={label} title={label} disabled={!act?.enabled()} onClick={() => act?.run()} className={cn('grid w-11 h-11 flex-none place-items-center rounded-pill cursor-pointer transition-colors duration-fast ease-out disabled:cursor-default disabled:opacity-40 enabled:hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent', danger ? 'text-error' : 'text-fg')}>
              <Ic aria-hidden="true" className="w-5 h-5" />
            </button>
          ))}
          <button type="button" aria-label="Pilih banyak" aria-pressed={multiTap} title="Ketuk objek untuk menambah atau mengurangi pilihan" onClick={() => useEditor.getState().setMultiTap(!multiTap)} className={cn('grid w-11 h-11 flex-none place-items-center rounded-pill cursor-pointer transition-colors duration-fast ease-out disabled:cursor-default disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent', !multiTap && 'enabled:hover:bg-surface text-fg', multiTap ? 'bg-surface-accent text-accent enabled:hover:bg-surface' : 'enabled:hover:bg-surface text-fg')}>
            <ListChecks aria-hidden="true" className="w-5 h-5" />
          </button>
          <button type="button" aria-label="Aksi lain" aria-expanded={more} title="Aksi lain" onClick={() => setMore((m) => !m)} className={cn('grid w-11 h-11 flex-none place-items-center rounded-pill cursor-pointer transition-colors duration-fast ease-out disabled:cursor-default disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent', !more && 'enabled:hover:bg-surface text-fg', more ? 'bg-surface-accent text-accent enabled:hover:bg-surface' : 'enabled:hover:bg-surface text-fg')}>
            <MoreHorizontal aria-hidden="true" className="w-5 h-5" />
          </button>
          <button type="button" aria-label="Lepas pilihan" title="Lepas pilihan" onClick={() => useEditor.getState().select([])} className="grid w-11 h-11 flex-none place-items-center rounded-pill cursor-pointer transition-colors duration-fast ease-out disabled:cursor-default disabled:opacity-40 enabled:hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent text-fg">
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>
        {more && (
          <div className="overflow-y-auto overscroll-contain border-t border-border pt-1" style={{ maxHeight: 'min(36dvh, 18rem)' }}>
            {rest.map((a) => (
              <ActionRow key={a.id} icon={a.icon} label={a.label} danger={a.danger} onClick={() => { setMore(false); a.run() }} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

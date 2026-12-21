import { useEffect, useState } from 'react'
import { useUndo } from '../../collab'
import { useDataStore } from '../../dataStore'
import { editorActions } from '../../editorActions'
import { menuItems, menuKind, type FloorTarget } from '../../editorMenu'
import { moveSelectionTo, neighborLevel } from '../../floorOps'
import { useEditor } from '../../editorStore'
import { useMapStore } from '../../store'
import { ChevronLeft, Copy, ListChecks, MoreHorizontal, RotateCw, Trash, X, type Icon } from '../../icons'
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
  const [subId, setSubId] = useState<string | null>(null)
  const canUndo = useUndo((s) => s.canUndo)
  const canRedo = useUndo((s) => s.canRedo)
  const data = useDataStore((s) => s.data)
  const buildingId = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const empty = !editing || !ids.length
  useEffect(() => { if (empty) { setMore(false); setSubId(null) } }, [empty]) // pilihan berikutnya mulai tertutup
  if (empty) return null

  const all = editorActions()
  const quick = QUICK.map((q) => ({ ...q, act: all.find((a) => a.id === q.id) }))
  const b = data?.buildings.find((x) => x.id === buildingId)
  const up = neighborLevel(1), down = neighborLevel(-1)
  const floors: FloorTarget[] = [...(b?.floors ?? [])]
    .sort((x, y) => y.level - x.level)
    .map((f) => ({
      level: f.level,
      name: f.name.trim(),
      current: f.level === level,
      kbd: f.level === up ? 'alt+pgup' : f.level === down ? 'alt+pgdn' : undefined,
      run: () => { moveSelectionTo(f.level) },
    }))
  const rest = menuItems(menuKind(ids, data), all, { undo: canUndo, redo: canRedo }, floors).filter((i) => !i.disabled && i.id !== 'undo' && i.id !== 'redo' && !QUICK.some((q) => q.id === i.id)) // urungkan/ulangi ada di bilah atas
  const activeSub = subId ? rest.find((a) => a.id === subId && a.items?.length) : undefined

  return (
    <div className="pointer-events-auto w-full">
      <div role="region" aria-label="Pilihan" className="enter flex flex-col gap-1 rounded-card border border-line bg-surface p-2 text-caption text-fg shadow-popover">
        <div className="flex flex-wrap items-center gap-1">
          <span className="min-w-0 flex-1 px-1"><span className="inline-flex h-6 min-w-6 items-center justify-center rounded-pill bg-action px-2 text-on-action tabular-nums slashed-zero font-emphasis text-caption" title={`${ids.length} terpilih`}>{ids.length}<span className="sr-only"> terpilih</span></span></span>
          {quick.map(({ id, label, icon: Ic, danger, act }) => (
            <button key={id} type="button" aria-label={label} title={label} disabled={!act?.enabled()} onClick={() => act?.run()} className={cn('grid w-11 h-11 flex-none place-items-center rounded-pill cursor-pointer transition-colors duration-fast ease-out disabled:cursor-default disabled:opacity-40 enabled:hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive', danger ? 'text-status-danger' : 'text-fg')}>
              <Ic aria-hidden="true" className="w-5 h-5" />
            </button>
          ))}
          <button type="button" aria-label="Pilih banyak" aria-pressed={multiTap} title="Ketuk objek untuk menambah atau mengurangi pilihan" onClick={() => useEditor.getState().setMultiTap(!multiTap)} className={cn('grid w-11 h-11 flex-none place-items-center rounded-pill cursor-pointer transition-colors duration-fast ease-out disabled:cursor-default disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive', multiTap ? 'bg-surface-active text-fg' : 'enabled:hover:bg-surface-subtle text-fg')}>
            <ListChecks aria-hidden="true" className="w-5 h-5" />
          </button>
          <button type="button" aria-label="Aksi lain" aria-expanded={more} title="Aksi lain" onClick={() => setMore((m) => { if (m) setSubId(null); return !m })} className={cn('grid w-11 h-11 flex-none place-items-center rounded-pill cursor-pointer transition-colors duration-fast ease-out disabled:cursor-default disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive', more ? 'bg-surface-active text-fg' : 'enabled:hover:bg-surface-subtle text-fg')}>
            <MoreHorizontal aria-hidden="true" className="w-5 h-5" />
          </button>
          <button type="button" aria-label="Lepas pilihan" title="Lepas pilihan" onClick={() => useEditor.getState().select([])} className="grid w-11 h-11 flex-none place-items-center rounded-pill cursor-pointer transition-colors duration-fast ease-out disabled:cursor-default disabled:opacity-40 enabled:hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive text-fg">
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>
        {more && (
          <div className="overflow-y-auto overscroll-contain border-t border-line pt-1" style={{ maxHeight: 'min(36dvh, 18rem)' }}>
            {activeSub ? (
              <>
                <div className="mb-1 flex items-center gap-1 border-b border-line pb-1">
                  <button
                    type="button"
                    aria-label="Kembali"
                    onClick={() => setSubId(null)}
                    className="grid h-8 w-8 flex-none cursor-pointer place-items-center rounded-inset text-fg transition-colors duration-fast ease-out hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive coarse:h-11 coarse:w-11"
                  >
                    <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                  </button>
                  <span className="min-w-0 flex-1 truncate px-1 text-caption font-emphasis text-fg">{activeSub.label}</span>
                </div>
                {activeSub.items!.map((item) => (
                  <ActionRow
                    key={item.id}
                    icon={item.icon}
                    label={item.label}
                    danger={item.danger}
                    disabled={item.disabled}
                    hasSubmenu={!!item.items?.length}
                    onClick={() => {
                      if (item.items?.length) setSubId(item.id)
                      else { setMore(false); setSubId(null); item.run() }
                    }}
                  />
                ))}
              </>
            ) : (
              rest.map((a) => (
                <ActionRow
                  key={a.id}
                  icon={a.icon}
                  label={a.label}
                  danger={a.danger}
                  hasSubmenu={!!a.items?.length}
                  onClick={() => {
                    if (a.items?.length) setSubId(a.id)
                    else { setMore(false); a.run() }
                  }}
                />
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}

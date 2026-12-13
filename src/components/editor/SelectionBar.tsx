import { useEffect, useState } from 'react'
import { useUndo } from '../../collab'
import { useDataStore } from '../../dataStore'
import { editorActions } from '../../editorActions'
import { menuItems, menuKind } from '../../editorMenu'
import { useEditor } from '../../editorStore'
import { Copy, ListChecks, MoreHorizontal, RotateCw, Trash, X, type Icon } from '../../icons'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../../styles/app.stylex'
import { fw, t, u, withClass } from '../../styles/ui'
import { ActionRow } from './kit'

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
    <div {...stylex.props(s.wrap)}>
      <div role="region" aria-label="Pilihan" {...withClass('nm-map-float', stylex.props(u.enter, s.bar, t.caption))}>
        <div {...stylex.props(s.top)}>
          <span {...stylex.props(s.count)}><span {...stylex.props(s.badge, fw.title, t.caption)} title={`${ids.length} terpilih`}>{ids.length}<span {...stylex.props(u.srOnly)}> terpilih</span></span></span>
          {quick.map(({ id, label, icon: Ic, danger, act }) => (
            <button key={id} type="button" aria-label={label} title={label} disabled={!act?.enabled()} onClick={() => act?.run()} {...stylex.props(s.btn, danger ? s.danger : s.fg)}>
              <Ic aria-hidden="true" {...stylex.props(s.ic)} />
            </button>
          ))}
          <button type="button" aria-label="Pilih banyak" aria-pressed={multiTap} title="Ketuk objek untuk menambah atau mengurangi pilihan" onClick={() => useEditor.getState().setMultiTap(!multiTap)} {...stylex.props(s.btn, multiTap ? s.on : s.fg)}>
            <ListChecks aria-hidden="true" {...stylex.props(s.ic)} />
          </button>
          <button type="button" aria-label="Aksi lain" aria-expanded={more} title="Aksi lain" onClick={() => setMore((m) => !m)} {...stylex.props(s.btn, more ? s.on : s.fg)}>
            <MoreHorizontal aria-hidden="true" {...stylex.props(s.ic)} />
          </button>
          <button type="button" aria-label="Lepas pilihan" title="Lepas pilihan" onClick={() => useEditor.getState().select([])} {...stylex.props(s.btn, s.fg)}>
            <X aria-hidden="true" {...stylex.props(s.ic)} />
          </button>
        </div>
        {more && (
          <div {...stylex.props(s.more)}>
            {rest.map((a) => (
              <ActionRow key={a.id} icon={a.icon} label={a.label} danger={a.danger} onClick={() => { setMore(false); a.run() }} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

const s = stylex.create({
  wrap: { pointerEvents: 'auto', width: '100%' },
  bar: { display: 'flex', flexDirection: 'column', gap: '0.25rem', padding: '0.375rem' },
  top: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.25rem' },
  count: { minWidth: 0, flex: 1, paddingInline: '0.25rem' },
  badge: { display: 'inline-flex', height: '1.5rem', minWidth: '1.5rem', alignItems: 'center', justifyContent: 'center', borderRadius: 2147483647, backgroundColor: c.accentFill, paddingInline: '0.375rem', color: c.onFill, fontVariantNumeric: 'tabular-nums' },
  btn: {
    display: 'grid', width: '2.75rem', height: '2.75rem', flex: 'none', placeItems: 'center', borderRadius: r.ctl,
    cursor: { default: 'pointer', ':disabled': 'default' },
    opacity: { default: null, ':disabled': 0.4 },
    backgroundColor: { default: null, ':enabled:hover': { default: null, [bp.hover]: c.surface } },
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke', transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
    outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineOffset: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent },
  },
  fg: { color: c.fg },
  danger: { color: c.error },
  // hover tetap menang atas latar aktif (urutan varian Tailwind)
  on: { backgroundColor: { default: c.surfaceAccent, ':enabled:hover': { default: null, [bp.hover]: c.surface } }, color: c.accent },
  ic: { width: '1.25rem', height: '1.25rem' },
  more: { maxHeight: 'min(36dvh,18rem)', overflowY: 'auto', overscrollBehavior: 'contain', borderTopWidth: 1, borderTopStyle: 'solid', borderColor: c.border, paddingTop: '0.25rem' },
})

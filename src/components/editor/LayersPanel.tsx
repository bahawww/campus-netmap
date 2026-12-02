import { Eye, EyeOff, Lock, Unlock } from '../../icons'
import { CATS, CAT_LABEL, useEditorLayers, type LayerCat } from '../../editorLayers'
import { resetLayers, setLayer } from '../../editorLayerActions'
import { useEditor } from '../../editorStore'
import { check, chk, h2, hint } from '../../ui'
import { Button, IconButton } from '../ui/Button'
import { type EditorCtx } from './ctx'

// Jumlah objek tiap kategori di lantai aktif
function counts({ data, building, level }: Pick<EditorCtx, 'data' | 'building' | 'level'>): Record<LayerCat, number> {
  const out = Object.fromEntries(CATS.map((c) => [c, 0])) as Record<LayerCat, number>
  const here = (f: { properties: { building: string; level: number } }) => f.properties.building === building.id && f.properties.level === level
  for (const f of data.rooms.features) if (here(f)) { out[f.properties.kind]++; if (f.properties.kind === 'room' || f.properties.kind === 'stair') out.label++ }
  out.door = data.doors.features.filter(here).length
  const ids = new Set(data.devices.features.filter(here).map((f) => f.properties.id))
  out.device = ids.size
  out.link = data.links.filter((l) => ids.has(l.a) || ids.has(l.b)).length
  out.plan = building.floors.find((f) => f.level === level)?.plan ? 1 : 0
  return out
}

// Layer editor: sembunyikan/kunci per kategori saat mengedit lantai padat. Hanya tampilan pengguna ini, bukan data.
export default function LayersPanel({ ctx }: { ctx: EditorCtx }) {
  const layers = useEditorLayers((s) => s.layers)
  const showDims = useEditor((s) => s.showDims)
  const toggleDims = useEditor((s) => s.toggleDims)
  const n = counts(ctx)
  const dirty = CATS.some((c) => !layers[c].visible || layers[c].locked)
  return (
    <>
      <h2 className={h2}>Layer</h2>
      <ul className="my-2 space-y-0.5" aria-label="Layer editor">
        {CATS.map((c) => {
          const { visible, locked } = layers[c]
          return (
            <li key={c} className="flex items-center gap-2 rounded-ctl px-1 py-0.5">
              <span className={visible ? 'min-w-0 flex-1 truncate text-caption text-(--color-fg)' : 'min-w-0 flex-1 truncate text-caption text-(--color-subtle)'}>{CAT_LABEL[c]}</span>
              <span className="text-caption text-(--color-muted) tabular-nums">{n[c]}</span>
              <IconButton size="sm" variant="ghost" pressed={visible} label={`Tampilkan ${CAT_LABEL[c]}`} icon={visible ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />} onClick={() => setLayer(c, { visible: !visible })} />
              <IconButton size="sm" variant="ghost" pressed={locked} label={`Kunci ${CAT_LABEL[c]}`} icon={locked ? <Lock aria-hidden className="size-4" /> : <Unlock aria-hidden className="size-4" />} onClick={() => setLayer(c, { locked: !locked })} />
            </li>
          )
        })}
      </ul>
      <label className={chk} title="Ukuran & luas di bawah nama ruangan saat zoom dekat"><input type="checkbox" className={check} checked={showDims} onChange={toggleDims} /> Ukuran ruangan</label>
      <p className={hint}>Sembunyi/kunci hanya berlaku di tampilanmu dan tersimpan di browser ini. Beda dengan kunci per ruangan di Struktur.</p>
      <Button variant="secondary" size="sm" className="mt-2 w-full" disabled={!dirty} onClick={resetLayers}>Tampilkan &amp; buka semua</Button>
    </>
  )
}

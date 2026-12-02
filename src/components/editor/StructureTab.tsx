import { ChevronDown, ChevronUp, Merge, X } from '../../icons'
import PlanPanel from '../PlanPanel'
import { FLOOR_H } from '../../links'
import { DEFAULT_SLAB_DB } from '../../rf'
import { check, chk, cx, h2, hint, input, list as listCls, row, select as selectCls, tools } from '../../ui'
import { Button, IconButton } from '../ui/Button'
import { NumField } from '../inspectors'
import { webmcpFormProps, webmcpParamProps } from '../../webmcp'
import { toast } from '../ui/Toast'
import { InlineConfirm } from '../ui/InlineConfirm'
import { type EditorCtx } from './ctx'
import { ColorPick } from './shared'
import { DEF } from './consts'
import { resolveStoredColor } from '../../mapPalette'
import BuildingSection from './BuildingSection'
import FloorShape from './FloorShape'
import { shapeSource } from '../../dataFloor'
import { useDataStore } from '../../dataStore'

export default function StructureTab({ ctx }: { ctx: EditorCtx }) {
  const { level, setLevel, data, rooms, addFloor, renameFloor, removeFloor, updateFloor, swapFloors, mergeFloors, newFloor, setNewFloor, mergeFl, setMergeFl, copyFloor, setCopyFloor, sameShape, setSameShape, mergeMode, setMergeMode, insertAt, setInsertAt, building, floors } = ctx
  return (
    <>
      <BuildingSection ctx={ctx} />
      <h2 className={h2}>Lantai ({floors.length})</h2>
      <p className={hint}>Klik lantai untuk membukanya. Nama bisa langsung diketik.</p>
      <ul className={cx(listCls, 'space-y-0.5')}>
        {[...floors].reverse().map((f) => {
          const nr = data.rooms.features.filter((r) => r.properties.building === building.id && r.properties.level === f.level).length
          const nd = data.devices.features.filter((d) => d.properties.building === building.id && d.properties.level === f.level).length
          return (
            <li
              key={f.level}
              className={cx(
                'group/fl flex cursor-pointer flex-wrap items-center gap-1 rounded-ctl p-1 transition-colors duration-(--motion-dur-fast)',
                f.level === level ? 'bg-(--color-surface-accent) ring-1 ring-(--color-accent)/40' : 'hover:bg-(--color-surface)',
              )}
              onClick={() => setLevel(f.level)}
            >
              {mergeMode && (
                <input
                  type="checkbox"
                  aria-label={`Pilih ${f.name} untuk digabung`}
                  className={check}
                  style={{ flex: 'none', width: 'auto' }}
                  title="Centang untuk digabung"
                  checked={mergeFl.includes(f.level)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setMergeFl(e.target.checked ? [...mergeFl, f.level] : mergeFl.filter((l) => l !== f.level))}
                />
              )}
              <input
                aria-label={`Nama ${f.name}`}
                className={cx(
                  'min-w-20 flex-1 rounded-chip border px-1.5 py-1 text-body text-(--color-fg) focus:border-(--color-accent) focus-visible:outline-2 focus-visible:outline-(--color-accent)',
                  f.level === level ? 'border-(--color-border-strong) bg-(--color-bg) font-title' : 'border-transparent bg-transparent',
                )}
                value={f.name}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => renameFloor(building.id, f.level, e.target.value)}
              />
              <small className="flex-none text-caption whitespace-nowrap text-(--color-muted) tabular-nums" title={`${nr} ruangan, ${nd} perangkat`}>{nr}r·{nd}p</small>
              <ColorPick value={resolveStoredColor(f.color) ?? undefined} fallback={DEF.floor} onChange={(c) => updateFloor(building.id, f.level, { color: c })} />
              <IconButton
                label={`Naikkan ${f.name}`}
                title="Naikkan urutan (tukar dengan lantai di atasnya)"
                variant="ghost"
                size="sm"
                disabled={f.level === floors.length - 1}
                icon={<ChevronUp aria-hidden="true" className="size-4 shrink-0" />}
                onClick={(e) => {
                  e.stopPropagation()
                  if (!swapFloors(building.id, f.level, f.level + 1)) { toast.error('Tidak bisa menukar lantai: ada tangga yang tidak muat di bentuk lantai tengah.'); return }
                  if (level === f.level) setLevel(f.level + 1); else if (level === f.level + 1) setLevel(f.level)
                }}
              />
              <IconButton
                label={`Turunkan ${f.name}`}
                title="Turunkan urutan (tukar dengan lantai di bawahnya)"
                variant="ghost"
                size="sm"
                disabled={f.level === 0}
                icon={<ChevronDown aria-hidden="true" className="size-4 shrink-0" />}
                onClick={(e) => {
                  e.stopPropagation()
                  if (!swapFloors(building.id, f.level, f.level - 1)) { toast.error('Tidak bisa menukar lantai: ada tangga yang tidak muat di bentuk lantai tengah.'); return }
                  if (level === f.level) setLevel(f.level - 1); else if (level === f.level - 1) setLevel(f.level)
                }}
              />
              <InlineConfirm
                iconOnly
                iconVariant="ghost"
                size="sm"
                label={`Hapus ${f.name}`}
                title={floors.length < 2 ? 'Lantai terakhir tidak bisa dihapus' : `Hapus ${f.name}`}
                disabled={floors.length < 2}
                icon={<X aria-hidden="true" className="size-4 shrink-0" />}
                question={`Hapus "${f.name}"?`}
                body={`Beserta ${nr} ruangan dan ${nd} perangkatnya.`}
                confirmText="Hapus"
                danger
                stopPropagation
                onConfirm={() => {
                  removeFloor(building.id, f.level)
                  setLevel(Math.max(0, f.level <= level ? level - 1 : level))
                }}
              />
            </li>
          )
        })}
      </ul>
      {floors.length > 1 && (mergeMode ? (() => {
        const ls = mergeFl.filter((l) => floors.some((f) => f.level === l)).sort((a, b) => a - b)
        const tf = floors.find((f) => f.level === ls[0])
        return <>
          <p className={hint}>Centang 2 lantai atau lebih. Isinya pindah ke lantai terendah yang dicentang, lantai lainnya dihapus.</p>
          <div className={cx(row, 'flex-wrap')}>
            <InlineConfirm
              variant="secondary"
              size="md"
              disabled={ls.length < 2}
              icon={<Merge aria-hidden="true" className="size-4 shrink-0" />}
              title="Isi lantai lain (ruangan, perangkat, pintu) pindah ke lantai terendah yang dicentang; lantai yang digabung dihapus"
              label={ls.length >= 2 ? `Gabungkan ${ls.length} lantai ke ${tf?.name}` : 'Gabungkan'}
              question={`Gabungkan ${ls.length} lantai ke "${tf?.name}"?`}
              body="Ruangan, perangkat, dan pintu dipindah; lantai lainnya dihapus."
              confirmText="Gabungkan"
              danger
              onConfirm={() => {
                const t = mergeFloors(building.id, ls)
                if (t !== null) { setLevel(t); setMergeFl([]); setMergeMode(false) }
              }}
            />
            <Button variant="secondary" size="md" onClick={() => { setMergeMode(false); setMergeFl([]) }}>Batal</Button>
          </div>
        </>
      })() : (
        <div className={tools}>
          <Button variant="secondary" size="md" icon={<Merge aria-hidden="true" className="size-4 shrink-0" />} onClick={() => setMergeMode(true)}>
            Gabung lantai…
          </Button>
        </div>
      ))}
      {(() => {
        const act = floors.find((f) => f.level === level)
        return <>
          <NumField label={`Tinggi ${act?.name ?? 'lantai'} (m)`} value={act?.height ?? FLOOR_H} digits={2} step="0.1" min="2" onCommit={(v) => { if (v >= 2 && v <= 20) updateFloor(building.id, level, { height: v === FLOOR_H ? undefined : v }) }} />
          <p className={cx(hint, 'mt-1')}>Jarak lantai ke lantai. Dipakai untuk panjang kabel antar lantai dan jumlah anak tangga.</p>
          <NumField label={`Redaman pelat ${act?.name ?? 'lantai'} (dB)`} value={act?.slabDb ?? DEFAULT_SLAB_DB} digits={0} step="1" min="0" max="40" onCommit={(v) => { if (v >= 0 && v <= 40) updateFloor(building.id, level, { slabDb: v === DEFAULT_SLAB_DB ? undefined : Math.round(v * 10) / 10 }) }} />
          <p className={cx(hint, 'mt-1')}>Redaman sinyal WiFi antar lantai melalui pelat beton (0–40 dB, bawaan 14 dB).</p>
          <FloorShape ctx={ctx} />
          <form
            className={cx(row, 'mt-4 flex-wrap')}
            onSubmit={(e) => {
              e.preventDefault()
              const fd = new FormData(e.currentTarget)
              const fname = String(fd.get('name') ?? newFloor).trim() || `Lantai ${floors.length + 1}`
              const pos = String(fd.get('position') ?? insertAt)
              // Bentuk sama dengan lantai tepat di bawah posisi sisip (paling bawah: lantai yang akan berada di atasnya); level sebelum bergeser
              const shapeFrom = !sameShape ? undefined : shapeSource(building, level, pos === 'below' ? 'below' : 'top')
              const nl = addFloor(building.id, fname, copyFloor ? level : undefined, pos === 'below' ? level : undefined, shapeFrom)
              if (nl === null) {
                toast.error('Tidak bisa menyisipkan lantai: ada tangga yang tidak muat di bentuk lantai baru.')
                return
              }
              setLevel(nl)
              setNewFloor('')
              const made = useDataStore.getState().data?.rooms.features.filter((r) => r.properties.building === building.id && r.properties.level === nl).length ?? 0
              if (copyFloor && made < rooms.length) toast.warning(`Lantai "${fname}" ditambahkan. ${rooms.length - made} ruangan tidak muat di bentuk lantai baru dan tidak disalin.`)
              else toast.success(`Lantai "${fname}" ditambahkan.`)
            }}
            {...webmcpFormProps({
              name: 'add_floor',
              description: 'Add a new floor to the currently active building.',
              autoSubmit: false,
            })}
          >
            <input name="name" aria-label="Nama lantai baru" {...webmcpParamProps('Name for the new floor (e.g. Lantai 3).')} className={input} placeholder={`Lantai ${floors.length + 1}`} value={newFloor} onChange={(e) => setNewFloor(e.target.value)} />
            <select name="position" aria-label="Posisi lantai baru" {...webmcpParamProps('Insert position: top or below current floor.')} className={selectCls} value={insertAt} title="Posisi lantai baru" style={{ flex: 'none', width: 'auto' }} onChange={(e) => setInsertAt(e.target.value as 'top' | 'below')}>
              <option value="top">paling atas</option>
              <option value="below">di bawah {act?.name ?? 'lantai aktif'}</option>
            </select>
            <Button type="submit" variant="secondary" size="md" className="ml-auto">+ Tambah lantai</Button>
          </form>
          {insertAt === 'below' && level === 0 && <p className={hint}>Lantai baru jadi lantai paling bawah (mis. basement); lantai lain naik satu urutan.</p>}
        </>
      })()}
      <label className={chk}><input type="checkbox" className={check} checked={copyFloor} onChange={(e) => setCopyFloor(e.target.checked)} /> Salin denah dari {floors.find((f) => f.level === level)?.name ?? 'lantai aktif'}</label>
      <label className={chk} title="Lantai baru (tambah atau salin) memakai bentuk, ukuran, dan posisi lantai tepat di bawah posisinya. Matikan = ikut denah gedung."><input type="checkbox" name="sameShape" className={check} checked={sameShape} onChange={(e) => setSameShape(e.target.checked)} /> Samakan ukuran &amp; posisi dengan lantai di bawah</label>
      <PlanPanel building={building} level={level} />
    </>
  )
}

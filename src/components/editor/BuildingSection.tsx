import { sizeM, type Pt } from '../../geo'
import { btn, check, chk, cx, err, h2, hint, input, list as listCls, row, section, select as selectCls, sub, summary, tools } from '../../ui'
import { Segmented } from '../ui/Segmented'
import { confirmDialog } from '../ui/ConfirmDialog'
import { type EditorCtx } from './ctx'
import { ColorPick } from './shared'
import { DEF } from './consts'
import { resolveStoredColor } from '../../mapPalette'

export default function BuildingSection({ ctx }: { ctx: EditorCtx }) {
  const { setBuilding, data, renameBuilding, removeBuilding, updateBuilding, mergeBuildings, removeHole, ed, tool, setTool, draft, mergeBl, setMergeBl, mergeMsg, setMergeMsg, building, floors, bsize, bmode } = ctx
  return (
    <>
      <h2 className={h2}>Gedung</h2>
      <Segmented
        label="Yang diedit"
        value={bmode ? 'building' : 'rooms'}
        onChange={(m) => ed.setMode(m)}
        size="sm"
        block
        className="my-1"
        options={[
          { value: 'rooms', label: 'Lantai & ruangan', title: 'Gambar dan ubah ruangan, tangga, pintu, perangkat di lantai aktif' },
          { value: 'building', label: 'Bentuk gedung', title: 'Ubah bentuk, ukuran, dan posisi denah gedung' },
        ]}
      />
      <label className={chk}>Gedung aktif
        <select className={selectCls} value={building.id} onChange={(e) => setBuilding(e.target.value)}>
          {data.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
      <div className={row}>
        <input className={input} aria-label="Nama gedung" value={building.name} placeholder="Nama gedung" onChange={(e) => renameBuilding(building.id, e.target.value)} />
        <ColorPick value={resolveStoredColor(building.color) ?? undefined} fallback={DEF.building} onChange={(c) => updateBuilding(building.id, { color: c })} />
      </div>
      <p className={hint}>Denah {bsize.w.toFixed(1)} × {bsize.h.toFixed(1)} m · {floors.length} lantai. Ruangan dan perangkat tidak bisa keluar dari denah ini.</p>
      {bmode ? (
        <>
          <div className={tools}>
            <button className={btn(tool === 'brect' && !ed.holeMode ? 'on' : 'default')} onClick={() => setTool('brect')}>+ Gedung baru (kotak)</button>
            <button className={btn(tool === 'bpoly' && !ed.holeMode ? 'on' : 'default')} onClick={() => setTool('bpoly')}>+ Gedung baru (poligon)</button>
          </div>
          <div className={tools}>
            <button className={btn(tool === 'brect' && ed.holeMode ? 'on' : 'default')} title="Gedung donat: lubangi gedung ini dengan halaman dalam (kotak)" onClick={() => ed.startHole(false)}>🍩 Halaman dalam (kotak)</button>
            <button className={btn(tool === 'bpoly' && ed.holeMode ? 'on' : 'default')} title="Gedung donat: lubangi gedung ini dengan halaman dalam (poligon)" onClick={() => ed.startHole(true)}>🍩 Halaman dalam (poligon)</button>
          </div>
        </>
      ) : (
        <div className={tools}><button className={btn()} title="Pindah ke mode Bentuk gedung lalu gambar denah gedung baru" onClick={() => { ed.setMode('building'); setTool('brect') }}>+ Gedung baru…</button></div>
      )}
      {(building.holes?.length ?? 0) > 0 && (
        <ul className={cx(listCls, 'my-1 divide-y divide-slate-100 text-xs')}>
          {building.holes!.map((h, i) => { const z = sizeM(h as Pt[]); return <li key={i}><div>Halaman dalam {i + 1} <small className={sub}>{z.w.toFixed(1)} × {z.h.toFixed(1)} m</small> <button className={btn()} title="Hapus halaman dalam ini (area kembali jadi bagian gedung)" onClick={() => removeHole(building.id, i)}>×</button></div></li> })}
        </ul>
      )}
      {(tool === 'brect' || tool === 'bpoly') && ed.holeMode && <p className={hint}>Gambar halaman dalam (area terbuka di tengah gedung) di dalam denah gedung ini. Tidak boleh menimpa ruangan atau perangkat. {tool === 'brect' ? 'Klik dua sudut.' : 'Klik tiap sudut, Enter atau klik dua kali = selesai.'}</p>}
      {(tool === 'brect' || tool === 'bpoly') && !ed.holeMode && <p className={hint}>{tool === 'brect' ? 'Klik dua sudut untuk denah gedung baru.' : 'Klik tiap sudut denah. Enter atau klik dua kali = selesai.'}</p>}
      {tool === 'bpoly' && <div className={row}><button className={btn()} disabled={draft.length < 3} onClick={ed.finishPoly}>Selesai ({draft.length} titik)</button><button className={btn()} onClick={ed.cancelDraft}>Batal</button></div>}
      <details className={section}>
        <summary className={summary}>Gabung atau hapus gedung</summary>
        {data.buildings.length > 1 ? (
          <>
            <p className={hint}>Centang gedung lain untuk digabung ke "{building.name}". Denah harus bersentuhan; lantai selevel disatukan.</p>
            {data.buildings.filter((b) => b.id !== building.id).map((b) => (
              <label key={b.id} className={chk}><input type="checkbox" className={check} checked={mergeBl.includes(b.id)} onChange={(e) => setMergeBl(e.target.checked ? [...mergeBl, b.id] : mergeBl.filter((x) => x !== b.id))} /> {b.name}</label>
            ))}
            {(() => {
              const ids = mergeBl.filter((id) => data.buildings.some((b) => b.id === id))
              return <>
                <div className={row}><button className={btn('primary')} disabled={!ids.length} title="Denah digabung, lantai selevel disatukan, gedung lain dihapus. Gedung harus bersentuhan." onClick={async () => {
                  if (!(await confirmDialog({ title: `Gabungkan ${ids.length} gedung ke "${building.name}"?`, body: 'Denah disatukan, lantai selevel digabung, gedung lainnya dihapus.', danger: true, confirmText: 'Gabungkan' }))) return
                  const ok = mergeBuildings(building.id, ids)
                  setMergeMsg(ok ? '' : 'Gagal: denah harus bersentuhan/bertumpuk dan tidak menimpa gedung lain')
                  if (ok) setMergeBl([])
                }}>⊕ Gabungkan {ids.length || ''} gedung</button></div>
                {mergeMsg && <p className={err}>{mergeMsg}</p>}
              </>
            })()}
          </>
        ) : <p className={hint}>Gabung butuh minimal 2 gedung.</p>}
        <button className={cx(btn('danger'), 'mt-2')} disabled={data.buildings.length < 2} title={data.buildings.length < 2 ? 'Gedung terakhir tidak bisa dihapus' : undefined} onClick={async () => {
          if (!(await confirmDialog({ title: `Hapus gedung "${building.name}"?`, body: 'Beserta semua lantai, ruangan, dan perangkatnya.', danger: true, confirmText: 'Hapus' }))) return
          const next = data.buildings.find((b) => b.id !== building.id)!
          removeBuilding(building.id)
          setBuilding(next.id)
        }}>Hapus gedung "{building.name}"</button>
      </details>
    </>
  )
}

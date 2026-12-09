import { Merge, Plus, SquareDashed, X } from '../../icons'
import { sizeM, type Pt } from '../../geo'
import { check, chk, cx, err, h2, hint, input, list as listCls, row, section, select as selectCls, sub, summary, tools } from '../../ui'
import { Button, IconButton } from './controls'
import { Segmented } from './controls'
import { ConfirmAction } from '../ConfirmAction'
import { type EditorCtx } from './ctx'
import { ColorPick } from './shared'
import FloorShape from './FloorShape'
import { DEF } from './consts'
import { resolveStoredColor } from '../../mapPalette'
import { num, unit } from '../../format'
import type { ColumnMode, FacadeMode } from '../../types'

export default function BuildingSection({ ctx }: { ctx: EditorCtx }) {
  const { setBuilding, data, renameBuilding, removeBuilding, updateBuilding, mergeBuildings, removeHole, ed, tool, setTool, draft, mergeBl, setMergeBl, mergeMsg, setMergeMsg, building, floors, bsize, bmode } = ctx
  return (
    <>
      <h2 className={h2}>Gedung</h2>
      <Segmented
        label="Yang diedit"
        value={bmode ? (ed.shape === 'floor' ? 'floor' : 'building') : 'rooms'}
        onChange={(m) => { ed.setMode(m === 'rooms' ? 'rooms' : 'building'); if (m === 'floor') ed.setShape('floor') }}
        size="sm"
        block
        className="my-1"
        options={[
          { value: 'rooms', label: 'Ruangan' },
          { value: 'building', label: 'Gedung' },
          { value: 'floor', label: 'Lantai' },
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
      <p className={hint}>Denah {num(bsize.w, 1)} × {unit(bsize.h, 'm', 1)} · {floors.length} lantai. Ruangan dan perangkat tidak bisa keluar dari denah ini.</p>
      {bmode && ed.shape === 'floor' ? (
        <FloorShape ctx={ctx} />
      ) : bmode ? (
        <>
          <div className={tools}>
            <Button variant="secondary" size="md" pressed={tool === 'brect' && !ed.holeMode} icon={<Plus aria-hidden="true" className="size-4 shrink-0" />} onClick={() => setTool('brect')}>Gedung baru (kotak)</Button>
            <Button variant="secondary" size="md" pressed={tool === 'bpoly' && !ed.holeMode} icon={<Plus aria-hidden="true" className="size-4 shrink-0" />} onClick={() => setTool('bpoly')}>Gedung baru (poligon)</Button>
          </div>
          <div className={tools}>
            <Button
              variant="secondary"
              size="md"
              pressed={tool === 'brect' && ed.holeMode}
              icon={<SquareDashed aria-hidden="true" className="size-4 shrink-0" />}
              title="Gedung berhalaman dalam: lubangi gedung ini dengan halaman dalam (kotak)"
              onClick={() => ed.startHole(false)}
            >
              Halaman dalam (kotak)
            </Button>
            <Button
              variant="secondary"
              size="md"
              pressed={tool === 'bpoly' && ed.holeMode}
              icon={<SquareDashed aria-hidden="true" className="size-4 shrink-0" />}
              title="Gedung berhalaman dalam: lubangi gedung ini dengan halaman dalam (poligon)"
              onClick={() => ed.startHole(true)}
            >
              Halaman dalam (poligon)
            </Button>
          </div>
        </>
      ) : (
        <div className={tools}>
          <Button variant="secondary" size="md" icon={<Plus aria-hidden="true" className="size-4 shrink-0" />} title="Pindah ke mode Bentuk gedung lalu gambar denah gedung baru" onClick={() => { ed.setMode('building'); setTool('brect') }}>
            Gedung baru…
          </Button>
        </div>
      )}
      {(building.holes?.length ?? 0) > 0 && (
        <ul className={cx(listCls, 'my-1 divide-y divide-(--color-border) text-caption')}>
          {building.holes!.map((h, i) => {
            const z = sizeM(h as Pt[])
            return (
              <li key={i} className="flex items-center justify-between gap-2 py-1">
                <span>
                  Halaman dalam {i + 1} <small className={sub}>{num(z.w, 1)} × {unit(z.h, 'm', 1)}</small>
                </span>
                <IconButton
                  label={`Hapus halaman dalam ${i + 1}`}
                  title="Hapus halaman dalam ini (area kembali jadi bagian gedung)"
                  variant="ghost"
                  size="sm"
                  icon={<X aria-hidden="true" className="size-4 shrink-0" />}
                  onClick={() => removeHole(building.id, i)}
                />
              </li>
            )
          })}
        </ul>
      )}
      {ed.shape !== 'floor' && (tool === 'brect' || tool === 'bpoly') && ed.holeMode && <p className={hint}>Gambar halaman dalam (area terbuka di tengah gedung) di dalam denah gedung ini. Tidak boleh menimpa ruangan atau perangkat. {tool === 'brect' ? 'Klik dua sudut.' : 'Klik tiap sudut, Enter atau klik dua kali = selesai.'}</p>}
      {ed.shape !== 'floor' && (tool === 'brect' || tool === 'bpoly') && !ed.holeMode && <p className={hint}>{tool === 'brect' ? 'Klik dua sudut untuk denah gedung baru.' : 'Klik tiap sudut denah. Enter atau klik dua kali = selesai.'}</p>}
      {ed.shape !== 'floor' && tool === 'bpoly' && (
        <div className={row}>
          <Button variant="secondary" size="md" disabled={draft.length < 3} onClick={ed.finishPoly}>Selesai ({draft.length} titik)</Button>
          <Button variant="secondary" size="md" onClick={ed.cancelDraft}>Batal</Button>
        </div>
      )}
      <details className={section}>
        <summary className={summary}>Fasad &amp; kolom 3D</summary>
        <label className={chk}>Fasad kaca 3D
          <select className={selectCls} value={building.facade ?? 'auto'} onChange={(e) => updateBuilding(building.id, { facade: e.target.value === 'auto' ? undefined : (e.target.value as FacadeMode) })}>
            <option value="auto">Otomatis (gedung ≥ 3 lantai)</option>
            <option value="glass">Selalu kaca</option>
            <option value="none">Tanpa fasad kaca</option>
          </select>
        </label>
        <label className={chk}>Kolom struktur 3D
          <select className={selectCls} value={building.columns ?? 'auto'} onChange={(e) => updateBuilding(building.id, { columns: e.target.value === 'auto' ? undefined : (e.target.value as ColumnMode) })}>
            <option value="auto">Otomatis (sudut &amp; bentang)</option>
            <option value="corners">Sudut utama saja</option>
            <option value="none">Tanpa kolom</option>
          </select>
        </label>
        <p className={hint}>Ruangan dengan material tembok Kaca tetap dirender berkaca di 3D meski fasad gedung dimatikan.</p>
      </details>
      <details className={section}>
        <summary className={summary}>Gabung atau hapus gedung</summary>
        {data.buildings.length > 1 ? (
          <>
            <p className={hint}>Centang gedung lain untuk digabung ke &ldquo;{building.name}&rdquo;. Denah harus bersentuhan; lantai selevel disatukan.</p>
            {data.buildings.filter((b) => b.id !== building.id).map((b) => (
              <label key={b.id} className={chk}><input type="checkbox" className={check} checked={mergeBl.includes(b.id)} onChange={(e) => setMergeBl(e.target.checked ? [...mergeBl, b.id] : mergeBl.filter((x) => x !== b.id))} /> {b.name}</label>
            ))}
            {(() => {
              const ids = mergeBl.filter((id) => data.buildings.some((b) => b.id === id))
              return <>
                <div className={cx(row, 'flex-wrap')}>
                  <ConfirmAction
                    variant="secondary"
                    size="md"
                    disabled={!ids.length}
                    icon={<Merge aria-hidden="true" className="size-4 shrink-0" />}
                    title="Denah digabung, lantai selevel disatukan, gedung lain dihapus. Gedung harus bersentuhan."
                    label={`Gabungkan ${ids.length || ''} gedung`}
                    question={`Gabungkan ${ids.length} gedung ke "${building.name}"?`}
                    body="Denah disatukan, lantai selevel digabung, gedung lainnya dihapus."
                    confirmText="Gabungkan"
                    danger
                    onConfirm={() => {
                      const ok = mergeBuildings(building.id, ids)
                      setMergeMsg(ok ? '' : 'Gagal: denah harus bersentuhan/bertumpuk dan tidak menimpa gedung lain')
                      if (ok) setMergeBl([])
                    }}
                  />
                </div>
                {mergeMsg && <p className={err}>{mergeMsg}</p>}
              </>
            })()}
          </>
        ) : <p className={hint}>Gabung butuh minimal 2 gedung.</p>}
        <ConfirmAction
          variant="danger"
          size="md"
          className="mt-2"
          disabled={data.buildings.length < 2}
          title={data.buildings.length < 2 ? 'Gedung terakhir tidak bisa dihapus' : undefined}
          label={`Hapus gedung “${building.name}”`}
          question={`Hapus gedung "${building.name}"?`}
          body="Beserta semua lantai, ruangan, dan perangkatnya."
          confirmText="Hapus"
          danger
          onConfirm={() => {
            const next = data.buildings.find((b) => b.id !== building.id)!
            removeBuilding(building.id)
            setBuilding(next.id)
          }}
        />
      </details>
    </>
  )
}

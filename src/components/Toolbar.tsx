import { useStore } from 'zustand'
import { useDataStore } from '../dataStore'
import { useEditor, type Tool } from '../editorStore'
import type { DeviceType } from '../types'

const undoRedo = useDataStore.temporal

const SHORTCUTS: [string, string][] = [
  ['V', 'Pilih'], ['B', 'Kotak (ruangan / gedung di mode gedung)'], ['P', 'Poligon'], ['M', 'Penggaris'], ['K', 'Kabel'], ['1-4', 'Router / Switch / AP / Server'],
  ['Ctrl+C / V / D', 'Salin / tempel / duplikat'], ['Ctrl+Z / Y', 'Undo / redo'], ['Ctrl+A', 'Pilih semua'], ['Delete', 'Hapus pilihan'],
  ['Panah (Shift)', 'Geser 0,5 m (5 m)'], ['R / Shift+R', 'Putar ±90°'], ['L', 'Kunci / buka kunci ruangan'], ['F', 'Zoom ke pilihan / gedung'],
  ['Shift+seret', 'Kotak pilih'], ['Shift saat gambar', 'Ortho 45° (kotak: persegi)'], ['Alt (tahan)', 'Matikan snap sementara'], ['F3', 'Snap on/off'], ['F8', 'Ortho on/off'],
  ['Ketik angka saat gambar', 'Ukuran pasti: 5x3 + Enter (kotak), 4 atau 4a90 + Enter (poligon/ukur)'], ['Enter / Esc', 'Selesai poligon / batal'],
]

// Toolbar melayang ala CAD di atas peta + lembar bantuan pintasan
export default function Toolbar() {
  const ed = useEditor()
  const past = useStore(undoRedo, (s) => s.pastStates.length)
  const future = useStore(undoRedo, (s) => s.futureStates.length)
  const bmode = ed.mode === 'building'
  const tools: { id: Tool; label: string; key: string }[] = [
    { id: 'select', label: 'Pilih', key: 'V' },
    { id: bmode ? 'brect' : 'rect', label: 'Kotak', key: 'B' },
    { id: bmode ? 'bpoly' : 'poly', label: 'Poligon', key: 'P' },
    { id: 'ruler', label: 'Ukur', key: 'M' },
    ...(bmode ? [] : [{ id: 'link' as Tool, label: 'Kabel', key: 'K' }]),
  ]
  const devs: { id: DeviceType; label: string }[] = [{ id: 'router', label: 'Router' }, { id: 'switch', label: 'Switch' }, { id: 'ap', label: 'AP' }, { id: 'server', label: 'Server' }]

  return (
    <>
      <div className="toolbar">
        {tools.map((t) => <button key={t.id} className={ed.tool === t.id ? 'on' : ''} title={`${t.label} (${t.key})`} onClick={() => ed.setTool(t.id)}>{t.label}</button>)}
        {!bmode && <span className="sep" />}
        {!bmode && devs.map((d, i) => <button key={d.id} className={ed.tool === 'device' && ed.deviceType === d.id ? 'on' : ''} title={`${d.label} (${i + 1})`} onClick={() => ed.setTool('device', d.id)}>{d.label}</button>)}
        <span className="sep" />
        <button disabled={!past} title="Undo (Ctrl+Z)" onClick={() => undoRedo.getState().undo()}>↶</button>
        <button disabled={!future} title="Redo (Ctrl+Y)" onClick={() => undoRedo.getState().redo()}>↷</button>
        <span className="sep" />
        <button className={ed.snapOn ? 'on' : ''} title="Snap ke sudut/tengah/garis bantu (F3). Tahan Alt = mati sementara" onClick={ed.toggleSnap}>Snap</button>
        <button className={ed.ortho ? 'on' : ''} title="Ortho 45° (F8). Shift = sementara" onClick={ed.toggleOrtho}>Ortho</button>
        <select title="Grid snap" value={ed.grid} onChange={(e) => ed.setGrid(Number(e.target.value))}>
          {[0, 0.5, 1, 2, 5].map((g) => <option key={g} value={g}>{g ? `Grid ${g} m` : 'Grid mati'}</option>)}
        </select>
        <span className="sep" />
        <button title="Zoom ke pilihan / gedung (F)" onClick={ed.requestFit}>⤢</button>
        <button title="Pintasan keyboard (?)" onClick={() => ed.setHelp(!ed.help)}>?</button>
      </div>
      {ed.help && (
        <div className="help" onClick={() => ed.setHelp(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <h3>Pintasan & tips <button onClick={() => ed.setHelp(false)}>×</button></h3>
            <table><tbody>{SHORTCUTS.map(([k, d]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{d}</td></tr>)}</tbody></table>
          </div>
        </div>
      )}
    </>
  )
}

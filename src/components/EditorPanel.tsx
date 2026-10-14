import { useEffect, useState } from 'react'
import { useMapStore } from '../store'
import { useDataStore } from '../dataStore'
import { follow, me, redo, setMyName, setPresence, undo, undoAll, useFollow, useMe, usePeerList, useSync, useUndo } from '../collab'
import { mods, useEditor, useEditorStable, wallSnap, type Arrange, type Tool } from '../editorStore'
import type { DeviceType, LinkKind, RoomProps } from '../types'
import HistoryPanel from './HistoryPanel'
import PlanPanel from './PlanPanel'
import Leaderboard from './Leaderboard' // TEMPORARY
import { linkMeta, linkScope } from '../links'
import { joinOrder, stairIndex, stairInfo, stairSpec } from '../stairs'
import { findIssues, isIPv4, isMac, type Issue } from '../checks'
import { FLOOR_H } from '../links'
import PortGrid from './PortGrid'
import StatusSwitch from './StatusSwitch'
import { center, distM, mPerDeg, open, pointInRing, resizeToM, sizeM, translate, type Pt } from '../geo'
import { btn, check, chk, cx, dot, err, grid2, h2, h3, hint, input, item, label as labelCls, list as listCls, panel, row, section, seg, segBtn, select as selectCls, sub, summary, tools } from '../ui'
import { Check, CircleAlert, DoorOpen, FlipHorizontal2, FlipVertical2, Footprints, MoveHorizontal, RotateCw, Square, SquareX, Layers, PencilRuler, RotateCcw, Router as RouterIcon, Search, Server, ShieldCheck, SlidersHorizontal, TriangleAlert, Waypoints, Wifi, type LucideIcon } from 'lucide-react'

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: 'select', label: 'Pilih', hint: 'Klik ruangan (Shift = tambah pilihan, Ctrl+A = semua). Shift+seret = kotak pilih. Seret titik bulat = bentuk, kotak biru = ukuran, lingkaran tengah = geser. Klik titik kecil di sisi = tambah titik; klik dua kali titik = hapus. Panah = geser 0,5 m (Shift 5 m).' },
  { id: 'rect', label: 'Kotak', hint: 'Klik dua sudut berseberangan. Garis bantu muncul saat sejajar dengan ruangan lain.' },
  { id: 'poly', label: 'Poligon', hint: 'Klik tiap sudut. Enter atau klik dua kali = selesai. Backspace = undo titik. Esc = batal.' },
]

const DEVICES: { id: DeviceType; label: string }[] = [{ id: 'router', label: 'Router' }, { id: 'switch', label: 'Switch' }, { id: 'ap', label: 'AP' }, { id: 'server', label: 'Server' }]
const ARRANGE: [Arrange, string, string][] = [['left', '⇤', 'Rata kiri'], ['cx', '↔', 'Tengah horizontal'], ['right', '⇥', 'Rata kanan'], ['top', '⤒', 'Rata atas'], ['cy', '↕', 'Tengah vertikal'], ['bottom', '⤓', 'Rata bawah'], ['distH', '⇹', 'Sebar horizontal (min 3)'], ['distV', '⥮', 'Sebar vertikal (min 3)']]

// Preset model perangkat: mengisi jenis, model, jumlah port, dan catatan
const PRESETS: { label: string; type: DeviceType; model: string; ports: number; notes: string }[] = [
  { label: 'MikroTik hAP lite (RB941-2nD-TC)', type: 'router', model: 'MikroTik RB941-2nD-TC', ports: 4, notes: '4x Ethernet 10/100, WiFi 2.4 GHz 802.11b/g/n, RouterOS L4' },
  { label: 'MikroTik hEX (RB750Gr3)', type: 'router', model: 'MikroTik RB750Gr3', ports: 5, notes: '5x Gigabit Ethernet, RouterOS L4' },
  { label: 'MikroTik CRS326-24G-2S+', type: 'switch', model: 'MikroTik CRS326-24G-2S+RM', ports: 26, notes: '24x Gigabit + 2x SFP+' },
  { label: 'TP-Link TL-SG1024D', type: 'switch', model: 'TP-Link TL-SG1024D', ports: 24, notes: '24x Gigabit unmanaged' },
  { label: 'MikroTik cAP ac', type: 'ap', model: 'MikroTik RBcAPGi-5acD2nD', ports: 2, notes: 'Dual-band 802.11ac, 2x Gigabit' },
  { label: 'Ubiquiti UniFi U6-Lite', type: 'ap', model: 'Ubiquiti U6-Lite', ports: 1, notes: 'WiFi 6, PoE' },
  { label: 'Server rack 1U', type: 'server', model: 'Server 1U', ports: 2, notes: '' },
]
const csv = (rows: (string | number)[][]) => rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
const download = (name: string, text: string, type: string) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
}

// Pemilih warna dengan tombol reset ke warna bawaan
function ColorPick({ value, fallback, onChange }: { value?: string; fallback: string; onChange: (c: string | undefined) => void }) {
  return (
    <span className="inline-flex flex-none items-center gap-0.5">
      <input type="color" className="size-7 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5 [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0" title="Ganti warna" value={value ?? fallback} onClick={(e) => e.stopPropagation()} onChange={(e) => onChange(e.target.value)} />
      {value && <button type="button" className={cx(btn('ghost', 'sm'), 'size-7 px-0')} title="Kembalikan ke warna bawaan" onClick={(e) => { e.stopPropagation(); onChange(undefined) }}><RotateCcw className="size-3.5" /></button>}
    </span>
  )
}
// Tambah cepat dari panel ruangan: perangkat ditaruh di dalam ruangan, pintu lewat alat Pintu
const QUICK: ['door' | DeviceType, LucideIcon, string][] = [['door', DoorOpen, 'Pintu'], ['ap', Wifi, 'AP'], ['switch', Waypoints, 'Switch'], ['router', RouterIcon, 'Router'], ['server', Server, 'Server']]
// Titik di dalam ruangan dekat titik tengah; perangkat ke-n digeser 1 m ke kanan (bergantian kiri) supaya tidak bertumpuk
function insideNear(ring: Pt[], c: Pt, n: number): Pt {
  const m = mPerDeg(c[1])
  for (const k of [n, n + 1, n + 2, 0]) {
    const dx = (k % 2 ? -1 : 1) * Math.ceil(k / 2)
    const p: Pt = [c[0] + dx / m.x, c[1]]
    if (pointInRing(p, ring)) return p
  }
  return pointInRing(c, ring) ? c : ring[0]
}
// Jarak penggaris saat ini: komponen kecil sendiri karena ikut berubah di setiap gerakan kursor
function RulerM() {
  const m = useEditor((s) => (s.draft.length >= 2 ? distM(s.draft[0], s.draft[1]) : s.draft.length && s.cursor ? distM(s.draft[0], s.cursor) : 0))
  return <>{m.toFixed(2)}</>
}
const DEF = { building: '#adb5bd', floor: '#ffec99', room: '#a5d8ff', corridor: '#f1f3f5' }
const KINDS: [RoomProps['kind'], LucideIcon, string][] = [['room', Square, 'Ruang'], ['corridor', MoveHorizontal, 'Koridor'], ['void', SquareX, 'Void'], ['stair', Footprints, 'Tangga']]

// Isian angka: disimpan saat Enter atau keluar dari kotak, Esc = kembalikan
function NumField({ label, value, digits = 2, step, min, onCommit }: { label: string; value: number; digits?: number; step?: string; min?: string; onCommit: (v: number) => void }) {
  const txt = value.toFixed(digits)
  return (
    <label className={labelCls}>{label} <input className={input} type="number" step={step} min={min} key={txt} defaultValue={txt}
      onBlur={(e) => { const v = e.target.value.trim() === '' ? NaN : Number(e.target.value); if (Number.isFinite(v) && v.toFixed(digits) !== txt) onCommit(v); else e.target.value = txt }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = txt; e.currentTarget.blur() } }} /></label>
  )
}
const LINKS: { id: LinkKind; label: string }[] = [{ id: 'utp', label: 'UTP' }, { id: 'fiber', label: 'Fiber' }, { id: 'wireless', label: 'Wireless' }]


export default function EditorPanel() {
  const { buildingId, level, setLevel, setBuilding } = useMapStore()
  const { data, renameBuilding, removeBuilding, addFloor, renameFloor, removeFloor, updateRoom, setPts, updateDevice, updateLink, addLink, straightenLink, routeLinks, importAll, updateBuilding, updateFloor, swapFloors, mergeFloors, mergeBuildings, removeHole, setDoorWidth, updateDoor, joinStairs, detachStair, setStairTo, flipStair } = useDataStore()
  const ed = useEditorStable()
  const { tool, setTool, selectedIds, select, setEditing, draft } = ed
  const past = useUndo((s) => s.canUndo)
  const future = useUndo((s) => s.canRedo)
  const sync = useSync((s) => s.status)
  const peers = usePeerList()
  const following = useFollow((s) => s.id)
  const myName = useMe((s) => s.name)
  const clip = ed.clipboard.rooms.length + ed.clipboard.devices.length
  const [newFloor, setNewFloor] = useState('')
  const [mergeFl, setMergeFl] = useState<number[]>([]) // lantai yang dicentang untuk digabung
  const [mergeBl, setMergeBl] = useState<string[]>([]) // gedung lain yang dicentang untuk digabung ke gedung aktif
  const [mergeMsg, setMergeMsg] = useState('')
  const [copyFloor, setCopyFloor] = useState(false)
  const [mergeMode, setMergeMode] = useState(false) // daftar lantai menampilkan kotak centang untuk digabung
  const [tab, setTab] = useState<'struktur' | 'alat' | 'daftar' | 'periksa'>('struktur')
  const [query, setQuery] = useState('') // pencarian di tab Cari & daftar
  const [insertAt, setInsertAt] = useState<'top' | 'below'>('top') // lantai baru: paling atas / di bawah lantai aktif
  const { showLinks, showLabels, toggleView } = useMapStore()

  // Pindah gedung/lantai: buang pilihan yang tidak ada di lantai baru (pilihan yang dibuat bersamaan dengan pindah lantai tetap)
  useEffect(() => {
    const d = useDataStore.getState().data, ids = useEditor.getState().selectedIds
    if (!d || !ids.length) return
    const here = (f: { properties: { id: string; building: string; level: number } }) => ids.includes(f.properties.id) && f.properties.building === buildingId && f.properties.level === level
    const keep = [...d.rooms.features.filter(here), ...d.devices.features.filter(here), ...d.doors.features.filter(here)].map((f) => f.properties.id)
    if (keep.length !== ids.length) select(keep)
  }, [level, buildingId, select])
  // Pemeriksaan denah cukup berat (cek tumpang tindih tiap pasang ruangan): dihitung setelah data diam 400 ms, bukan di setiap frame seret
  const [issues, setIssues] = useState<Issue[]>([])
  useEffect(() => { if (!data) return; const t = setTimeout(() => setIssues(findIssues(data)), 400); return () => clearTimeout(t) }, [data])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      const s = useEditor.getState()
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      const step = e.shiftKey ? 5 : 0.5
      // Ketik ukuran saat menggambar (CAD dynamic input)
      if (!mod && s.draft.length && ['rect', 'brect', 'stair', 'void', 'poly', 'bpoly', 'ruler'].includes(s.tool)) {
        if (/^[0-9.,xXa]$/.test(e.key) || (e.key === 'Backspace' && s.numInput)) { e.preventDefault(); s.typeKey(e.key); return }
        if (e.key === 'Enter' && s.numInput) { e.preventDefault(); s.commitTyped(); return }
      }
      const bm = s.mode === 'building'
      if (e.key === 'F3') { e.preventDefault(); s.toggleSnap(); return }
      if (e.key === 'F8') { e.preventDefault(); s.toggleOrtho(); return }
      if (!mod && !e.altKey) {
        const dev: Record<string, DeviceType> = { '1': 'router', '2': 'switch', '3': 'ap', '4': 'server' }
        if (k === 'v') { s.setTool('select'); return }
        if (k === 'b') { s.setTool(bm ? 'brect' : 'rect'); return }
        if (k === 'p') { s.setTool(bm ? 'bpoly' : 'poly'); return }
        if (k === 'm') { s.setTool('ruler'); return }
        if (!bm && k === 'd') { s.setTool('door'); return }
        if (!bm && k === 'o') { s.setTool('void'); return }
        if (!bm && k === 't') { if (s.tool === 'stair') s.setStairKind(s.stairKind === 'tangga' ? 'landing' : s.stairKind === 'landing' ? 'u' : s.stairKind === 'u' ? 'flat' : 'tangga'); else s.setTool('stair'); return } // T lagi = ganti bentuk
        if (k === 'x') { s.toggleFocus(); return }
        if (k === 'f') { s.requestFit(); return }
        if (k === 'l') { s.toggleLock(); return }
        if (e.key === '?') { s.setHelp(!s.help); return }
        if (!bm && k === 'k') { s.setTool('link'); return }
        if (!bm && dev[k]) { s.setTool('device', dev[k]); return }
      }
      if (mod && k === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)() }
      else if (mod && k === 'y') { e.preventDefault(); redo() }
      else if (!mod && k === 'r' && s.selectedIds.length) s.rotate(e.shiftKey ? -90 : 90)
      else if (!mod && (e.key === ',' || e.key === '.') && s.selectedIds.length) s.rotate(e.key === '.' ? 15 : -15)
      else if (mod && k === 'c') s.copy()
      else if (mod && k === 'v') { e.preventDefault(); s.paste() }
      else if (mod && k === 'd') { e.preventDefault(); s.duplicate() }
      else if (mod && k === 'a') { e.preventDefault(); s.selectAll() }
      else if (mod && k === 'j') { e.preventDefault(); s.mergeRooms() }
      else if (e.key === 'Escape') { if (s.draft.length) s.cancelDraft(); else if (s.tool !== 'select') s.setTool('select'); else s.select([]) }
      else if (e.key === 'Enter' && s.tool === 'poly') s.finishPoly()
      else if (e.key === 'Backspace' && s.draft.length) s.popDraft()
      else if ((e.key === 'Delete' || e.key === 'Backspace') && s.selectedIds.length) s.deleteSelected()
      else if (e.key.startsWith('Arrow') && s.selectedIds.length) {
        e.preventDefault()
        s.nudge(e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0)
      }
    }
    const track = (e: KeyboardEvent) => { mods.alt = e.altKey; mods.shift = e.shiftKey }
    const reset = () => { mods.alt = false; mods.shift = false }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keydown', track)
    window.addEventListener('keyup', track)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keydown', track)
      window.removeEventListener('keyup', track)
      window.removeEventListener('blur', reset)
    }
  }, [])

  useEffect(() => {
    // Offline dengan perubahan yang belum terkirim: tahan penutupan tab
    const warn = (e: BeforeUnloadEvent) => { if (useSync.getState().status !== 'online' && useUndo.getState().canUndo) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  // Kabari kolaborator: gedung/lantai yang sedang dibuka dan item yang dipilih
  useEffect(() => { setPresence({ sel: selectedIds, bid: buildingId, level }) }, [selectedIds, buildingId, level])
  useEffect(() => () => setPresence({ cursor: null, sel: [] }), [])

  if (!data) return null
  const building = data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]
  const floors = building.floors
  const rooms = data.rooms.features.filter((f) => f.properties.building === building.id && f.properties.level === level)
  // tangga/bordes dari lantai lain bisa terpilih (Ctrl+klik bayangannya) dan tetap diedit dari lantai ini
  const sel = data.rooms.features.filter((f) => f.properties.building === building.id && selectedIds.includes(f.properties.id) && (f.properties.level === level || f.properties.kind === 'stair'))
  const devs = data.devices.features.filter((f) => f.properties.building === building.id && f.properties.level === level)
  const devF = (id: string) => data.devices.features.find((f) => f.properties.id === id)
  const lenOf = (l: (typeof data.links)[number]) => { const a = devF(l.a), b = devF(l.b); return a && b ? linkMeta(l, a, b).meters : 0 }
  const scopeOf = (l: (typeof data.links)[number]) => { const a = devF(l.a), b = devF(l.b); return a && b ? linkScope(a, b) : 'floor' }
  const SCOPE = { floor: '', 'cross-floor': 'antar lantai', backbone: 'backbone antar gedung' } as const
  const crossLinks = data.links.filter((l) => scopeOf(l) !== 'floor' && [l.a, l.b].some((i) => devF(i)?.properties.building === building.id))
  const floorLabel = (f: { properties: { building: string; level: number } }) => { const b = data.buildings.find((x) => x.id === f.properties.building); return `${b?.name} · ${b?.floors.find((x) => x.level === f.properties.level)?.name.trim() ?? f.properties.level}` }
  const floorLinks = data.links.filter((l) => devs.some((d) => d.properties.id === l.a) && devs.some((d) => d.properties.id === l.b))
  const totals = data.links.reduce<Record<string, number>>((t, l) => ({ ...t, [l.kind]: (t[l.kind] ?? 0) + lenOf(l) }), {})
  const link = data.links.find((l) => selectedIds.length === 1 && l.id === selectedIds[0])
  const devName = (id: string) => data.devices.features.find((f) => f.properties.id === id)?.properties.name ?? id
  const dev = devs.find((f) => selectedIds.length === 1 && f.properties.id === selectedIds[0])
  const floorDoors = data.doors.features.filter((f) => f.properties.building === building.id && f.properties.level === level)
  const door = floorDoors.find((f) => selectedIds.length === 1 && f.properties.id === selectedIds[0])
  const room = sel.length === 1 ? sel[0] : undefined
  const pts = room && open(room.geometry.coordinates[0])
  const size = pts && sizeM(pts)
  const c = pts && center(pts)

  // Buka objek di gedung/lantainya, pilih, dan arahkan kamera ke sana
  const goTo = (bid: string, lv: number, ids: string[]) => {
    if (bid !== building.id) setBuilding(bid)
    setLevel(lv)
    setTool('select')
    select(ids)
    ed.requestFit()
  }
  const bsize = sizeM(building.outline as Pt[])
  const bmode = ed.mode === 'building'
  const bsec = (
    <>
      <h2 className={h2}>Gedung</h2>
      <div className={cx(seg, 'my-1 flex w-full')} role="group" aria-label="Yang diedit">
        <button className={cx(segBtn(!bmode), 'flex-1 py-1.5')} onClick={() => ed.setMode('rooms')} title="Gambar dan ubah ruangan, tangga, pintu, perangkat di lantai aktif">Lantai & ruangan</button>
        <button className={cx(segBtn(bmode), 'flex-1 py-1.5')} onClick={() => ed.setMode('building')} title="Ubah bentuk, ukuran, dan posisi denah gedung">Bentuk gedung</button>
      </div>
      <label className={chk}>Gedung aktif
        <select className={selectCls} value={building.id} onChange={(e) => setBuilding(e.target.value)}>
          {data.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
      <div className={row}>
        <input className={input} value={building.name} placeholder="Nama gedung" onChange={(e) => renameBuilding(building.id, e.target.value)} />
        <ColorPick value={building.color} fallback={DEF.building} onChange={(c) => updateBuilding(building.id, { color: c })} />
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
                <div className={row}><button className={btn('primary')} disabled={!ids.length} title="Denah digabung, lantai selevel disatukan, gedung lain dihapus. Gedung harus bersentuhan." onClick={() => {
                  if (!confirm(`Gabungkan ${ids.length} gedung ke "${building.name}"? Denah disatukan, lantai selevel digabung, gedung lainnya dihapus.`)) return
                  const ok = mergeBuildings(building.id, ids)
                  setMergeMsg(ok ? '' : 'Gagal: denah harus bersentuhan/bertumpuk dan tidak menimpa gedung lain')
                  if (ok) setMergeBl([])
                }}>⊕ Gabungkan {ids.length || ''} gedung</button></div>
                {mergeMsg && <p className={err}>{mergeMsg}</p>}
              </>
            })()}
          </>
        ) : <p className={hint}>Gabung butuh minimal 2 gedung.</p>}
        <button className={cx(btn('danger'), 'mt-2')} disabled={data.buildings.length < 2} title={data.buildings.length < 2 ? 'Gedung terakhir tidak bisa dihapus' : undefined} onClick={() => {
          if (!confirm(`Hapus gedung "${building.name}" beserta semua lantai, ruangan, dan perangkatnya?`)) return
          const next = data.buildings.find((b) => b.id !== building.id)!
          removeBuilding(building.id)
          setBuilding(next.id)
        }}>Hapus gedung "{building.name}"</button>
      </details>
    </>
  )

  return (
    <aside className={panel}>
      <div className="sticky -top-3.5 z-5 -mx-4 -mt-3.5 mb-3 border-b border-slate-200 bg-white/95 px-4 pt-3.5 pb-3 backdrop-blur">
        <div className="mb-2.5 flex items-center gap-2 pr-9">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary-600 text-white shadow-sm shadow-primary-600/30"><PencilRuler className="size-4" /></span>
          <h1 className="text-base font-semibold tracking-tight text-slate-900">Editor peta</h1>
          <span className={cx('ml-auto flex items-center gap-1.5 text-xs font-medium whitespace-nowrap', sync === 'online' ? 'text-emerald-700' : sync === 'connecting' ? 'text-slate-500' : 'text-red-600')} title={sync === 'online' ? 'Perubahan langsung dikirim ke semua orang yang membuka peta ini dan disimpan otomatis di server' : sync === 'connecting' ? 'Menyambung ke server…' : 'Offline: perubahan tersimpan di browser dan dikirim saat tersambung lagi'}>
            <span className={cx('size-2 rounded-full', sync === 'online' ? 'bg-emerald-500 shadow-[0_0_0_3px_rgb(16_185_129/0.2)]' : sync === 'connecting' ? 'animate-pulse bg-slate-400' : 'bg-red-500')} />
            {sync === 'online' ? 'Tersimpan' : sync === 'connecting' ? 'Menyambung' : 'Offline'}
          </span>
        </div>
        <div className="flex gap-1.5">
          <button className={cx(btn('primary'), 'flex-1')} onClick={() => setEditing(false)}><Check className="size-4" /> Selesai</button>
          <button className={btn('danger')} disabled={!past} title="Urungkan semua perubahan yang kamu buat di sesi ini (perubahan orang lain tetap)" onClick={() => {
            if (confirm('Urungkan SEMUA perubahan yang kamu buat sejak membuka peta ini? Perubahan orang lain tidak ikut.')) { undoAll(); setEditing(false) }
          }}><RotateCcw className="size-4" /> Batal edit</button>
        </div>
      </div>
      <label className="flex items-center gap-2 text-xs font-medium text-slate-600" title="Nama ini terlihat oleh editor lain dan tercatat di riwayat">
        <span className="flex size-7 flex-none items-center justify-center rounded-full text-xs font-bold text-white shadow-sm" style={{ background: me.color }}>{(myName.trim()[0] ?? '?').toUpperCase()}</span>
        <input className={cx(input, 'py-1')} value={myName} placeholder="Namamu" onChange={(e) => setMyName(e.target.value)} />
      </label>
      {peers.length > 0 && <div className="my-1 flex flex-wrap gap-1">{peers.map((p) => <button key={p.id} className={cx('cursor-pointer rounded-full border-2 px-2.5 py-0.5 text-xs font-medium text-white', following === p.id ? 'border-slate-900 shadow-[0_0_0_2px_#fff,0_0_0_4px_#0f172a]' : 'border-transparent')} style={{ background: p.user.color }} title={following === p.id ? 'Berhenti menonton' : `Tonton ${p.user.name}: kamera mengikuti dia`} onClick={() => follow(following === p.id ? null : p.id)}>{following === p.id ? '👁 ' : ''}{p.user.name}</button>)}</div>}
      {ed.notice && <p className={err}>{ed.notice}</p>}
      {ed.mode !== 'building' && (<>
      {!selectedIds.length && !draft.length && <p className={cx(hint, 'mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5')}>Klik ruangan, tangga, pintu, kabel, atau perangkat di peta untuk mengubahnya. Gambar baru lewat toolbar di atas peta (B kotak, P poligon, T tangga · ? = bantuan).</p>}
      {selectedIds.length > 1 && (() => {
        const nDev = selectedIds.filter((id) => devs.some((f) => f.properties.id === id)).length
        const plain = sel.filter((r) => r.properties.kind !== 'stair')
        const allLocked = sel.length > 0 && sel.every((r) => r.properties.locked)
        return (
        <div>
          <h2 className={h2}>{selectedIds.length} item terpilih <small className="ml-1 text-xs text-slate-400">{[sel.length && `${sel.length} ruangan`, nDev && `${nDev} perangkat`].filter(Boolean).join(' · ')}</small></h2>
          {sel.length > 1 && <>
            <h3 className={h3}>Rata & sebar</h3>
            <div className={tools}>{ARRANGE.map(([k, ic, t]) => <button className={btn()} key={k} title={t} disabled={k.startsWith('dist') && sel.length < 3} onClick={() => ed.arrange(k)}>{ic}</button>)}</div>
            <div className={tools}>
              <button className={btn()} title="Lebar semua = lebar ruangan pertama yang dipilih" onClick={() => ed.matchSize('w')}>Samakan lebar</button>
              <button className={btn()} title="Panjang semua = panjang ruangan pertama yang dipilih" onClick={() => ed.matchSize('h')}>Samakan panjang</button>
            </div>
            <div className={tools}><button className={btn()} title="Gabungkan ruangan terpilih jadi satu (Ctrl+J). Harus satu lantai dan bersentuhan/bertumpuk" onClick={ed.mergeRooms}>⊕ Gabungkan ruangan · Ctrl+J</button></div>
          </>}
          {sel.length > 0 && <>
            <h3 className={h3}>Putar & balik</h3>
            <div className={tools}>
              <button className={btn()} title="Putar −90° (Shift+R)" onClick={() => ed.rotate(-90)}><RotateCcw className="size-3.5" />90°</button>
              <button className={btn()} title="Putar +90° (R)" onClick={() => ed.rotate(90)}><RotateCw className="size-3.5" />90°</button>
              <button className={btn()} title="Putar −15° ( , )" onClick={() => ed.rotate(-15)}><RotateCcw className="size-3.5" />15°</button>
              <button className={btn()} title="Putar +15° ( . )" onClick={() => ed.rotate(15)}><RotateCw className="size-3.5" />15°</button>
              <button className={btn()} title="Balik horizontal" onClick={() => ed.flip('h')}><FlipHorizontal2 className="size-4" /></button>
              <button className={btn()} title="Balik vertikal" onClick={() => ed.flip('v')}><FlipVertical2 className="size-4" /></button>
            </div>
            <h3 className={h3}>Ubah semua ruangan terpilih</h3>
            <label className={chk}>Warna <ColorPick value={undefined} fallback={DEF.room} onChange={(c) => sel.forEach((r) => updateRoom(r.properties.id, { color: c }))} /></label>
            {plain.length > 0 && <div className={cx(seg, 'my-1 flex w-full')} role="group" aria-label="Jenis semua ruangan terpilih (tangga tidak ikut)">
              {KINDS.filter(([k]) => k !== 'stair').map(([k, Ic, t]) => <button key={k} className={cx(segBtn(plain.every((r) => r.properties.kind === k)), 'flex-1 py-1.5')} onClick={() => plain.forEach((r) => updateRoom(r.properties.id, { kind: k }))}><Ic className="mr-1 inline size-3.5 align-[-2px]" />{t}</button>)}
            </div>}
            <label className={chk}><input type="checkbox" className={check} checked={allLocked} onChange={ed.toggleLock} /> Kunci semua · L</label>
          </>}
          <div className={tools}>
            <button className={btn()} title="Ctrl+C" onClick={ed.copy}>Salin</button>
            <button className={btn()} title="Ctrl+D" disabled={!sel.length && !nDev} onClick={ed.duplicate}>Duplikat</button>
          </div>
          <button className={cx(btn('danger'), 'mt-2')} title="Delete" onClick={ed.deleteSelected}>Hapus semua terpilih</button>
        </div>
        )
      })()}
      {link && (
        <div>
          <h2 className={h2}>Kabel terpilih</h2>
          <p className={hint}>{devName(link.a)} ↔ {devName(link.b)}</p>
          <label className={labelCls}>Jenis
            <select className={selectCls} value={link.kind} onChange={(e) => updateLink(link.id, { kind: e.target.value as LinkKind })}>
              {LINKS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </label>
          <label className={labelCls}>Label <input className={input} value={link.label ?? ''} onChange={(e) => updateLink(link.id, { label: e.target.value })} /></label>
          <div className={grid2}>
            <label className={labelCls}>Port {devName(link.a)} <input className={input} value={link.portA ?? ''} placeholder="ether1" onChange={(e) => updateLink(link.id, { portA: e.target.value })} /></label>
            <label className={labelCls}>Port {devName(link.b)} <input className={input} value={link.portB ?? ''} placeholder="ether2" onChange={(e) => updateLink(link.id, { portB: e.target.value })} /></label>
          </div>
          {scopeOf(link) !== 'floor' && (() => { const a = devF(link.a), b = devF(link.b), m = a && b ? linkMeta(link, a, b) : null; return m && <p className={hint}><b>Kabel {SCOPE[scopeOf(link)]}</b>: {m.flat.toFixed(1)} m mendatar + {m.rise.toFixed(1)} m vertikal ({scopeOf(link) === 'backbone' ? 'turun ke lantai dasar di kedua ujung' : '3,5 m per lantai'}). {devF(link.a) && floorLabel(devF(link.a)!)} ↔ {devF(link.b) && floorLabel(devF(link.b)!)}</p> })()}
          <p className={hint}>Panjang jalur: <b>{lenOf(link).toFixed(1)} m</b> ({(link.via?.length ?? 0)} belokan manual{link.route === 'orth' ? ', rute siku otomatis' : ''}). Seret titik di kabel untuk membelok.</p>
          <div className={tools}>
            <button className={btn()} onClick={() => routeLinks([link.id], 'straight')}>Lurus</button>
            <button className={btn()} onClick={() => routeLinks([link.id], 'orth')}>Siku otomatis</button>
            <button className={btn()} title="Tempelkan semua titik belok yang dekat (<1 m) ke tembok ruangan terdekat" onClick={() => { const m = mPerDeg(link.via?.[0]?.[1] ?? -7); updateLink(link.id, { via: link.via?.map((p) => wallSnap(p, 1 / m.x)?.pt ?? p), route: 'straight' }) }}>Tempel ke tembok</button>
            <button className={btn()} title="Titik belok yang nyaris lurus diluruskan ke horizontal/vertikal" onClick={() => straightenLink(link.id)}>Rapikan miring</button>
          </div>
          <button className={cx(btn('danger'), 'mt-2')} title="Delete" onClick={ed.deleteSelected}>Hapus kabel</button>
        </div>
      )}
      {door && (
        <div>
          <h2 className={h2}>Pintu terpilih</h2>
          <NumField label="Lebar (m)" value={door.properties.width} digits={2} step="0.1" min="0.4" onCommit={(v) => { if (v >= 0.4) setDoorWidth(door.properties.id, v) }} />
          <label className={chk}><input type="checkbox" className={check} checked={!!door.properties.open} onChange={(e) => updateDoor(door.properties.id, { open: e.target.checked })} /> Tampilkan terbuka</label>
          {door.properties.open && (
            <>
              <label className={chk}><input type="checkbox" className={check} checked={!!door.properties.out} onChange={(e) => updateDoor(door.properties.id, { out: e.target.checked })} /> Ayun ke luar ruangan</label>
              <label className={chk}><input type="checkbox" className={check} checked={!!door.properties.flip} onChange={(e) => updateDoor(door.properties.id, { flip: e.target.checked })} /> Engsel di sisi sebaliknya</label>
            </>
          )}
          <p className={hint}>Seret tanda oranye di peta untuk menggeser di sepanjang sisi ruangan.</p>
          <button className={cx(btn('danger'), 'mt-2')} title="Delete" onClick={ed.deleteSelected}>Hapus pintu</button>
        </div>
      )}
      {dev && (
        <div>
          <h2 className={h2}>{DEVICES.find((d) => d.id === dev.properties.type)?.label ?? 'Perangkat'} terpilih <small className="ml-1 text-xs text-slate-400">· {dev.properties.room || 'di luar ruangan'}</small></h2>
          <label className={labelCls}>Nama <input className={input} value={dev.properties.name} onChange={(e) => updateDevice(dev.properties.id, { name: e.target.value })} /></label>
          <div className={grid2}>
            <label className={labelCls}>Jenis
              <select className={selectCls} value={dev.properties.type} onChange={(e) => updateDevice(dev.properties.id, { type: e.target.value as DeviceType })}>
                {DEVICES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </label>
            <div>Status (simulasi)<br /><StatusSwitch dev={dev.properties} /></div>
          </div>
          {(() => {
            const ip = dev.properties.ip?.trim() ?? '', mac = dev.properties.mac?.trim() ?? ''
            const dup = ip ? data.devices.features.filter((f) => f.properties.id !== dev.properties.id && f.properties.ip?.trim() === ip) : []
            return <>
              <h3 className={h3}>Jaringan</h3>
              <label className={labelCls}>IP <input className={input} value={dev.properties.ip} placeholder="192.168.1.10" style={ip && !isIPv4(ip) || dup.length ? { borderColor: '#e03131' } : undefined} onChange={(e) => updateDevice(dev.properties.id, { ip: e.target.value })} /></label>
              {ip && !isIPv4(ip) && <p className={err}>Format IP tidak valid (contoh: 192.168.1.10)</p>}
              {dup.length > 0 && <p className={err}>IP sama dengan {dup.map((f) => f.properties.name).join(', ')}</p>}
              <label className={labelCls}>MAC <input className={input} value={dev.properties.mac ?? ''} placeholder="AA:BB:CC:DD:EE:FF" style={mac && !isMac(mac) ? { borderColor: '#e03131' } : undefined} onChange={(e) => updateDevice(dev.properties.id, { mac: e.target.value })} /></label>
              {mac && !isMac(mac) && <p className={err}>Format MAC: 6 pasang heksa, mis. AA:BB:CC:DD:EE:FF</p>}
              {dev.properties.type === 'ap' && <label className={labelCls}>Daya pancar (dBm) <input className={input} type="number" min="0" max="36" placeholder="20" value={dev.properties.txPower ?? ''} onChange={(e) => updateDevice(dev.properties.id, { txPower: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>}
            </>
          })()}
          <details className="group mt-2 text-xs">
            <summary className={summary}>Model & catatan{dev.properties.model ? ` · ${dev.properties.model}` : ''}</summary>
            <label className={labelCls}>Preset model
              <select className={selectCls} value="" onChange={(e) => { const pr = PRESETS[Number(e.target.value)]; if (pr) updateDevice(dev.properties.id, { type: pr.type, model: pr.model, ports: pr.ports, notes: pr.notes }) }}>
                <option value="">pilih untuk mengisi otomatis...</option>
                {PRESETS.map((pr, i) => <option key={pr.label} value={i}>{pr.label}</option>)}
              </select>
            </label>
            <label className={labelCls}>Model <input className={input} value={dev.properties.model ?? ''} onChange={(e) => updateDevice(dev.properties.id, { model: e.target.value })} /></label>
            <label className={labelCls}>Catatan <input className={input} value={dev.properties.notes ?? ''} onChange={(e) => updateDevice(dev.properties.id, { notes: e.target.value })} /></label>
            <label className={labelCls}>Ruang (otomatis dari posisi) <input className={input} value={dev.properties.room} onChange={(e) => updateDevice(dev.properties.id, { room: e.target.value })} /></label>
          </details>
          {(() => {
            const mine = data.links.filter((l) => l.a === dev.properties.id || l.b === dev.properties.id)
            const used = mine.length, over = dev.properties.ports !== undefined && used > dev.properties.ports
            return (
              <details className="group mt-2 text-xs" open={over}>
                <summary className={summary}>Port{dev.properties.ports !== undefined ? ` · ${used}/${dev.properties.ports} terpakai` : ''}{over ? ' ⚠' : ''}</summary>
                <label className={labelCls}>Jumlah port <input className={input} type="number" min="0" value={dev.properties.ports ?? ''} onChange={(e) => updateDevice(dev.properties.id, { ports: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
                {dev.properties.ports !== undefined && <p className={over ? err : hint}>Port terpakai: {used} / {dev.properties.ports}{over ? ' (kelebihan!)' : ''}</p>}
                <PortGrid dev={dev.properties} links={data.links} names={Object.fromEntries(data.devices.features.map((f) => [f.properties.id, f.properties.name]))} editable />
              </details>
            )
          })()}
          {(() => {
            const mine = data.links.filter((l) => l.a === dev.properties.id || l.b === dev.properties.id)
            const linked = new Set(mine.flatMap((l) => (l.a === dev.properties.id ? [l.b] : [l.a])))
            const others = data.devices.features.filter((f) => f.properties.id !== dev.properties.id && !linked.has(f.properties.id))
            const groups = new Map<string, typeof others>()
            others.forEach((f) => groups.set(floorLabel(f), [...(groups.get(floorLabel(f)) ?? []), f]))
            return (
              <details className="group mt-2 text-xs">
                <summary className={summary}>Kabel · {mine.length} tersambung</summary>
                {mine.map((l) => (
                  <p key={l.id} className={hint}>{l.kind}: {devName(l.a === dev.properties.id ? l.b : l.a)}{(l.a === dev.properties.id ? l.portA : l.portB) ? ` (${l.a === dev.properties.id ? l.portA : l.portB})` : ''} <button className={btn()} onClick={() => select([l.id])}>pilih</button></p>
                ))}
                <label className={labelCls}>Sambung kabel ke perangkat (lantai / gedung lain)
                  <div className={row}>
                    <select className={selectCls} value={ed.linkKind} onChange={(e) => ed.setLinkKind(e.target.value as LinkKind)}>{LINKS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
                    <select className={selectCls} value="" onChange={(e) => { if (!e.target.value) return; const lid = addLink(dev.properties.id, e.target.value, ed.linkKind); if (lid) select([lid]) }}>
                      <option value="">(pilih tujuan)</option>
                      {[...groups].map(([g, fs]) => <optgroup key={g} label={g}>{fs.map((f) => <option key={f.properties.id} value={f.properties.id}>{f.properties.name}</option>)}</optgroup>)}
                    </select>
                  </div>
                </label>
                <p className={hint}>Di lantai yang sama: alat Kabel (K) di toolbar, klik perangkat asal lalu tujuan.</p>
              </details>
            )
          })()}
          <button className={cx(btn('danger'), 'mt-2')} title="Delete" onClick={ed.deleteSelected}>Hapus perangkat</button>
        </div>
      )}
      {room && pts && size && c && (() => {
        const rp = room.properties
        const isStair = rp.kind === 'stair'
        const info = isStair ? stairInfo(data.rooms.features) : null
        const it = info?.get(rp.id)
        const segs = it?.segs ?? []
        const kindLabel = isStair ? (rp.flat ? 'Bordes' : rp.ramp ? 'Landai' : 'Tangga') : KINDS.find((k) => k[0] === rp.kind)![2]
        return (
        <div>
          <h2 className={h2}>{kindLabel} terpilih <small className="ml-1 text-xs text-slate-400">· {floors.find((f) => f.level === rp.level)?.name ?? rp.level}{rp.locked ? ' · 🔒 terkunci' : ''}</small></h2>
          <div className={row}><input className={input} value={rp.name} placeholder={isStair ? 'Nama (kosong = otomatis)' : 'Nama ruangan'} onChange={(e) => updateRoom(rp.id, { name: e.target.value })} />
            <ColorPick value={rp.color} fallback={rp.kind === 'corridor' ? DEF.corridor : DEF.room} onChange={(c) => updateRoom(rp.id, { color: c })} /></div>
          <div className={cx(seg, 'my-1 flex w-full')} role="group" aria-label="Jenis">
            {KINDS.map(([k, Ic, t]) => <button key={k} className={cx(segBtn(rp.kind === k), 'flex-1 py-1.5')} title={k === 'stair' && !isStair ? 'Jadikan tangga (lalu pilih lantai tujuan)' : t} onClick={() => { if (k !== rp.kind) updateRoom(rp.id, { kind: k }) }}><Ic className="mr-1 inline size-3.5 align-[-2px]" />{t}</button>)}
          </div>
          {isStair && info && (() => {
            const dest = it?.dest
            const fname = (lv: number) => floors.find((f) => f.level === lv)?.name ?? lv
            const flightLevels = [...new Set(segs.filter((f) => !f.properties.flat).map((f) => f.properties.level))].sort((a, b) => a - b)
            const spec = stairSpec(rp, room.geometry.coordinates[0], dest, !!it?.viaLanding)
            // segmen lajur yang sama di lantai tujuan (terdekat di urutan)
            const me = segs.findIndex((f) => f.properties.id === rp.id)
            const twin = dest === undefined ? undefined : segs.filter((f) => !f.properties.flat && f.properties.level === dest).sort((a, b) => Math.abs(segs.indexOf(a) - me) - Math.abs(segs.indexOf(b) - me))[0]
            // tangga lain di gedung ini yang sah digabung (satu pilihan per tangga)
            const others = [...stairIndex(data.rooms.features)].filter(([sid, l]) => sid !== rp.stair && l[0].properties.building === building.id && typeof joinOrder(data.rooms.features, rp.stair!, sid) !== 'string')
            const label = (l: typeof segs) => { const lv = [...new Set(l.map((f) => f.properties.level))].sort((a, b) => a - b); return `${lv.map(fname).join(' ↔ ')} · ${l.find((f) => !f.properties.flat)?.properties.name ?? 'Bordes'}${l.every((f) => f.properties.flat) ? ' (bordes)' : ''}` }
            const join = (sid: string) => { const id = stairIndex(data.rooms.features).get(sid)?.[0]?.properties.id; const err = id ? joinStairs(rp.id, id) : 'Tangga tidak ditemukan'; useEditor.setState({ notice: err ?? '' }) }
            const segKind = rp.flat ? 'flat' : rp.ramp ? 'ramp' : 'steps'
            return (
              <div className="mt-2 rounded-lg border border-orange-200 bg-orange-50/60 px-3 py-2">
                {!rp.flat && (dest === undefined
                  ? <p className={err}><b>⚠ Belum punya lantai tujuan.</b> Pilih di "Menuju lantai" di bawah, atau gabungkan dengan tangga lain.</p>
                  : <p className="mb-1 text-sm font-semibold text-orange-700">{fname(rp.level)} {dest > rp.level ? '↑ naik ke' : '↓ turun ke'} {fname(dest)}</p>)}
                {rp.flat && <p className="mb-1 text-sm font-semibold text-orange-700">Bordes{flightLevels.length ? ` · ${flightLevels.map(fname).join(' ↔ ')}` : ''}</p>}
                {spec && <p className={hint}>{rp.ramp ? `Naik ${spec.rise.toFixed(2)} m sepanjang ${spec.run.toFixed(1)} m (${((spec.rise / spec.run) * 100).toFixed(0)}%)` : `${spec.risers} anak tangga · tinggi ${(spec.riser * 100).toFixed(1)} cm · injakan ${(spec.tread * 100).toFixed(0)} cm · lajur ${spec.run.toFixed(1)} m`}{spec.warn && <><br /><b style={{ color: '#e03131' }}>⚠ {spec.warn}</b></>}</p>}
                <div className={cx(seg, 'my-1 flex w-full')} role="group" aria-label="Jenis segmen">
                  <button className={cx(segBtn(segKind === 'steps'), 'flex-1 py-1.5')} onClick={() => updateRoom(rp.id, { flat: undefined, ramp: undefined })}>Anak tangga</button>
                  <button className={cx(segBtn(segKind === 'ramp'), 'flex-1 py-1.5')} onClick={() => updateRoom(rp.id, { flat: undefined, ramp: true })}>Landai</button>
                  <button className={cx(segBtn(segKind === 'flat'), 'flex-1 py-1.5')} title="Bordes / ruang istirahat tanpa anak tangga" onClick={() => updateRoom(rp.id, { flat: true, ramp: undefined })}>Bordes</button>
                </div>
                {!rp.flat && (flightLevels.length > 2
                  ? <p className={hint}>Tangga menerus {fname(flightLevels[0])} → {fname(flightLevels[flightLevels.length - 1])}. Untuk mengubah lantainya, hapus lalu gambar ulang.</p>
                  : <label className={labelCls}>Menuju lantai
                    <select className={selectCls} value={dest ?? ''} title={dest !== undefined ? 'Segmen di lantai tujuan lama ikut pindah' : 'Segmen pasangannya dibuat di lantai yang dipilih'} onChange={(e) => { if (e.target.value !== '') setStairTo(rp.id, Number(e.target.value)) }}>
                      {dest === undefined && <option value="">(pilih lantai)</option>}
                      {floors.filter((f) => f.level !== rp.level).map((f) => <option key={f.level} value={f.level}>{f.level > rp.level ? '↑' : '↓'} {f.name}</option>)}
                    </select>
                  </label>)}
                {!rp.flat && <div className={tools}>
                  <button className={btn()} title="Tukar ujung bawah/atas (semua lajur tangga ini ikut)" onClick={() => flipStair(rp.id)}>⇅ Balik arah</button>
                  <button className={btn()} title="Putar anak tangga 90° (lari sepanjang sisi lain)" onClick={() => updateRoom(rp.id, { axis: rp.axis ? undefined : true })}>⟲ Putar anak tangga</button>
                </div>}
                {twin && <div className={tools}><button className={btn()} title={`Salin posisi, bentuk, dan arah dari segmennya di ${fname(twin.properties.level)}`} onClick={() => { setPts([[rp.id, open(twin.geometry.coordinates[0])]]); updateRoom(rp.id, { axis: twin.properties.axis, rev: twin.properties.rev }) }}>≡ Samakan bentuk dengan {fname(twin.properties.level)}</button></div>}
                <details className="group mt-2 text-xs" open={!rp.flat && dest === undefined}>
                  <summary className={summary}>Susunan tangga · {segs.length} segmen</summary>
                  <p className={hint}>Urut dari bawah ke atas. Klik untuk membuka segmen di lantainya.</p>
                  {segs.map((f) => (
                    <div className={row} key={f.properties.id}>
                      <button className={btn(f.properties.id === rp.id ? 'on' : 'default')} title="Buka segmen ini" onClick={() => goTo(f.properties.building, f.properties.level, [f.properties.id])}>{f.properties.flat ? '▭' : '☰'} {fname(f.properties.level)} · {f.properties.name || '(tanpa nama)'}</button>
                      {segs.length > 1 && <button className={btn()} title="Lepas dari tangga ini (jadi tangga sendiri)" onClick={() => detachStair(f.properties.id)}>✕</button>}
                    </div>
                  ))}
                  <label className={labelCls}>Gabungkan dengan tangga lain
                    <select className={selectCls} value="" disabled={!others.length} onChange={(e) => { if (e.target.value) join(e.target.value) }}>
                      <option value="">{others.length ? '(pilih tangga / bordes)' : '(tidak ada yang cocok)'}</option>
                      {others.map(([sid, l]) => <option key={sid} value={sid}>{label(l)}</option>)}
                    </select>
                  </label>
                </details>
              </div>
            )
          })()}
          {(rp.kind === 'room' || rp.kind === 'corridor') && !rp.locked && <>
            <h3 className={h3}>Tambah di {rp.kind === 'room' ? 'ruangan' : 'koridor'} ini</h3>
            <div className="grid grid-cols-5 gap-1">
              {QUICK.map(([t, I, text]) => (
                <button key={t} className={cx(btn('default', 'sm'), 'flex-col gap-0.5 py-1.5 text-[11px]')} title={t === 'door' ? 'Klik sisi ruangan di peta untuk menaruh pintu' : `Taruh ${text} di tengah ${rp.name || 'ruangan'} (bisa digeser sesudahnya)`} onClick={() => {
                  if (t === 'door') return ed.setTool('door')
                  const here = data.devices.features.filter((f) => f.properties.building === rp.building && f.properties.level === rp.level && pointInRing(f.geometry.coordinates as Pt, pts)).length
                  const ids = useDataStore.getState().addDevices(rp.building, rp.level, [{ type: t, pt: insideNear(pts, c, here), room: rp.name }])
                  if (ids.length) ed.select(ids)
                }}><I className="size-4" />{text}</button>
              ))}
            </div>
            <h3 className={h3}>Info ruangan</h3>
            <div className={grid2}>
              <label className={labelCls}>Kode / nomor <input className={input} value={rp.code ?? ''} placeholder="mis. B.201" onChange={(e) => updateRoom(rp.id, { code: e.target.value || undefined })} /></label>
              <label className={labelCls}>Kapasitas (orang) <input className={input} type="number" min="0" value={rp.capacity ?? ''} onChange={(e) => updateRoom(rp.id, { capacity: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
            </div>
            <label className={labelCls}>Fungsi <input className={input} list="room-uses" value={rp.use ?? ''} placeholder="pilih atau ketik" onChange={(e) => updateRoom(rp.id, { use: e.target.value || undefined })} /></label>
            <datalist id="room-uses">{['Kelas', 'Laboratorium', 'Kantor', 'Ruang dosen', 'Ruang server', 'Ruang rapat', 'Aula', 'Perpustakaan', 'Gudang', 'Toilet', 'Mushola', 'Kantin'].map((u) => <option key={u} value={u} />)}</datalist>
          </>}
          <h3 className={h3}>Ukuran</h3>
          <div className={grid2}>
            <NumField label="Lebar (m)" value={size.w} step="0.5" min="0.5" onCommit={(v) => { if (v > 0) setPts([[rp.id, resizeToM(pts, v, size.h)]]) }} />
            <NumField label="Panjang (m)" value={size.h} step="0.5" min="0.5" onCommit={(v) => { if (v > 0) setPts([[rp.id, resizeToM(pts, size.w, v)]]) }} />
          </div>
          <p className={hint}>Luas ±{(size.w * size.h).toFixed(1)} m². Enter = simpan, Esc = batal. Atau seret kotak biru di peta.</p>
          <h3 className={h3}>Putar & balik</h3>
          <div className={tools} title="Putar mengelilingi titik tengah. Pintasan: R / Shift+R = ±90°, , / . = ±15°">
            <button className={btn()} title="Putar −90° (Shift+R)" onClick={() => ed.rotate(-90)}><RotateCcw className="size-3.5" />90°</button>
            <button className={btn()} title="Putar +90° (R)" onClick={() => ed.rotate(90)}><RotateCw className="size-3.5" />90°</button>
            <button className={btn()} title="Putar −15° ( , )" onClick={() => ed.rotate(-15)}><RotateCcw className="size-3.5" />15°</button>
            <button className={btn()} title="Putar +15° ( . )" onClick={() => ed.rotate(15)}><RotateCw className="size-3.5" />15°</button>
            <button className={btn()} title="Balik horizontal" onClick={() => ed.flip('h')}><FlipHorizontal2 className="size-4" /></button>
            <button className={btn()} title="Balik vertikal" onClick={() => ed.flip('v')}><FlipVertical2 className="size-4" /></button>
          </div>
          <details className="group mt-2 text-xs">
            <summary className={summary}>Lanjutan: putar presisi & koordinat</summary>
            <div className={row} title="Putar sedikit demi sedikit">
              <button className={btn()} onClick={() => ed.rotate(-1)}>−1°</button><button className={btn()} onClick={() => ed.rotate(1)}>+1°</button>
              <input className={input} type="number" step="5" placeholder="sudut°" style={{ width: 80 }} onKeyDown={(e) => { if (e.key === 'Enter') { const v = Number(e.currentTarget.value); if (v) ed.rotate(v); e.currentTarget.value = '' } }} title="Ketik sudut lalu Enter" />
            </div>
            <div className={grid2}>
              <NumField label="Bujur (tengah)" value={c[0]} digits={7} step="0.00001" onCommit={(v) => setPts([[rp.id, translate(pts, v - c[0], 0)]])} />
              <NumField label="Lintang (tengah)" value={c[1]} digits={7} step="0.00001" onCommit={(v) => setPts([[rp.id, translate(pts, 0, v - c[1])]])} />
            </div>
          </details>
          <label className={chk}><input type="checkbox" className={check} checked={!!rp.locked} onChange={ed.toggleLock} /> Kunci (tidak bisa digeser/diubah/dihapus) · L</label>
          <button className={cx(btn('danger'), 'mt-2')} disabled={rp.locked} title={rp.locked ? 'Buka kunci dulu (L)' : isStair && !rp.flat && segs.length > 1 ? 'Delete · semua segmen tangga ini di semua lantai ikut terhapus (Ctrl+Z untuk batal)' : 'Delete'} onClick={ed.deleteSelected}>
            {isStair && !rp.flat && segs.length > 1 ? `Hapus tangga (${segs.length} segmen, semua lantai)` : `Hapus ${kindLabel.toLowerCase()}`}
          </button>
        </div>
        )
      })()}

      </>)}
      {ed.mode === 'building' ? (
        <>
          {bsec}
        <p className={hint}>Mode gedung: seret titik bulat = bentuk, kotak biru = ukuran, lingkaran tengah = geser (seluruh lantai ikut). Klik gedung lain untuk memilihnya. Ukuran/bentuk tidak boleh lebih kecil dari isi gedung. Zoom jauh menampilkan gedung, zoom dekat menampilkan lantai.</p>
        </>
      ) : (
        <>
          <div className="my-3 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1" role="tablist">
            {([['struktur', 'Struktur', Layers], ['alat', 'Alat', SlidersHorizontal], ['daftar', 'Cari', Search], ['periksa', 'Periksa', ShieldCheck]] as const).map(([id, text, Icon]) => {
              const bad = issues.some((x) => x.sev === 'err')
              return <button key={id} role="tab" aria-selected={tab === id} className={cx('relative flex cursor-pointer flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-semibold transition-colors', tab === id ? 'bg-white text-primary-700 shadow-sm' : 'text-slate-500 hover:bg-white/60 hover:text-slate-800')} onClick={() => setTab(id)}>
                <Icon className="size-4" />{text}
                {id === 'periksa' && issues.length > 0 && <span className={cx('absolute top-0.5 right-1 min-w-4 rounded-full px-1 text-[9px] leading-4 font-bold text-white', bad ? 'bg-red-500' : 'bg-amber-500')}>{issues.length}</span>}
              </button>
            })}
          </div>
          {tab === 'struktur' && <>
            {bsec}
      <h2 className={h2}>Lantai ({floors.length})</h2>
      <p className={hint}>Klik lantai untuk membukanya. Nama bisa langsung diketik.</p>
      <ul className={cx(listCls, 'space-y-0.5')}>
        {[...floors].reverse().map((f) => {
          const nr = data.rooms.features.filter((r) => r.properties.building === building.id && r.properties.level === f.level).length
          const nd = data.devices.features.filter((d) => d.properties.building === building.id && d.properties.level === f.level).length
          return (
            <li key={f.level} className={cx('group/fl flex cursor-pointer items-center gap-1.5 rounded-lg p-1 transition-colors', f.level === level ? 'bg-primary-50 ring-1 ring-primary-200' : 'hover:bg-slate-100')} onClick={() => setLevel(f.level)}>
              {mergeMode && <input type="checkbox" className={check} style={{ flex: 'none', width: 'auto' }} title="Centang untuk digabung" checked={mergeFl.includes(f.level)} onClick={(e) => e.stopPropagation()} onChange={(e) => setMergeFl(e.target.checked ? [...mergeFl, f.level] : mergeFl.filter((l) => l !== f.level))} />}
              <input className={cx('min-w-0 flex-1 rounded-md border px-1.5 py-1 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20', f.level === level ? 'border-slate-300 bg-white font-medium' : 'border-transparent bg-transparent')} value={f.name} onClick={(e) => e.stopPropagation()} onChange={(e) => renameFloor(building.id, f.level, e.target.value)} />
              <small className="flex-none text-xs whitespace-nowrap text-slate-400" title={`${nr} ruangan, ${nd} perangkat`}>{nr} r · {nd} p</small>
              <ColorPick value={f.color} fallback={DEF.floor} onChange={(c) => updateFloor(building.id, f.level, { color: c })} />
              <button className={cx(btn('ghost', 'sm'), 'size-7 flex-none px-0')} title="Naikkan urutan (tukar dengan lantai di atasnya)" disabled={f.level === floors.length - 1} onClick={(e) => { e.stopPropagation(); swapFloors(building.id, f.level, f.level + 1); if (level === f.level) setLevel(f.level + 1); else if (level === f.level + 1) setLevel(f.level) }}>▲</button>
              <button className={cx(btn('ghost', 'sm'), 'size-7 flex-none px-0')} title="Turunkan urutan (tukar dengan lantai di bawahnya)" disabled={f.level === 0} onClick={(e) => { e.stopPropagation(); swapFloors(building.id, f.level, f.level - 1); if (level === f.level) setLevel(f.level - 1); else if (level === f.level - 1) setLevel(f.level) }}>▼</button>
              <button className={cx(btn('ghost', 'sm'), 'size-7 flex-none px-0')} title={floors.length < 2 ? 'Lantai terakhir tidak bisa dihapus' : `Hapus ${f.name}`} disabled={floors.length < 2} onClick={(e) => {
                e.stopPropagation()
                if (confirm(`Hapus "${f.name}" beserta ${nr} ruangan dan ${nd} perangkatnya?`)) {
                  removeFloor(building.id, f.level)
                  setLevel(Math.max(0, f.level <= level ? level - 1 : level))
                }
              }}>×</button>
            </li>
          )
        })}
      </ul>
      {floors.length > 1 && (mergeMode ? (() => {
        const ls = mergeFl.filter((l) => floors.some((f) => f.level === l)).sort((a, b) => a - b)
        const tf = floors.find((f) => f.level === ls[0])
        return <>
          <p className={hint}>Centang 2 lantai atau lebih. Isinya pindah ke lantai terendah yang dicentang, lantai lainnya dihapus.</p>
          <div className={row}>
            <button className={btn('primary')} disabled={ls.length < 2} title="Isi lantai lain (ruangan, perangkat, pintu) pindah ke lantai terendah yang dicentang; lantai yang digabung dihapus" onClick={() => {
              if (!confirm(`Gabungkan ${ls.length} lantai ke "${tf?.name}"? Ruangan, perangkat, dan pintu dipindah; lantai lainnya dihapus.`)) return
              const t = mergeFloors(building.id, ls)
              if (t !== null) { setLevel(t); setMergeFl([]); setMergeMode(false) }
            }}>⊕ {ls.length >= 2 ? `Gabungkan ${ls.length} lantai ke ${tf?.name}` : 'Gabungkan'}</button>
            <button className={btn()} onClick={() => { setMergeMode(false); setMergeFl([]) }}>Batal</button>
          </div>
        </>
      })() : <div className={tools}><button className={btn()} onClick={() => setMergeMode(true)}>⊕ Gabung lantai…</button></div>)}
      {(() => {
        const act = floors.find((f) => f.level === level)
        return <>
          <div className={grid2}>
            <NumField label={`Tinggi ${act?.name ?? 'lantai'} (m)`} value={act?.height ?? FLOOR_H} digits={2} step="0.1" min="2" onCommit={(v) => { if (v >= 2 && v <= 20) updateFloor(building.id, level, { height: v === FLOOR_H ? undefined : v }) }} />
            <p className={hint} style={{ alignSelf: 'end' }}>Lantai ke lantai. Dipakai untuk panjang kabel antar lantai dan jumlah anak tangga.</p>
          </div>
          <form className={row} onSubmit={(e) => { e.preventDefault(); setLevel(addFloor(building.id, newFloor.trim() || `Lantai ${floors.length + 1}`, copyFloor ? level : undefined, insertAt === 'below' ? level : undefined)); setNewFloor('') }}>
            <input className={input} placeholder={`Lantai ${floors.length + 1}`} value={newFloor} onChange={(e) => setNewFloor(e.target.value)} />
            <select className={selectCls} value={insertAt} title="Posisi lantai baru" style={{ flex: 'none', width: 'auto' }} onChange={(e) => setInsertAt(e.target.value as 'top' | 'below')}>
              <option value="top">paling atas</option>
              <option value="below">di bawah {act?.name ?? 'lantai aktif'}</option>
            </select>
            <button className={btn()}>+ Tambah</button>
          </form>
          {insertAt === 'below' && level === 0 && <p className={hint}>Lantai baru jadi lantai paling bawah (mis. basement); lantai lain naik satu urutan.</p>}
        </>
      })()}
      <label className={chk}><input type="checkbox" className={check} checked={copyFloor} onChange={(e) => setCopyFloor(e.target.checked)} /> Salin denah dari {floors.find((f) => f.level === level)?.name ?? 'lantai aktif'}</label>
      <PlanPanel building={building} level={level} />


          </>}
          {tab === 'alat' && <>
      <h2 className={h2}>Alat aktif: {TOOLS.find((t) => t.id === tool)?.label ?? tool}</h2>
      <p className={hint}>{TOOLS.find((t) => t.id === tool)?.hint}</p>
      {tool === 'poly' && <div className={row}><button className={btn()} disabled={draft.length < 3} onClick={ed.finishPoly}>Selesai ({draft.length} titik)</button><button className={btn()} onClick={ed.cancelDraft}>Batal</button></div>}
      {tool === 'ruler' && <p className={hint}>Klik dua titik untuk mengukur (snap ke dinding/ruangan). Jarak: <b><RulerM /> m</b></p>}
      {tool === 'link' && <p className={hint}>{ed.linkFrom ? `Dari ${devName(ed.linkFrom)}: klik perangkat tujuan (klik lagi perangkat yang sama = batal).` : 'Klik perangkat asal, lalu perangkat tujuan. Klik kabel di alat Pilih untuk mengubah atau menghapus.'}</p>}
      {tool === 'device' && <p className={hint}>Klik peta untuk menaruh {ed.deviceType}. Esc = selesai. Seret perangkat terpilih untuk memindah.</p>}
      <p className={hint}>Alat gambar, perangkat, snap, grid, dan mode fokus ada di toolbar di atas peta. Tekan ? untuk daftar pintasan.</p>
      <h2 className={h2}>Opsi alat</h2>
      <label className={chk}>Lebar pintu baru (m) <input className={input} type="number" step="0.1" min="0.4" style={{ width: 70 }} value={ed.doorWidth} onChange={(e) => ed.setDoorWidth(Number(e.target.value) || 0.9)} /></label>
      <label className={chk}>Jenis kabel baru
        <select className={selectCls} value={ed.linkKind} onChange={(e) => ed.setLinkKind(e.target.value as LinkKind)}>
          {LINKS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
      </label>
      <h2 className={h2}>Tampilan</h2>
      <div className={tools}>
        <label className={chk}><input type="checkbox" className={check} checked={showLinks} onChange={() => toggleView('showLinks')} /> Kabel</label>
        <label className={chk}><input type="checkbox" className={check} checked={showLabels} onChange={() => toggleView('showLabels')} /> Label</label>
        <label className={chk} title="Ukuran & luas di bawah nama ruangan saat zoom dekat"><input type="checkbox" className={check} checked={ed.showDims} onChange={ed.toggleDims} /> Ukuran ruangan</label>
      </div>
      <h2 className={h2}>Salin & tempel</h2>
      <div className={tools}>
        <button className={btn()} disabled={!sel.length && !dev} title="Ctrl+C" onClick={ed.copy}>Salin</button>
        <button className={btn()} disabled={!clip} title="Ctrl+V: tempel di gedung + lantai aktif" onClick={ed.paste}>Tempel{clip ? ` (${clip})` : ''}</button>
        <button className={btn()} disabled={!sel.length} title="Ctrl+D" onClick={ed.duplicate}>Duplikat</button>
      </div>
          </>}
          {tab === 'periksa' && <>
      <h2 className={h2}>Periksa denah ({issues.length})</h2>
      {!issues.length ? <p className={hint}>Tidak ada masalah ditemukan. 👍</p> : <p className={hint}>Klik untuk membuka objeknya. Merah = sebaiknya diperbaiki, kuning = saran.</p>}
      <ul className={cx(listCls, 'my-1 space-y-1 text-xs')}>
        {issues.map((x) => {
          const b = data.buildings.find((y) => y.id === x.bid)
          return (
            <li key={x.key} className={cx('flex cursor-pointer gap-2 rounded-lg border border-l-[3px] border-slate-200 bg-white px-2.5 py-2 shadow-xs transition-colors hover:bg-slate-50', x.sev === 'err' ? 'border-l-red-500' : 'border-l-amber-400')} onClick={() => goTo(x.bid, x.level, x.ids)}>
              {x.sev === 'err' ? <CircleAlert className="mt-px size-4 flex-none text-red-500" /> : <TriangleAlert className="mt-px size-4 flex-none text-amber-500" />}
              <span className="min-w-0"><span className="text-slate-800">{x.text}</span>
              <small className="mt-0.5 block text-[11px] text-slate-400">{b?.name} · {b?.floors.find((f) => f.level === x.level)?.name ?? x.level}</small></span>
            </li>
          )
        })}
      </ul>
          </>}
          {tab === 'daftar' && <>
      <input className={cx(input, 'mt-2 mb-1')} type="search" placeholder="Cari ruangan, kode, perangkat, IP, MAC… (semua gedung)" value={query} onChange={(e) => setQuery(e.target.value)} />
      {query.trim() && (() => {
        const q = query.trim().toLowerCase()
        const hitR = data.rooms.features.filter((f) => [f.properties.name, f.properties.code, f.properties.use].some((v) => v?.toLowerCase().includes(q))).slice(0, 50)
        const hitD = data.devices.features.filter((f) => [f.properties.name, f.properties.ip, f.properties.mac, f.properties.model, f.properties.room].some((v) => v?.toLowerCase().includes(q))).slice(0, 50)
        return <>
          {!hitR.length && !hitD.length && <p className={hint}>Tidak ada yang cocok.</p>}
          {hitR.length > 0 && <><h2 className={h2}>Ruangan ({hitR.length})</h2><ul className={cx(listCls, 'space-y-0.5')}>{hitR.map((f) => (
            <li key={f.properties.id} className={item()} onClick={() => goTo(f.properties.building, f.properties.level, [f.properties.id])}>
              {f.properties.code ? <b>{f.properties.code} </b> : null}{f.properties.name || '(tanpa nama)'} <small className="ml-1 text-xs text-slate-400">{floorLabel(f)}{f.properties.use ? ` · ${f.properties.use}` : ''}</small>
            </li>))}</ul></>}
          {hitD.length > 0 && <><h2 className={h2}>Perangkat ({hitD.length})</h2><ul className={cx(listCls, 'space-y-0.5')}>{hitD.map((f) => (
            <li key={f.properties.id} className={item()} onClick={() => goTo(f.properties.building, f.properties.level, [f.properties.id])}>
              <span className={cx(dot(f.properties.type), 'mr-1.5')} /> {f.properties.name} <small className="ml-1 text-xs text-slate-400">{f.properties.ip} · {floorLabel(f)}</small>
            </li>))}</ul></>}
        </>
      })()}
      {!query.trim() && <>
      <h2 className={h2}>Perangkat di lantai ini ({devs.length})</h2>
      <ul className={cx(listCls, 'space-y-0.5')}>
        {devs.map((f) => (
          <li key={f.properties.id} className={item(selectedIds.includes(f.properties.id))} onClick={(e) => {
            setTool('select')
            select(e.shiftKey ? [...selectedIds, f.properties.id] : [f.properties.id])
          }}>
            <span className={cx(dot(f.properties.type), 'mr-1.5')} /> {f.properties.name} <small className="ml-1 text-xs text-slate-400">{f.properties.ip}{f.properties.status === 'down' ? ' · DOWN' : ''}</small>
          </li>
        ))}
      </ul>

      <h2 className={h2}>Kabel di lantai ini ({floorLinks.length})</h2>
      <p className={hint}>Total semua gedung: {Object.entries(totals).map(([k, v]) => `${k} ${v.toFixed(0)} m`).join(' · ') || 'belum ada'}</p>
      {floorLinks.length > 0 && (
        <div className={tools}>
          <button className={btn()} title="Rute siku otomatis untuk semua kabel di lantai ini" onClick={() => routeLinks(floorLinks.map((l) => l.id), 'orth')}>Rapikan semua</button>
          <button className={btn()} title="Lurus semua, buang belokan manual" onClick={() => routeLinks(floorLinks.map((l) => l.id), 'straight')}>Luruskan semua</button>
        </div>
      )}
      {crossLinks.length > 0 && (
        <>
          <h2 className={h2}>Kabel antar lantai / gedung ({crossLinks.length})</h2>
          <ul className={cx(listCls, 'space-y-0.5')}>
            {crossLinks.map((l) => (
              <li key={l.id} className={item(selectedIds.includes(l.id))} onClick={() => { setTool('select'); select([l.id]) }}>
                {devName(l.a)} ↔ {devName(l.b)} <small className="ml-1 text-xs text-slate-400">{SCOPE[scopeOf(l)]} · {l.kind} · {lenOf(l).toFixed(1)} m{l.label ? ` · ${l.label}` : ''}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      <ul className={cx(listCls, 'space-y-0.5')}>
        {floorLinks.map((l) => (
          <li key={l.id} className={item(selectedIds.includes(l.id))} onClick={() => { setTool('select'); select([l.id]) }}>
            {devName(l.a)} ↔ {devName(l.b)} <small className="ml-1 text-xs text-slate-400">{l.kind} · {lenOf(l).toFixed(1)} m{l.label ? ` · ${l.label}` : ''}</small>
          </li>
        ))}
      </ul>

      <h2 className={h2}>Ruangan di lantai ini ({rooms.length})</h2>
      <ul className={cx(listCls, 'space-y-0.5')}>
        {rooms.map((f) => (
          <li key={f.properties.id} className={item(selectedIds.includes(f.properties.id))} onClick={(e) => {
            setTool('select')
            select(e.shiftKey ? [...selectedIds, f.properties.id] : [f.properties.id])
          }}>
            {f.properties.locked ? '🔒 ' : ''}{f.properties.code ? <b>{f.properties.code} </b> : null}{f.properties.name || '(tanpa nama)'} <small className="ml-1 text-xs text-slate-400">{f.properties.kind === 'corridor' ? 'koridor' : f.properties.kind === 'stair' ? 'tangga' : f.properties.kind === 'void' ? 'void' : 'ruang'}</small>
          </li>
        ))}
      </ul>

      <h2 className={h2}>Pintu di lantai ini ({floorDoors.length})</h2>
      <ul className={cx(listCls, 'space-y-0.5')}>
        {floorDoors.map((f) => (
          <li key={f.properties.id} className={item(selectedIds.includes(f.properties.id))} onClick={() => { setTool('select'); select([f.properties.id]) }}>
            Pintu {f.properties.width} m <small className="ml-1 text-xs text-slate-400">{data.rooms.features.find((r) => r.properties.id === f.properties.room)?.properties.name ?? ''}</small>
          </li>
        ))}
      </ul>
      </>}

          </>}
        </>
      )}
      <details className={section}>
        <summary className={summary}>Data: ekspor, impor, undo</summary>
      <div className={tools}>
        <button className={btn()} onClick={() => {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
          a.download = 'netmap-export.json'
          a.click()
        }}>Ekspor JSON</button>
        <button className={btn()} onClick={() => {
          const bn = (id: string) => data.buildings.find((b) => b.id === id)
          const fl = (id: string, lv: number) => bn(id)?.floors.find((f) => f.level === lv)?.name ?? lv
          download('netmap-perangkat.csv', csv([['id', 'nama', 'jenis', 'model', 'ip', 'mac', 'port', 'status', 'gedung', 'lantai', 'ruang', 'catatan'],
            ...data.devices.features.map((f) => { const p = f.properties; return [p.id, p.name, p.type, p.model ?? '', p.ip, p.mac ?? '', p.ports ?? '', p.status, bn(p.building)?.name ?? '', fl(p.building, p.level), p.room, p.notes ?? ''] })]), 'text/csv')
          download('netmap-kabel.csv', csv([['id', 'dari', 'port_dari', 'ke', 'port_ke', 'jenis', 'label', 'panjang_m'],
            ...data.links.map((l) => [l.id, devName(l.a), l.portA ?? '', devName(l.b), l.portB ?? '', l.kind, l.label ?? '', lenOf(l).toFixed(1)])]), 'text/csv')
        }}>Ekspor CSV</button>
        <label className={cx(btn(), 'flex-1')}>Impor JSON
          <input type="file" accept="application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              const d = JSON.parse(await f.text())
              if (!Array.isArray(d.buildings) || !d.buildings.length || !d.rooms?.features || !d.devices?.features) throw new Error('format salah')
              if (confirm('Ganti semua data peta dengan isi file? (bisa di-undo)')) { importAll(d); setBuilding(d.buildings[0].id) }
            } catch (err) { alert(`Impor gagal: ${err instanceof Error ? err.message : err}`) }
          }} />
        </label>
      </div>
      <div className={tools}>
        <button className={btn()} disabled={!past} title="Ctrl+Z" onClick={() => undo()}>↶ Undo</button>
        <button className={btn()} disabled={!future} title="Ctrl+Y" onClick={() => redo()}>↷ Redo</button>
      </div>

      </details>
      <Leaderboard /> {/* TEMPORARY */}
      <HistoryPanel />
    </aside>
  )
}

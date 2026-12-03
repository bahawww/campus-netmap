import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useMapStore } from '../../store'
import { useDataStore } from '../../dataStore'
import { LOCAL, setPresence, undoManager, useFollow, useMe, usePeerList, useSync, useUndo, ydoc } from '../../collab'
import { useEditor, useEditorStable } from '../../editorStore'
import { linkMeta, linkScope } from '../../links'
import { findIssues, useIssues } from '../../checks'
import { center, open, sizeM, type Pt } from '../../geo'
import { useEditorShortcuts } from '../editorShortcuts'
import { floorLabel as floorLabelOf } from '../../dataUtil'
import { useApPlannerOpen } from '../../apPlannerActions'
import { KINDS } from './consts'
import { useAutoNumberOpen } from '../../autoNumberActions'
import { useRenameFocus } from '../../inspActions'

// Semua state, store, dan turunan data yang dipakai bersama oleh shell EditorPanel dan tab-tabnya.
export function useEditorCtx() {
  const { buildingId, level, setLevel, setBuilding } = useMapStore(useShallow((s) => ({ buildingId: s.buildingId, level: s.level, setLevel: s.setLevel, setBuilding: s.setBuilding })))
  const { data, renameBuilding, removeBuilding, addFloor, renameFloor, removeFloor, updateRoom, setPts, routeLinks, importAll, updateBuilding, updateFloor, swapFloors, mergeFloors, mergeBuildings, removeHole, setStairRange, setFloorOutline } = useDataStore(useShallow((s) => ({ data: s.data, renameBuilding: s.renameBuilding, removeBuilding: s.removeBuilding, addFloor: s.addFloor, renameFloor: s.renameFloor, removeFloor: s.removeFloor, updateRoom: s.updateRoom, setPts: s.setPts, routeLinks: s.routeLinks, importAll: s.importAll, updateBuilding: s.updateBuilding, updateFloor: s.updateFloor, swapFloors: s.swapFloors, mergeFloors: s.mergeFloors, mergeBuildings: s.mergeBuildings, removeHole: s.removeHole, setStairRange: s.setStairRange, setFloorOutline: s.setFloorOutline })))
  const ed = useEditorStable()
  const { tool, setTool, selectedIds, select, setEditing, draft } = ed
  const past = useUndo((s) => s.canUndo)
  const sync = useSync((s) => s.status)
  const synced = useSync((s) => s.synced)
  const peers = usePeerList()
  const following = useFollow((s) => s.id)
  const myName = useMe((s) => s.name)
  const clip = ed.clipboard.rooms.length + ed.clipboard.devices.length
  const [newFloor, setNewFloor] = useState('')
  const [mergeFl, setMergeFl] = useState<number[]>([]) // lantai yang dicentang untuk digabung
  const [mergeBl, setMergeBl] = useState<string[]>([]) // gedung lain yang dicentang untuk digabung ke gedung aktif
  const [mergeMsg, setMergeMsg] = useState('')
  const [copyFloor, setCopyFloor] = useState(false)
  const [sameShape, setSameShape] = useState(true) // lantai baru (tambah/salin) berukuran & berposisi sama dengan lantai di bawahnya
  const [mergeMode, setMergeMode] = useState(false) // daftar lantai menampilkan kotak centang untuk digabung
  const [tab, setTab] = useState<'struktur' | 'alat' | 'daftar' | 'periksa'>('struktur')
  const [dismissedSelKey, setDismissedSelKey] = useState('')
  const [showData, setShowData] = useState(false)
  const [query, setQuery] = useState('') // pencarian di tab Cari & daftar
  const [insertAt, setInsertAt] = useState<'top' | 'below'>('top') // lantai baru: paling atas / di bawah lantai aktif
  // Aksi "Penomoran otomatis" dari menu/palette: pastikan inspektor (tempat panelnya) tampil lagi
  const wantNumber = useAutoNumberOpen((s) => s.want)
  useEffect(() => { if (wantNumber) { setDismissedSelKey(''); setShowData(false) } }, [wantNumber])
  // F2 / perbaikan "Ruangan tanpa nama": isian nama ada di inspektor, jadi tampilkan lagi
  const wantRename = useRenameFocus((s) => s.want)
  useEffect(() => { if (wantRename) { setDismissedSelKey(''); setShowData(false) } }, [wantRename])

  // Pindah gedung/lantai: buang pilihan yang tidak ada di lantai baru (pilihan yang dibuat bersamaan dengan pindah lantai tetap)
  useEffect(() => {
    const d = useDataStore.getState().data, ids = useEditor.getState().selectedIds
    if (!d || !ids.length) return
    const here = (f: { properties: { id: string; building: string; level: number } }) => ids.includes(f.properties.id) && f.properties.building === buildingId && f.properties.level === level
    const keep = [...d.rooms.features.filter(here), ...d.devices.features.filter(here), ...d.doors.features.filter(here)].map((f) => f.properties.id)
    if (keep.length !== ids.length) select(keep)
  }, [level, buildingId, select])
  // Pemeriksaan denah cukup berat (cek tumpang tindih tiap pasang ruangan): dihitung setelah data diam 400 ms, bukan di setiap frame seret
  useEffect(() => { if (!data) return; const t = setTimeout(() => useIssues.getState().setIssues(findIssues(data)), 400); return () => clearTimeout(t) }, [data])
  useEffect(() => () => useIssues.getState().setIssues([]), [])

  // Buka tab Alat ketika aksi Rencana AP otomatis dipanggil
  const wantAp = useApPlannerOpen((s) => s.want)
  useEffect(() => { if (wantAp) { setShowData(false); setTab('alat'); useEditor.getState().select([]) } }, [wantAp])

  useEditorShortcuts()

  useEffect(() => {
    // Tahan penutupan tab hanya bila ada perubahan lokal yang belum tersinkron ke server (bukan sekadar canUndo saat online & tersinkron)
    let hasUnsynced = false
    const clearWhenSynced = () => {
      const st = useSync.getState()
      if (st.status === 'online' && st.synced) hasUnsynced = false
    }
    const onUpdate = (_u: Uint8Array, origin: unknown) => {
      if (origin === LOCAL || origin === undoManager) {
        const st = useSync.getState()
        if (st.status !== 'online' || !st.synced) hasUnsynced = true
      }
    }
    const unsub = useSync.subscribe(clearWhenSynced)
    ydoc.on('update', onUpdate)
    const warn = (e: BeforeUnloadEvent) => {
      const st = useSync.getState()
      if (hasUnsynced && (st.status !== 'online' || !st.synced)) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      unsub()
      ydoc.off('update', onUpdate)
      window.removeEventListener('beforeunload', warn)
    }
  }, [])

  // Kabari kolaborator: gedung/lantai yang sedang dibuka dan item yang dipilih
  useEffect(() => { setPresence({ sel: selectedIds, bid: buildingId, level }) }, [selectedIds, buildingId, level])
  useEffect(() => () => setPresence({ cursor: null, sel: [] }), [])

  if (!data) return null
  const building = data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]
  const floors = building.floors
  const rooms = data.rooms.features.filter((f) => f.properties.building === building.id && f.properties.level === level)
  const sel = data.rooms.features.filter((f) => f.properties.building === building.id && selectedIds.includes(f.properties.id) && f.properties.level === level)
  const devs = data.devices.features.filter((f) => f.properties.building === building.id && f.properties.level === level)
  const devF = (id: string) => data.devices.features.find((f) => f.properties.id === id)
  const lenOf = (l: (typeof data.links)[number]) => { const a = devF(l.a), b = devF(l.b); return a && b ? linkMeta(l, a, b).meters : 0 }
  const scopeOf = (l: (typeof data.links)[number]) => { const a = devF(l.a), b = devF(l.b); return a && b ? linkScope(a, b) : 'floor' }
  const SCOPE = { floor: '', 'cross-floor': 'antar lantai', backbone: 'backbone antar gedung' } as const
  const crossLinks = data.links.filter((l) => scopeOf(l) !== 'floor' && [l.a, l.b].some((i) => devF(i)?.properties.building === building.id))
  const floorLabel = (f: { properties: { building: string; level: number } }) => floorLabelOf(data.buildings, f.properties)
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
  const hasSelection = ed.mode !== 'building' && (selectedIds.length > 1 || Boolean(link || door || dev || room))
  const selKey = selectedIds.join(',')
  const showInspector = hasSelection && dismissedSelKey !== selKey && !showData
  const selSummary = selectedIds.length > 1
    ? `${selectedIds.length} item`
    : link
      ? `${devName(link.a)} ↔ ${devName(link.b)}`
      : door
        ? `Pintu ${door.properties.width} m`
        : dev
          ? dev.properties.name
          : room
            ? room.properties.name || (room.properties.kind === 'stair' ? (room.properties.ramp ? 'Landai' : 'Tangga') : KINDS.find((k) => k[0] === room.properties.kind)![2])
            : ''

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
  return { buildingId, level, setLevel, setBuilding, data, renameBuilding, removeBuilding, addFloor, renameFloor, removeFloor, updateRoom, setPts, routeLinks, importAll, updateBuilding, updateFloor, swapFloors, mergeFloors, mergeBuildings, removeHole, setStairRange, setFloorOutline, ed, tool, setTool, selectedIds, select, setEditing, draft, past, sync, synced, peers, following, myName, clip, newFloor, setNewFloor, mergeFl, setMergeFl, mergeBl, setMergeBl, mergeMsg, setMergeMsg, copyFloor, setCopyFloor, sameShape, setSameShape, mergeMode, setMergeMode, tab, setTab, dismissedSelKey, setDismissedSelKey, showData, setShowData, query, setQuery, insertAt, setInsertAt, building, floors, rooms, sel, devs, devF, lenOf, scopeOf, SCOPE, crossLinks, floorLabel, floorLinks, totals, link, devName, dev, floorDoors, door, room, pts, size, c, hasSelection, selKey, showInspector, selSummary, goTo, bsize, bmode }
}
export type EditorCtx = NonNullable<ReturnType<typeof useEditorCtx>>

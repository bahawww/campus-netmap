import { useEffect, useRef, useState } from 'react'
import { Button, IconButton, Selector, DropdownMenu, Popover, ToggleButton } from '../../ui'
import { follow, redo, undo, undoAll, useUndo } from '../../collab'
import { useDataStore } from '../../dataStore'
import { useMapStore } from '../../store'
import { useAddFloor } from '../../addFloorActions'
import { useIssues } from '../../checks'
import { editorActions } from '../../editorActions'
import CheckTab from './CheckTab'
import { Check, Database, Eye, MoreVertical, Plus, Redo2, RefreshCw, RotateCcw, Search, TriangleAlert, Undo2, WifiOff } from '../../icons'
import { textOn } from '../../textOn'
import { ConfirmAction } from '../ConfirmAction'
import type { EditorCtx } from './ctx'
import { cn } from '../../ui/cn'

const NO_BUILDINGS: { id: string; name: string; floors: { level: number; name: string }[] }[] = []

// Ctrl+K dibaca Shell di window: cukup kirim kejadian yang sama supaya palette yang sudah ada terbuka
const openPalette = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))

// Gedung + lantai aktif; bila `compact` (ponsel) hanya pemilih gedung·lantai tanpa cari/tambah
function BuildingFloor({ compact }: { compact?: boolean }) {
  const buildings = useDataStore((s) => s.data?.buildings) ?? NO_BUILDINGS
  const buildingId = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const setBuilding = useMapStore((s) => s.setBuilding)
  const setLevel = useMapStore((s) => s.setLevel)
  const b = buildings.find((x) => x.id === buildingId)
  if (compact) {
    return (
      <div className="flex min-h-11 min-w-0 items-center">
        <Selector
          label="Gedung dan lantai"
          isLabelHidden
          variant="ghost"
          size="md"
          value={`${buildingId}|${level}`}
          onChange={(v) => { const [bid, l] = v.split('|'); if (bid !== buildingId) setBuilding(bid); setLevel(Number(l)) }}
          options={buildings.flatMap((x) => x.floors.map((f) => ({ value: `${x.id}|${f.level}`, label: `${x.name} · ${f.name.trim()}` })))}
          renderValue={() => <span className="truncate">{b?.name} · L{level + 1}</span>}
          hasSearch
          searchPlaceholder="Cari gedung atau lantai…"
          emptySearchText="Tidak ditemukan"
        />
      </div>
    )
  }
  // Lantai dipilih lewat rail FloorSwitcher di tepi kanan peta (sama dengan mode lihat)
  return (
    <>
      <div className="min-w-0 flex-1">
        <Selector
          label="Gedung"
          isLabelHidden
          variant="ghost"
          size="sm"
          value={buildingId ?? ''}
          onChange={(v) => setBuilding(v)}
          options={buildings.map((x) => ({ value: x.id, label: x.name }))}
          hasSearch
          searchPlaceholder="Cari gedung…"
          emptySearchText="Gedung tidak ditemukan"
        />
      </div>
      <IconButton label="Tambah lantai" tooltip="Tambah lantai" variant="ghost" size="sm" icon={<Plus aria-hidden="true" size={16} className="shrink-0" />} onClick={() => useAddFloor.getState().open()} />
    </>
  )
}

// Atas kiri (264 px): di mana saya = gedung, tambah lantai, cari aksi
export function TopLeft() {
  return (
    <div className={cn('nm-map-float', 'pointer-events-auto flex h-13 items-center gap-1 p-2')}>
      <BuildingFloor />
      <IconButton label="Cari aksi" tooltip="Cari aksi (Ctrl+K)" variant="ghost" size="sm" icon={<Search aria-hidden="true" size={16} className="shrink-0" />} onClick={openPalette} />
    </div>
  )
}

function useSyncState(ctx: EditorCtx) {
  const { sync, synced } = ctx
  return sync === 'offline'
    ? { label: 'Offline', tone: 'text-error', dot: 'bg-error', Icon: WifiOff, spin: false, title: 'Offline: perubahan tersimpan di browser dan dikirim saat tersambung lagi' }
    : sync === 'online' && synced
      ? { label: 'Tersimpan', tone: 'text-success', dot: 'bg-success', Icon: Check, spin: false, title: 'Perubahan langsung dikirim ke semua orang yang membuka peta ini dan disimpan otomatis di server' }
      : { label: 'Menyambung', tone: 'text-muted', dot: 'bg-muted animate-pulse motion-reduce:animate-none', Icon: RefreshCw, spin: true, title: 'Menyambung dan menyinkronkan ke server…' }
}

// Avatar kolaborator: klik = tonton (kamera mengikuti), klik lagi = berhenti
function Peers({ ctx }: { ctx: EditorCtx }) {
  const { peers, following } = ctx
  if (!peers.length) return null
  return (
    <div className="flex items-center" role="group" aria-label="Kolaborator">
      {peers.map((p) => (
        // native: avatar kolaborator = sakelar bulat berwarna pengguna, bukan tombol aksi
        <button
          key={p.id}
          type="button"
          aria-pressed={following === p.id}
          aria-label={following === p.id ? `Berhenti menonton ${p.user.name}` : `Tonton ${p.user.name}`}
          title={following === p.id ? 'Berhenti menonton' : `Tonton ${p.user.name}: kamera mengikuti dia`}
          onClick={() => follow(following === p.id ? null : p.id)}
          className={cn('relative grid shrink-0 cursor-pointer place-items-center rounded-pill w-7 h-7 coarse:w-11 coarse:h-11 not-last:-me-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent text-micro font-title', !(following === p.id) && 'ring-2 ring-bg', following === p.id && 'ring-2 ring-accent')}
          style={{ background: p.user.color, color: textOn(p.user.color) }}
        >
          {following === p.id ? <Eye aria-hidden="true" size={14} /> : (p.user.name.trim()[0] ?? '?').toUpperCase()}
        </button>
      ))}
    </div>
  )
}

// Menu ⋮: Urungkan semua (konfirmasi sebaris di bawah bilah) dan Data & riwayat (panel kanan)
function SessionMenu({ ctx, onConfirm, mobile }: { ctx: EditorCtx; onConfirm: (open: boolean) => void; mobile?: boolean }) {
  const { past, setShowData, ed } = ctx
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus() } }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  const big = mobile ? 'h-11 w-11' : undefined
  return (
    <div ref={wrap} className="relative">
      <IconButton ref={btn} label="Opsi sesi edit" tooltip={mobile ? undefined : 'Opsi sesi edit'} variant="ghost" size="sm" className={big} aria-haspopup="menu" aria-expanded={open} icon={<MoreVertical aria-hidden="true" size={16} className="shrink-0" />} onClick={() => setOpen((v) => !v)} />
      {open && (
        <div role="menu" aria-label="Opsi sesi edit" style={mobile ? { maxWidth: 'calc(100vw - 24px)' } : undefined} className="enter absolute top-full right-0 z-30 mt-2 w-56 rounded-tile p-1 border-border border bg-bg shadow-float">
          {/* native: butir menu role=menuitem pada menu kustom */}
          <button type="button" role="menuitem" className={cn('text-body flex w-full cursor-pointer items-center gap-3 rounded-ctl p-2 text-left transition-colors duration-fast ease-out disabled:cursor-default disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-accent coarse:min-h-11 hover:bg-surface', mobile && 'min-h-11')} onClick={() => { setOpen(false); ed.setHelp(false); setShowData(true) }}>
            <Database aria-hidden="true" size={16} className="shrink-0 text-muted" />Data &amp; riwayat
          </button>
          <button type="button" role="menuitem" disabled={!past} className={cn('text-body flex w-full cursor-pointer items-center gap-3 rounded-ctl p-2 text-left transition-colors duration-fast ease-out disabled:cursor-default disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-accent coarse:min-h-11 text-error hover:bg-surface-error', mobile && 'min-h-11')} title={past ? 'Kembalikan seluruh edit sesi ini; edit kolaborator tetap' : 'Belum ada perubahan di sesi ini'} onClick={() => { setOpen(false); onConfirm(true) }}>
            <RotateCcw aria-hidden="true" size={16} className="shrink-0" />Urungkan semua
          </button>
        </div>
      )}
    </div>
  )
}

// Baris kedua (Edit peta R): masalah denah jadi satu chip, aksi otomatis jadi satu menu, dan setelan lantai dibuka bila perlu
function PlanRow({ ctx, floor }: { ctx: EditorCtx; floor: { open: boolean; toggle: () => void; show: () => void } }) {
  const n = useIssues((s) => s.issues.length)
  const auto = editorActions()
  const item = (id: string, text?: string) => {
    const a = auto.find((x) => x.id === id)
    return a ? [{ id, label: text ?? a.label, isDisabled: !a.enabled(), onClick: () => a.run() }] : []
  }
  return (
    <div className={cn('nm-map-float', 'pointer-events-auto mt-2 flex w-max min-w-full items-center gap-1 p-1')}>
      <Popover
        label="Periksa denah"
        placement="below"
        alignment="end"
        width={340}
        content={<div className="overflow-y-auto p-3" style={{ maxHeight: '60dvh' }}><CheckTab ctx={ctx} /></div>}
      >
        <Button size="sm" variant="ghost" label={n ? `${n} masalah` : 'Denah beres'} icon={n ? <TriangleAlert aria-hidden="true" size={16} className="text-warning" /> : <Check aria-hidden="true" size={16} className="text-success" />} />
      </Popover>
      {/* noShrink: label tombol Astryx terpotong (Otoma…) bila baris menyempit */}
      <span className="shrink-0"><DropdownMenu
        button={{ size: 'sm', variant: 'ghost', label: 'Otomatis' }}
        hasChevron
        alignment="end"
        items={[
          ...item('ap-plan'),
          ...item('link-autoroute-floor'),
          ...item('auto-number'),
          { id: 'floor-tools', label: 'Stamp dan denah latar', onClick: floor.show },
        ]}
      /></span>
      {/* Lantai rata kanan; baris selebar isinya supaya tidak terpotong jadi "L…" */}
      {!ctx.bmode && <span className="shrink-0 ml-auto"><ToggleButton size="sm" label="Lantai" isPressed={floor.open} onPressedChange={floor.toggle} tooltip="Setelan lantai dan gedung" /></span>}
    </div>
  )
}

// Atas kanan (296 px): sesi = kolaborator, status simpan, urungkan/ulangi, Selesai, menu ⋮. `mobile`: satu bar 52 px, gedung·lantai di kiri, status berupa ikon, tanpa kolaborator, target ≥44 px.
export function TopRight({ ctx, mobile, floor }: { ctx: EditorCtx; mobile?: boolean; floor?: { open: boolean; toggle: () => void; show: () => void } }) {
  const canUndo = useUndo((s) => s.canUndo)
  const canRedo = useUndo((s) => s.canRedo)
  const [confirm, setConfirm] = useState(false)
  const st = useSyncState(ctx)
  const { past, setEditing } = ctx
  const big = mobile ? 'h-11 w-11' : undefined
  // Konfirmasi batal sendiri bila riwayat sesi habis, agar tidak muncul lagi tanpa diminta
  useEffect(() => { if (!past) setConfirm(false) }, [past])
  return (
    // z-10: kartu map-float (efek kaca glass) membuat stacking context sendiri, jadi z-30 menu ⋮ dan konfirmasi terkurung di dalamnya.
    // Tanpa z-index di pembungkus ini, panel Properti (saudara sesudahnya) tergambar di atas menu dan menutupi "Data & riwayat".
    <div className={cn('relative z-10', mobile ? 'max-w-full' : 'flex flex-col items-end')}>
      <div className={cn('nm-map-float', 'pointer-events-auto flex h-13 items-center', mobile ? 'gap-2 p-2 pl-1' : 'relative z-2 w-max min-w-full gap-2 p-2 pl-3')}>
        {mobile && <div className="min-w-0 flex-1"><BuildingFloor compact /></div>}
        {!mobile && <Peers ctx={ctx} />}
        {mobile ? (
          // tersimpan = keadaan biasa, cukup dibacakan; ikon hanya muncul saat menyambung / offline supaya pemilih gedung lega
          <span role="status" aria-label={st.label} title={st.title} className={cn('grid shrink-0 place-items-center', st.tone, st.label === 'Tersimpan' ? 'sr-only' : 'h-6 w-6')}>
            <st.Icon aria-hidden="true" size={16} className={st.spin ? 'animate-spin motion-reduce:animate-none' : undefined} />
            <span className="sr-only">{st.label}</span>
          </span>
        ) : (
          <span role="status" aria-label={st.label} className={cn('mr-auto flex items-center gap-2 whitespace-nowrap text-caption font-title', st.tone)} title={st.title}>
            <span aria-hidden="true" className={cn('h-2 w-2 rounded-pill', st.dot)} />
            <span>{st.label}</span>
          </span>
        )}
        <IconButton label="Urungkan" tooltip={mobile ? undefined : 'Urungkan (Ctrl+Z)'} variant="ghost" size="sm" className={big} isDisabled={!canUndo} icon={<Undo2 aria-hidden="true" size={16} className="shrink-0" />} onClick={() => undo()} />
        <IconButton label="Ulangi" tooltip={mobile ? undefined : 'Ulangi (Ctrl+Y)'} variant="ghost" size="sm" className={big} isDisabled={!canRedo} icon={<Redo2 aria-hidden="true" size={16} className="shrink-0" />} onClick={() => redo()} />
        {mobile
          ? <span data-editor-done className="contents"><Button variant="primary" size="sm" label="Selesai" className="min-h-11 shrink-0 px-3" onClick={() => setEditing(false)} /></span>
          : <span data-editor-done className="contents"><Button variant="primary" size="sm" label="Selesai edit" className="shrink-0 whitespace-nowrap" onClick={() => setEditing(false)} /></span>}
        <SessionMenu ctx={ctx} onConfirm={setConfirm} mobile={mobile} />
      </div>
      {!mobile && floor && <PlanRow ctx={ctx} floor={floor} />}
      <ConfirmAction
        open={confirm && past}
        onOpenChange={setConfirm}
        question="Urungkan semua perubahanmu?"
        body="Semua perubahan yang kamu buat di sesi ini akan dikembalikan. Perubahan kolaborator lain tidak ikut terhapus."
        confirmText="Urungkan semua"
        danger
        size="sm"
        className="pointer-events-auto absolute top-full right-0 z-30 mt-2 w-full"
        onConfirm={() => { undoAll(); setEditing(false) }}
      />
    </div>
  )
}

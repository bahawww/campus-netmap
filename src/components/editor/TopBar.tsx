import { useEffect, useRef, useState } from 'react'
import { Button, IconButton, Selector, Popover, ToggleButton } from '../../ui'
import { follow, redo, undo, undoAll, useUndo } from '../../collab'
import { useDataStore } from '../../dataStore'
import { useMapStore } from '../../store'
import { useAddFloor } from '../../addFloorActions'
import { useIssues } from '../../checks'
import { editorActions } from '../../editorActions'
import { time } from '../../format'
import CheckTab from './CheckTab'
import { ArrowLeft, Building2, Cable, Check, CheckCircle2, ChevronDown, CircleAlert, Database, Eye, ListChecks, MoreVertical, Plus, Redo2, RefreshCw, RotateCcw, Search, SlidersHorizontal, Undo2, Wifi, WifiOff, type Icon } from '../../icons'
import { textOn } from '../../textOn'
import { ConfirmAction } from '../ConfirmAction'
import type { EditorCtx } from './ctx'
import { cn } from '../../ui/cn'

const NO_BUILDINGS: { id: string; name: string; floors: { level: number; name: string }[] }[] = []

// Ctrl+K dibaca Shell di window: cukup kirim kejadian yang sama supaya palette yang sudah ada terbuka
const openPalette = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))

// Gedung + lantai aktif; bila `compact` (ponsel) satu pemilih gedung·lantai tanpa tambah lantai
function BuildingFloor({ compact }: { compact?: boolean }) {
  const buildings = useDataStore((s) => s.data?.buildings) ?? NO_BUILDINGS
  const buildingId = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const setBuilding = useMapStore((s) => s.setBuilding)
  const setLevel = useMapStore((s) => s.setLevel)
  const b = buildings.find((x) => x.id === buildingId)
  const floorName = b?.floors.find((f) => f.level === level)?.name.trim() || `Lantai ${level + 1}`
  if (compact) {
    return (
      <div className="flex min-w-0 items-center">
        <Selector
          label="Gedung dan lantai"
          isLabelHidden
          variant="ghost"
          size="sm"
          value={`${buildingId}|${level}`}
          onChange={(v) => { const [bid, l] = v.split('|'); if (bid !== buildingId) setBuilding(bid); setLevel(Number(l)) }}
          options={buildings.flatMap((x) => x.floors.map((f) => ({ value: `${x.id}|${f.level}`, label: `${x.name} · ${f.name.trim()}` })))}
          renderValue={() => <span className="truncate text-title font-title">{b?.name} · {floorName}</span>}
          hasSearch
          searchPlaceholder="Cari gedung atau lantai…"
          emptySearchText="Tidak ditemukan"
        />
      </div>
    )
  }
  // Lantai dipilih lewat rail FloorSwitcher di tepi kanan peta (sama dengan mode lihat); pemicu menunjukkan gedung · lantai aktif
  return (
    <>
      <div className="min-w-0 flex-1">
        <Selector
          label="Gedung"
          isLabelHidden
          variant="input"
          size="sm"
          value={buildingId ?? ''}
          onChange={(v) => setBuilding(v)}
          options={buildings.map((x) => ({ value: x.id, label: x.name }))}
          renderValue={() => (
            <span className="flex min-w-0 items-center gap-2">
              <Building2 aria-hidden="true" size={16} className="shrink-0 text-text-tertiary" />
              <span className="truncate">{b?.name} · {floorName}</span>
            </span>
          )}
          hasSearch
          searchPlaceholder="Cari gedung…"
          emptySearchText="Gedung tidak ditemukan"
        />
      </div>
      <IconButton label="Tambah lantai" tooltip="Tambah lantai" variant="ghost" size="sm" icon={<Plus aria-hidden="true" size={16} className="shrink-0" />} onClick={() => useAddFloor.getState().open()} />
    </>
  )
}

// Status simpan tiga keadaan. Edit dikirim langsung ke server saat tersambung, jadi waktu perubahan terakhir saat online = waktu tersimpan.
function useSyncState(ctx: EditorCtx) {
  const { sync, synced, data } = ctx
  const online = sync === 'online' && synced
  const [at, setAt] = useState<number | null>(null)
  // Dijadwalkan sesudah render (bukan setState sinkron di efek)
  useEffect(() => {
    if (!online) return
    const t = setTimeout(() => setAt(Date.now()))
    return () => clearTimeout(t)
  }, [online, data])
  return sync === 'offline'
    ? { label: 'Offline', text: 'Offline', tone: 'text-error', Icon: WifiOff, spin: false, title: 'Offline: perubahan tersimpan di browser dan dikirim saat tersambung lagi' }
    : online
      ? { label: 'Tersimpan', text: at ? `Tersimpan ${time(at)}` : 'Tersimpan', tone: 'text-success', Icon: CheckCircle2, spin: false, title: 'Perubahan langsung dikirim ke semua orang yang membuka peta ini dan disimpan otomatis di server' }
      : { label: 'Menyambung', text: 'Menyambung…', tone: 'text-text-tertiary', Icon: RefreshCw, spin: true, title: 'Menyambung dan menyinkronkan ke server…' }
}

// Baris status simpan: ikon berwarna status, teks abu 13 px (merah bila offline)
function SyncLine({ ctx, className }: { ctx: EditorCtx; className?: string }) {
  const st = useSyncState(ctx)
  return (
    <span role="status" aria-label={st.label} title={st.title} className={cn('flex min-w-0 items-center gap-2 whitespace-nowrap tabular-nums slashed-zero', st.label === 'Offline' ? 'text-error' : 'text-muted', className)}>
      <st.Icon aria-hidden="true" size={16} className={cn('shrink-0', st.tone, st.spin && 'animate-spin motion-reduce:animate-none')} />
      <span className="truncate">{st.text}</span>
    </span>
  )
}

// Kepala kolom kiri: judul mode + status simpan, lalu gedung · lantai dengan tambah lantai dan cari aksi.
// `docked` = bagian atas panel Lapisan yang menempel di kiri; tanpa itu kartu melayang (Lapisan disembunyikan atau strip sempit).
export function TopLeft({ ctx, docked }: { ctx: EditorCtx; docked?: boolean }) {
  return (
    <div className={cn('pointer-events-auto flex shrink-0 flex-col gap-3', docked ? 'border-b border-border px-4 pt-4 pb-3' : 'rounded-card border border-border bg-surface p-3 shadow-2')}>
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="m-0 shrink-0 text-title font-title text-fg">Edit peta</h2>
        <SyncLine ctx={ctx} className="ml-auto text-caption" />
      </div>
      <div className="flex min-w-0 items-center gap-1">
        <BuildingFloor />
        <IconButton label="Cari aksi" tooltip="Cari aksi (Ctrl+K)" variant="ghost" size="sm" icon={<Search aria-hidden="true" size={16} className="shrink-0" />} onClick={openPalette} />
      </div>
    </div>
  )
}

// Avatar kolaborator: klik = tonton (kamera mengikuti), klik lagi = berhenti
function Peers({ ctx }: { ctx: EditorCtx }) {
  const { peers, following } = ctx
  if (!peers.length) return null
  return (
    <div className="flex items-center pr-2" role="group" aria-label="Kolaborator">
      {peers.map((p) => (
        // native: avatar kolaborator = sakelar bulat berwarna pengguna, bukan tombol aksi
        <button
          key={p.id}
          type="button"
          aria-pressed={following === p.id}
          aria-label={following === p.id ? `Berhenti menonton ${p.user.name}` : `Tonton ${p.user.name}`}
          title={following === p.id ? 'Berhenti menonton' : `Tonton ${p.user.name}: kamera mengikuti dia`}
          onClick={() => follow(following === p.id ? null : p.id)}
          className={cn('relative grid shrink-0 cursor-pointer place-items-center rounded-pill w-8 h-8 coarse:w-11 coarse:h-11 not-last:-me-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent text-hint font-title', following === p.id ? 'ring-2 ring-accent' : 'ring-2 ring-surface')}
          style={{ background: p.user.color, color: textOn(p.user.color) }}
        >
          {following === p.id ? <Eye aria-hidden="true" size={14} className="shrink-0" /> : (p.user.name.trim()[0] ?? '?').toUpperCase()}
        </button>
      ))}
    </div>
  )
}

const MENU_ROW = 'flex w-full min-h-9 cursor-pointer items-center gap-3 rounded-ctl px-3 text-left text-body transition-colors duration-fast ease-out disabled:cursor-default disabled:opacity-40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent coarse:min-h-11'

// Menu ⋮: Data & riwayat (panel kanan) dan Urungkan semua (konfirmasi sebaris di bawah bilah)
function SessionMenu({ ctx, onConfirm }: { ctx: EditorCtx; onConfirm: (open: boolean) => void }) {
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
  return (
    <div ref={wrap} className="relative">
      <IconButton ref={btn} label="Opsi sesi edit" tooltip="Opsi sesi edit" variant="ghost" size="sm" aria-haspopup="menu" aria-expanded={open} icon={<MoreVertical aria-hidden="true" size={16} className="shrink-0" />} onClick={() => setOpen((v) => !v)} />
      {open && (
        <div role="menu" aria-label="Opsi sesi edit" className="enter absolute top-full right-0 z-30 mt-2 w-60 rounded-card border border-border bg-surface p-1 shadow-2">
          {/* native: butir menu role=menuitem pada menu kustom */}
          <button type="button" role="menuitem" className={cn(MENU_ROW, 'text-fg hover:bg-surface-2')} onClick={() => { setOpen(false); ed.setHelp(false); setShowData(true) }}>
            <Database aria-hidden="true" size={16} className="shrink-0 text-text-tertiary" />Data &amp; riwayat
          </button>
          <button type="button" role="menuitem" disabled={!past} className={cn(MENU_ROW, 'text-error enabled:hover:bg-surface-error')} title={past ? 'Kembalikan seluruh edit sesi ini; edit kolaborator tetap' : 'Belum ada perubahan di sesi ini'} onClick={() => { setOpen(false); onConfirm(true) }}>
            <RotateCcw aria-hidden="true" size={16} className="shrink-0" />Urungkan semua
          </button>
        </div>
      )}
    </div>
  )
}

// Baris menu dua tingkat (judul 13/500, keterangan 12 abu) untuk popover Otomatis
function AutoItem({ icon: Ic, label, hint, disabled, onClick }: { icon: Icon; label: string; hint: string; disabled?: boolean; onClick: () => void }) {
  return (
    // native: baris menu dua baris (judul + keterangan); DropdownMenu hanya punya label satu baris
    <button type="button" role="menuitem" disabled={disabled} onClick={onClick} className="flex w-full cursor-pointer items-center gap-3 rounded-ctl px-3 py-2 text-left transition-colors duration-fast ease-out enabled:hover:bg-surface-2 disabled:cursor-default disabled:opacity-40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent coarse:min-h-11">
      <Ic aria-hidden="true" className="w-4 h-4 shrink-0 text-muted" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-caption font-title text-fg">{label}</span>
        <span className="block truncate text-hint text-muted">{hint}</span>
      </span>
    </button>
  )
}

// Baris kedua: chip masalah denah (popover Periksa denah), menu Otomatis, dan sakelar setelan lantai
function PlanRow({ ctx, floor }: { ctx: EditorCtx; floor: { open: boolean; toggle: () => void; show: () => void } }) {
  const n = useIssues((s) => s.issues.length)
  const [check, setCheck] = useState(false)
  const [auto, setAuto] = useState(false)
  const acts = editorActions()
  const act = (id: string) => acts.find((x) => x.id === id)
  const run = (fn: () => void) => { setAuto(false); fn() }
  const ap = act('ap-plan'), route = act('link-autoroute-floor'), num = act('auto-number')
  return (
    <div className="pointer-events-auto mt-2 flex w-max min-w-full items-center justify-end gap-2">
      <Popover
        label="Periksa denah"
        placement="below"
        alignment="end"
        width={400}
        isOpen={check}
        onOpenChange={setCheck}
        content={<div className="-m-3 flex flex-col overflow-hidden" style={{ maxHeight: '70dvh' }}><CheckTab ctx={ctx} onClose={() => setCheck(false)} /></div>}
      >
        {/* native: chip status masalah (tint peringatan + garis peringatan); Button tidak punya nada status */}
        <button
          type="button"
          aria-label={n ? `${n} masalah denah` : 'Denah beres'}
          className={cn(
            'inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-pill border px-3 whitespace-nowrap text-caption font-title tabular-nums slashed-zero transition-colors duration-fast ease-out coarse:h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
            n ? 'border-border-warning bg-surface-warning text-warning' : 'border-border bg-surface text-fg shadow-2 hover:bg-surface-2',
            n > 0 && check && 'ring-3 ring-surface-warning',
          )}
        >
          {n ? <CircleAlert aria-hidden="true" size={16} className="shrink-0" /> : <CheckCircle2 aria-hidden="true" size={16} className="shrink-0 text-success" />}
          {n ? `${n} masalah` : 'Denah beres'}
          <ChevronDown aria-hidden="true" size={16} className="shrink-0" />
        </button>
      </Popover>
      <Popover
        label="Otomatis"
        placement="below"
        alignment="end"
        width={296}
        isOpen={auto}
        onOpenChange={setAuto}
        content={(
          <div className="-m-3 flex flex-col">
            <div role="menu" aria-label="Otomatis" className="flex flex-col gap-0.5 p-1">
              {ap && <AutoItem icon={Wifi} label="Rencana AP otomatis" hint="Usulkan posisi AP dari luas ruang" disabled={!ap.enabled()} onClick={() => run(ap.run)} />}
              {route && <AutoItem icon={Cable} label="Rutekan semua kabel" hint="Lewat koridor, semua kabel di lantai ini" disabled={!route.enabled()} onClick={() => run(route.run)} />}
              {num && <AutoItem icon={ListChecks} label="Penomoran otomatis" hint="Nama urut untuk objek yang dipilih" disabled={!num.enabled()} onClick={() => run(num.run)} />}
              <span aria-hidden="true" className="mx-2 my-1 h-px bg-border" />
              <AutoItem icon={SlidersHorizontal} label="Setelan lantai" hint="Nama, bentuk, stamp, denah latar" onClick={() => run(floor.show)} />
              <AutoItem icon={CircleAlert} label="Periksa denah" hint={n ? `${n} masalah ditemukan` : 'Tidak ada masalah'} onClick={() => run(() => setCheck(true))} />
            </div>
            <p className="border-t border-border px-4 py-3 text-hint text-muted">Hasil otomatis masuk riwayat. Kamu bisa urungkan.</p>
          </div>
        )}
      >
        <Button size="sm" variant="secondary" label="Otomatis" endContent={<ChevronDown aria-hidden="true" size={16} className="shrink-0" />} className="shrink-0 shadow-2" />
      </Popover>
      {/* Lantai: buka setelan lantai dan gedung di kolom kanan */}
      {!ctx.bmode && <span className="shrink-0 rounded-pill bg-surface shadow-2"><ToggleButton size="sm" label="Lantai" isPressed={floor.open} onPressedChange={floor.toggle} tooltip="Setelan lantai dan gedung" /></span>}
    </div>
  )
}

// Atas kanan: kolaborator, urungkan/ulangi, Batal, Selesai edit, menu ⋮; di bawahnya baris masalah dan Otomatis.
// `mobile`: satu bar 52 px: Batal (panah kembali), gedung·lantai dengan status simpan di bawahnya, urungkan/ulangi, Selesai; target ≥44 px.
export function TopRight({ ctx, mobile, floor }: { ctx: EditorCtx; mobile?: boolean; floor?: { open: boolean; toggle: () => void; show: () => void } }) {
  const canUndo = useUndo((s) => s.canUndo)
  const canRedo = useUndo((s) => s.canRedo)
  const [confirm, setConfirm] = useState(false)
  const { past, setEditing } = ctx
  const big = mobile ? 'h-11 w-11' : undefined
  // Konfirmasi batal sendiri bila riwayat sesi habis, agar tidak muncul lagi tanpa diminta
  useEffect(() => { if (!past) setConfirm(false) }, [past])
  // Batal: tanpa perubahan langsung keluar; ada perubahan = tanya dulu (Urungkan semua lalu keluar)
  const cancel = () => (past ? setConfirm(true) : setEditing(false))
  return (
    // z-10: menu ⋮ dan konfirmasi harus tergambar di atas panel Properti (saudara sesudahnya)
    <div className={cn('relative z-10', mobile ? 'max-w-full' : 'flex flex-col items-end')}>
      <div className={cn('pointer-events-auto flex items-center', mobile ? 'h-13 gap-1 pr-2' : 'relative z-2 h-12 w-max min-w-full gap-1 rounded-card border border-border bg-surface p-2 shadow-2')}>
        {mobile && <IconButton label="Batal" variant="ghost" size="sm" className={big} icon={<ArrowLeft aria-hidden="true" size={20} className="shrink-0" />} onClick={cancel} />}
        {mobile && (
          <div className="flex min-w-0 flex-1 flex-col">
            <BuildingFloor compact />
            <SyncLine ctx={ctx} className="-mt-1 pl-3 text-hint" />
          </div>
        )}
        {!mobile && <Peers ctx={ctx} />}
        <IconButton label="Urungkan" tooltip={mobile ? undefined : 'Urungkan (Ctrl+Z)'} variant="ghost" size="sm" className={big} isDisabled={!canUndo} icon={<Undo2 aria-hidden="true" size={mobile ? 20 : 16} className="shrink-0" />} onClick={() => undo()} />
        <IconButton label="Ulangi" tooltip={mobile ? undefined : 'Ulangi (Ctrl+Y)'} variant="ghost" size="sm" className={big} isDisabled={!canRedo} icon={<Redo2 aria-hidden="true" size={mobile ? 20 : 16} className="shrink-0" />} onClick={() => redo()} />
        {!mobile && <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />}
        {!mobile && <Button variant="ghost" size="sm" label="Batal" tooltip={past ? 'Urungkan semua perubahanmu lalu keluar' : 'Keluar dari mode edit'} className="shrink-0" onClick={cancel} />}
        {mobile
          ? <span data-editor-done className="contents"><Button variant="primary" size="sm" label="Selesai" icon={<Check aria-hidden="true" size={16} className="shrink-0" />} className="ml-1 min-h-11 shrink-0 px-4" onClick={() => setEditing(false)} /></span>
          : <span data-editor-done className="contents"><Button variant="primary" size="sm" label="Selesai edit" icon={<Check aria-hidden="true" size={16} className="shrink-0" />} className="shrink-0 whitespace-nowrap" onClick={() => setEditing(false)} /></span>}
        {!mobile && <SessionMenu ctx={ctx} onConfirm={setConfirm} />}
      </div>
      {!mobile && floor && <PlanRow ctx={ctx} floor={floor} />}
      <ConfirmAction
        open={confirm && past}
        onOpenChange={setConfirm}
        question="Urungkan semua perubahanmu?"
        body="Semua perubahan yang kamu buat di sesi ini dikembalikan, lalu mode edit ditutup. Perubahan kolaborator lain tetap."
        confirmText="Urungkan semua"
        danger
        size="sm"
        className="pointer-events-auto absolute top-full right-0 z-30 mt-2 w-full max-w-80"
        onConfirm={() => { undoAll(); setEditing(false) }}
      />
    </div>
  )
}

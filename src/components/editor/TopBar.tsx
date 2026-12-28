import { useEffect, useState } from 'react'
import { Button, IconButton, Selector, Popover } from '../../ui'
import { follow, redo, undo, undoAll, useUndo } from '../../collab'
import { useDataStore } from '../../dataStore'
import { useMapStore } from '../../store'
import { useIssues } from '../../checks'
import { useOffline } from '../../offlineEdits'
import { editorActions } from '../../editorActions'
import { time } from '../../format'
import CheckTab from './CheckTab'
import { ArrowLeft, Building2, Cable, Check, CheckCircle2, ChevronDown, CircleAlert, Eye, History, ListChecks, Redo2, RefreshCw, SlidersHorizontal, Undo2, Wifi, WifiOff, Zap, type Icon } from '../../icons'
import { textOn } from '../../textOn'
import { ConfirmAction } from '../ConfirmAction'
import type { EditorCtx } from './ctx'
import { cn } from '../../ui/cn'

const NO_BUILDINGS: { id: string; name: string; floors: { level: number; name: string }[] }[] = []

// Gedung + lantai aktif dalam satu pemilih. Desktop: pil bergaris dengan ikon gedung. Ponsel (`compact`): judul bilah 16/500.
function BuildingFloor({ compact }: { compact?: boolean }) {
  const buildings = useDataStore((s) => s.data?.buildings) ?? NO_BUILDINGS
  const buildingId = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const setBuilding = useMapStore((s) => s.setBuilding)
  const setLevel = useMapStore((s) => s.setLevel)
  const b = buildings.find((x) => x.id === buildingId)
  const floorName = b?.floors.find((f) => f.level === level)?.name.trim() || `Lantai ${level + 1}`
  return (
    <div className={cn('flex min-w-0', compact ? '-ml-3 flex-1' : 'shrink')}>
      <Selector
        label="Gedung dan lantai"
        isLabelHidden
        variant={compact ? 'ghost' : 'input'}
        size="sm"
        value={`${buildingId}|${level}`}
        onChange={(v) => { const [bid, l] = v.split('|'); if (bid !== buildingId) setBuilding(bid); setLevel(Number(l)) }}
        options={buildings.flatMap((x) => x.floors.map((f) => ({ value: `${x.id}|${f.level}`, label: `${x.name}, ${f.name.trim()}` })))}
        renderValue={() => compact
          ? <span className="min-w-0 flex-1 truncate py-1 text-body font-emphasis">{b?.name}, {floorName}</span>
          : (
            <span className="flex w-full min-w-0 items-center gap-2">
              <Building2 aria-hidden="true" size={14} className="shrink-0 text-fg-subtle" />
              <span className="min-w-0 flex-1 truncate py-1 font-emphasis">{b?.name}, {floorName}</span>
            </span>
          )}
        hasSearch
        searchPlaceholder="Cari gedung atau lantai…"
        emptySearchText="Tidak ditemukan"
      />
    </div>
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
    ? { label: 'Offline', text: 'Offline', tone: 'text-status-danger', Icon: WifiOff, spin: false, title: 'Offline: perubahan tersimpan di browser dan dikirim saat tersambung lagi' }
    : online
      ? { label: 'Tersimpan', text: at ? `Tersimpan ${time(at)}` : 'Tersimpan', tone: 'text-status-ok', Icon: CheckCircle2, spin: false, title: 'Perubahan langsung dikirim ke semua orang yang membuka peta ini dan disimpan otomatis di server' }
      : { label: 'Menyambung', text: 'Menyambung…', tone: 'text-fg-subtle', Icon: RefreshCw, spin: true, title: 'Menyambung dan menyinkronkan ke server…' }
}

// Baris status simpan: ikon berwarna status, teks abu 13 px (merah bila offline)
// `compact` (subjudul ponsel, mockup edit-light-390): tanpa ikon saat tersimpan, huruf kecil sesudah "Draf ·"
function SyncLine({ ctx, className, compact, lower }: { ctx: EditorCtx; className?: string; compact?: boolean; lower?: boolean }) {
  const st = useSyncState(ctx)
  const pending = useOffline((s) => s.count)
  const showPending = pending > 0 && (st.label === 'Offline' || st.label === 'Menyambung')
  const plain = compact && st.label === 'Tersimpan'
  const text = lower ? st.text.charAt(0).toLowerCase() + st.text.slice(1) : st.text
  return (
    <span role="status" aria-label={st.label} title={st.title} className={cn('flex min-w-0 items-center gap-2 whitespace-nowrap tabular-nums slashed-zero', st.label === 'Offline' ? 'text-status-danger' : 'text-fg-muted', className)}>
      {!plain && <st.Icon aria-hidden="true" size={compact ? 14 : 16} className={cn('shrink-0', st.tone, st.spin && 'animate-spin motion-reduce:animate-none')} />}
      <span className="truncate">{text}</span>
      {showPending && (
        <span
          className="inline-flex h-5 shrink-0 items-center rounded-pill bg-status-warn-surface px-2 text-caption font-emphasis text-status-warn tabular-nums slashed-zero"
          title={`${pending} perubahan menunggu sinkronisasi`}
        >
          {pending}
          <span className="sr-only"> menunggu sinkron</span>
        </span>
      )}
    </span>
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
          className={cn('relative grid shrink-0 cursor-pointer place-items-center rounded-pill w-8 h-8 coarse:w-11 coarse:h-11 not-last:-me-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive text-caption font-emphasis', following === p.id ? 'ring-2 ring-interactive' : 'ring-2 ring-surface')}
          style={{ background: p.user.color, color: textOn(p.user.color) }}
        >
          {following === p.id ? <Eye aria-hidden="true" size={14} className="shrink-0" /> : (p.user.name.trim()[0] ?? '?').toUpperCase()}
        </button>
      ))}
    </div>
  )
}

// Baris menu dua tingkat (judul 13/500, keterangan 12 abu) untuk popover Otomatis
function AutoItem({ icon: Ic, label, hint, disabled, onClick }: { icon: Icon; label: string; hint: string; disabled?: boolean; onClick: () => void }) {
  return (
    // native: baris menu dua baris (judul + keterangan); DropdownMenu hanya punya label satu baris
    <button type="button" role="menuitem" disabled={disabled} onClick={onClick} className="flex w-full cursor-pointer items-center gap-3 rounded-control px-3 py-2 text-left transition-colors duration-fast ease-out enabled:hover:bg-surface-subtle disabled:cursor-default disabled:opacity-40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive coarse:min-h-11">
      <Ic aria-hidden="true" className="w-4 h-4 shrink-0 text-fg-muted" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-caption font-emphasis text-fg">{label}</span>
        <span className="block truncate text-caption text-fg-muted">{hint}</span>
      </span>
    </button>
  )
}

// Chip masalah denah: popover Periksa denah. Tint peringatan bila ada masalah.
export function IssueChip({ ctx, mobile }: { ctx: EditorCtx; mobile?: boolean }) {
  const n = useIssues((s) => s.issues.length)
  const [check, setCheck] = useState(false)
  useEffect(() => {
    const on = () => setCheck(true)
    window.addEventListener('nm-editor-check', on)
    return () => window.removeEventListener('nm-editor-check', on)
  }, [])
  return (
    <Popover
      label="Periksa denah"
      placement="below"
      alignment={mobile ? 'start' : 'end'}
      width={mobile ? 320 : 400}
      padding={0}
      isOpen={check}
      onOpenChange={setCheck}
      content={<div className="flex flex-col overflow-hidden" style={{ maxHeight: '70dvh' }}><CheckTab ctx={ctx} onClose={() => setCheck(false)} /></div>}
    >
      {/* native: chip status masalah (tint peringatan + garis peringatan); Button tidak punya nada status */}
      <button
        type="button"
        aria-label={n ? `${n} masalah denah` : 'Denah beres'}
        className={cn(
          'pointer-events-auto inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-pill border px-3 whitespace-nowrap text-caption font-emphasis tabular-nums slashed-zero transition-colors duration-fast ease-out coarse:h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive',
          n ? 'border-line-warning bg-surface-subtle text-status-warn' : 'border-line bg-surface text-fg hover:bg-surface-subtle',
          mobile && 'shadow-popover',
        )}
      >
        {n ? <CircleAlert aria-hidden="true" size={16} className="shrink-0" /> : <CheckCircle2 aria-hidden="true" size={16} className="shrink-0 text-status-ok" />}
        {n ? `${n} masalah` : 'Denah beres'}
        {!mobile && <ChevronDown aria-hidden="true" size={16} className="shrink-0" />}
      </button>
    </Popover>
  )
}

// Menu Otomatis: aksi otomatis lantai ini, setelan lantai, periksa denah
function AutoMenu({ ctx, onFloor }: { ctx: EditorCtx; onFloor: () => void }) {
  const n = useIssues((s) => s.issues.length)
  const [auto, setAuto] = useState(false)
  const acts = editorActions()
  const act = (id: string) => acts.find((x) => x.id === id)
  const run = (fn: () => void) => { setAuto(false); fn() }
  const ap = act('ap-plan'), route = act('link-autoroute-floor'), num = act('auto-number')
  return (
    <Popover
      label="Otomatis"
      placement="below"
      alignment="end"
      width={296}
      padding={0}
      isOpen={auto}
      onOpenChange={setAuto}
      content={(
        <div className="flex flex-col overflow-hidden">
          <div role="menu" aria-label="Otomatis" className="flex flex-col gap-1 p-1">
            {ap && <AutoItem icon={Wifi} label="Rencana AP otomatis" hint="Usulkan posisi AP dari luas ruang" disabled={!ap.enabled()} onClick={() => run(ap.run)} />}
            {route && <AutoItem icon={Cable} label="Rutekan semua kabel" hint="Lewat koridor, semua kabel di lantai ini" disabled={!route.enabled()} onClick={() => run(route.run)} />}
            {num && <AutoItem icon={ListChecks} label="Penomoran otomatis" hint="Nama urut untuk objek yang dipilih" disabled={!num.enabled()} onClick={() => run(num.run)} />}
            <span aria-hidden="true" className="mx-2 my-1 h-px bg-line" />
            {!ctx.bmode && <AutoItem icon={SlidersHorizontal} label="Setelan lantai" hint="Nama, bentuk, tambah lantai, denah latar" onClick={() => run(onFloor)} />}
            <AutoItem icon={CircleAlert} label="Periksa denah" hint={n ? `${n} masalah ditemukan` : 'Tidak ada masalah'} onClick={() => run(() => window.dispatchEvent(new Event('nm-editor-check')))} />
          </div>
          <p className="border-t border-line px-4 py-3 text-caption text-fg-muted">Hasil otomatis masuk ke draf. Kamu bisa urungkan.</p>
        </div>
      )}
    >
      <Button size="sm" variant="secondary" label="Otomatis" aria-haspopup="menu" icon={<Zap aria-hidden="true" size={16} className="shrink-0" />} endContent={<ChevronDown aria-hidden="true" size={16} className="shrink-0" />} className="shrink-0" />
    </Popover>
  )
}

// Logika keluar bersama: Batal tanpa perubahan = langsung keluar; ada perubahan = tanya (Urungkan semua lalu keluar)
function useExit(ctx: EditorCtx) {
  const [confirm, setConfirm] = useState(false)
  const { past, setEditing } = ctx
  // Konfirmasi batal sendiri bila riwayat sesi habis, agar tidak muncul lagi tanpa diminta
  useEffect(() => { if (!past) setConfirm(false) }, [past])
  const cancel = () => (past ? setConfirm(true) : setEditing(false))
  // Latar pekat di pembungkus: tint merah ConfirmAction tembus pandang di mode gelap, sedangkan kotak ini melayang di atas peta
  const dialog = (className: string) => confirm && past && (
    <div className={cn('pointer-events-auto absolute top-full z-popover mt-2 w-full max-w-80 rounded-card bg-surface-elevated shadow-popover', className)}>
      <ConfirmAction
        open
        onOpenChange={setConfirm}
        question="Urungkan semua perubahanmu?"
        body="Semua perubahan yang kamu buat di sesi ini dikembalikan, lalu mode edit ditutup. Perubahan kolaborator lain tetap."
        confirmText="Urungkan semua"
        danger
        holdToConfirm={false}
        size="sm"
        onConfirm={() => { undoAll(); setEditing(false) }}
      />
    </div>
  )
  return { cancel, dialog }
}

// Tag "Draf": sesi ini punya perubahan yang belum ditutup dengan Selesai edit
const Draft = () => <span className="inline-flex h-6 shrink-0 items-center rounded-inset bg-status-warn-surface px-2 text-caption font-emphasis text-status-warn">Draf</span>
const BAR_DESK = 'pointer-events-auto relative flex h-14 min-w-0 flex-1 items-center gap-2 pl-5' // 56 px, gap 8, kiri 20; isi selebar slot sehingga Batal/Selesai rata kanan
const BAR_PHONE = 'pointer-events-auto relative flex h-full min-h-13 min-w-0 flex-1 items-center gap-1 pr-3 pl-2' // setinggi header (mockup 60), target 44 px di sentuh
const VSep = () => <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-line" />

// Bilah atas editor desktop (56 px): judul, gedung·lantai, Draf, status simpan | urungkan/ulangi, Riwayat, kolaborator
// … masalah, Otomatis | Batal, Selesai edit. `title` = tampilkan judul "Edit peta" (bila bilah tidak di topbar Shell yang sudah berjudul).
export function EditorBar({ ctx, title, onFloor, rightHidden, onShowRight }: { ctx: EditorCtx; title?: boolean; onFloor: () => void; rightHidden?: boolean; onShowRight?: () => void }) {
  const canUndo = useUndo((s) => s.canUndo)
  const canRedo = useUndo((s) => s.canRedo)
  const { past, setEditing, ed, showData, setShowData } = ctx
  const { cancel, dialog } = useExit(ctx)
  return (
    <div className={cn(BAR_DESK, title ? 'pr-0' : 'pr-6')}>
      {title && <h2 className="m-0 shrink-0 text-body font-emphasis text-fg">Edit peta</h2>}
      <BuildingFloor />
      {past && <Draft />}
      <SyncLine ctx={ctx} className="text-caption" />
      <VSep />
      <IconButton label="Urungkan" tooltip="Urungkan (Ctrl+Z)" variant="ghost" size="sm" isDisabled={!canUndo} icon={<Undo2 aria-hidden="true" size={18} className="shrink-0" />} onClick={() => undo()} />
      <IconButton label="Ulangi" tooltip="Ulangi (Ctrl+Y)" variant="ghost" size="sm" isDisabled={!canRedo} icon={<Redo2 aria-hidden="true" size={18} className="shrink-0" />} onClick={() => redo()} />
      <Button variant="ghost" size="sm" label="Riwayat" aria-pressed={showData && !rightHidden} tooltip="Data & riwayat perubahan" icon={<History aria-hidden="true" size={16} className="shrink-0" />} className="shrink-0" onClick={() => { if (showData && rightHidden) { onShowRight?.(); return } ed.setHelp(false); setShowData(!showData) }} />
      <Peers ctx={ctx} />
      <span className="min-w-0 flex-1" />
      <IssueChip ctx={ctx} />
      <AutoMenu ctx={ctx} onFloor={onFloor} />
      <VSep />
      <Button variant="ghost" size="sm" label="Batal" tooltip={past ? 'Urungkan semua perubahanmu lalu keluar' : 'Keluar dari mode edit'} className="shrink-0" onClick={cancel} />
      <span data-editor-done className="contents"><Button variant="primary" size="sm" label="Selesai edit" icon={<Check aria-hidden="true" size={16} className="shrink-0" />} className="shrink-0 whitespace-nowrap" onClick={() => setEditing(false)} /></span>
      {/* Di topbar Shell: garis pemisah sebelum tema dan avatar (mockup edit-light-1440) */}
      {title && <span aria-hidden="true" className="ml-1 h-5 w-px shrink-0 bg-line" />}
      {dialog('right-6')}
    </div>
  )
}

// Bilah atas editor ponsel (60 px): kembali (Batal), gedung·lantai dengan Draf · status simpan, urungkan/ulangi, Selesai tinta. Target ≥ 44 px di sentuh.
export function PhoneBar({ ctx }: { ctx: EditorCtx }) {
  const canUndo = useUndo((s) => s.canUndo)
  const canRedo = useUndo((s) => s.canRedo)
  const { past, setEditing } = ctx
  const { cancel, dialog } = useExit(ctx)
  return (
    <div className={BAR_PHONE}>
      <IconButton label="Batal" variant="ghost" size="sm" icon={<ArrowLeft aria-hidden="true" size={20} className="shrink-0" />} onClick={cancel} />
      <div className="flex min-w-0 flex-1 flex-col justify-center pb-1">
        <BuildingFloor compact />
        <span className="-mt-2 flex min-w-0 items-center gap-1 text-caption leading-none text-fg-muted">
          {past && <><span className="shrink-0 font-emphasis text-status-warn">Draf</span><span aria-hidden="true" className="pe-1 text-fg-muted">,</span></>}
          <SyncLine ctx={ctx} compact lower={past} />
        </span>
      </div>
      <IconButton label="Urungkan" variant="ghost" size="sm" isDisabled={!canUndo} icon={<Undo2 aria-hidden="true" size={18} className="shrink-0" />} onClick={() => undo()} />
      <IconButton label="Ulangi" variant="ghost" size="sm" isDisabled={!canRedo} icon={<Redo2 aria-hidden="true" size={18} className="shrink-0" />} onClick={() => redo()} />
      <span data-editor-done className="contents"><Button variant="primary" size="sm" label="Selesai" icon={<Check aria-hidden="true" size={16} className="shrink-0" />} className="ml-1 shrink-0" onClick={() => setEditing(false)} /></span>
      {dialog('right-3')}
    </div>
  )
}

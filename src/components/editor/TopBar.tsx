import { useEffect, useRef, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Selector } from '@astryxdesign/core/Selector'
import { follow, redo, undo, undoAll, useUndo } from '../../collab'
import { useDataStore } from '../../dataStore'
import { useMapStore } from '../../store'
import { useAddFloor } from '../../addFloorActions'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { Popover } from '@astryxdesign/core/Popover'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { useIssues } from '../../checks'
import { editorActions } from '../../editorActions'
import CheckTab from './CheckTab'
import { Check, Database, Eye, MoreVertical, Plus, Redo2, RefreshCw, RotateCcw, Search, TriangleAlert, Undo2, WifiOff } from '../../icons'
import { textOn } from '../../textOn'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../../styles/app.stylex'
import { fw, t, u, withClass } from '../../styles/ui'
import { ConfirmAction } from '../ConfirmAction'
import type { EditorCtx } from './ctx'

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
      <div {...stylex.props(s.compact)}>
        <Selector
          label="Gedung dan lantai"
          isLabelHidden
          variant="ghost"
          size="md"
          value={`${buildingId}|${level}`}
          onChange={(v) => { const [bid, l] = v.split('|'); if (bid !== buildingId) setBuilding(bid); setLevel(Number(l)) }}
          options={buildings.flatMap((x) => x.floors.map((f) => ({ value: `${x.id}|${f.level}`, label: `${x.name} · ${f.name.trim()}` })))}
          renderValue={() => <span {...stylex.props(u.truncate)}>{b?.name} · L{level + 1}</span>}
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
      <div {...stylex.props(s.grow)}>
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
      <IconButton label="Tambah lantai" tooltip="Tambah lantai" variant="ghost" size="sm" icon={<Plus aria-hidden="true" size={16} {...stylex.props(s.noShrink)} />} onClick={() => useAddFloor.getState().open()} />
    </>
  )
}

// Atas kiri (264 px): di mana saya = gedung, tambah lantai, cari aksi
export function TopLeft() {
  return (
    <div {...withClass('nm-map-float', stylex.props(s.card, s.topLeft))}>
      <BuildingFloor />
      <IconButton label="Cari aksi" tooltip="Cari aksi (Ctrl+K)" variant="ghost" size="sm" icon={<Search aria-hidden="true" size={16} {...stylex.props(s.noShrink)} />} onClick={openPalette} />
    </div>
  )
}

function useSyncState(ctx: EditorCtx) {
  const { sync, synced } = ctx
  return sync === 'offline'
    ? { label: 'Offline', tone: s.toneError, dot: s.dotError, Icon: WifiOff, spin: false, title: 'Offline: perubahan tersimpan di browser dan dikirim saat tersambung lagi' }
    : sync === 'online' && synced
      ? { label: 'Tersimpan', tone: s.toneSuccess, dot: s.dotSuccess, Icon: Check, spin: false, title: 'Perubahan langsung dikirim ke semua orang yang membuka peta ini dan disimpan otomatis di server' }
      : { label: 'Menyambung', tone: s.toneMuted, dot: [s.dotMuted, s.pulse], Icon: RefreshCw, spin: true, title: 'Menyambung dan menyinkronkan ke server…' }
}

// Avatar kolaborator: klik = tonton (kamera mengikuti), klik lagi = berhenti
function Peers({ ctx }: { ctx: EditorCtx }) {
  const { peers, following } = ctx
  if (!peers.length) return null
  return (
    <div {...stylex.props(s.peers)} role="group" aria-label="Kolaborator">
      {peers.map((p) => (
        // native: avatar kolaborator = sakelar bulat berwarna pengguna, bukan tombol aksi
        <button
          key={p.id}
          type="button"
          aria-pressed={following === p.id}
          aria-label={following === p.id ? `Berhenti menonton ${p.user.name}` : `Tonton ${p.user.name}`}
          title={following === p.id ? 'Berhenti menonton' : `Tonton ${p.user.name}: kamera mengikuti dia`}
          onClick={() => follow(following === p.id ? null : p.id)}
          {...stylex.props(s.peer, t.micro, fw.title, following === p.id && s.peerOn)}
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
  const big = mobile ? s.big : undefined
  return (
    <div ref={wrap} {...stylex.props(s.rel)}>
      <IconButton ref={btn} label="Opsi sesi edit" tooltip={mobile ? undefined : 'Opsi sesi edit'} variant="ghost" size="sm" xstyle={big} aria-haspopup="menu" aria-expanded={open} icon={<MoreVertical aria-hidden="true" size={16} {...stylex.props(s.noShrink)} />} onClick={() => setOpen((v) => !v)} />
      {open && (
        <div role="menu" aria-label="Opsi sesi edit" style={mobile ? { maxWidth: 'calc(100vw - 24px)' } : undefined} {...stylex.props(u.enter, s.menu)}>
          {/* native: butir menu role=menuitem pada menu kustom */}
          <button type="button" role="menuitem" {...stylex.props(s.item, s.itemPlain, mobile && s.itemTouch)} onClick={() => { setOpen(false); ed.setHelp(false); setShowData(true) }}>
            <Database aria-hidden="true" size={16} {...stylex.props(s.noShrink, s.muted)} />Data &amp; riwayat
          </button>
          <button type="button" role="menuitem" disabled={!past} {...stylex.props(s.item, mobile && s.itemTouch, s.itemDanger)} title={past ? 'Kembalikan seluruh edit sesi ini; edit kolaborator tetap' : 'Belum ada perubahan di sesi ini'} onClick={() => { setOpen(false); onConfirm(true) }}>
            <RotateCcw aria-hidden="true" size={16} {...stylex.props(s.noShrink)} />Urungkan semua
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
    <div {...withClass('nm-map-float', stylex.props(s.card, s.planRow))}>
      <Popover
        label="Periksa denah"
        placement="below"
        alignment="end"
        width={340}
        content={<div {...stylex.props(s.check)}><CheckTab ctx={ctx} /></div>}
      >
        <Button size="sm" variant="ghost" label={n ? `${n} masalah` : 'Denah beres'} icon={n ? <TriangleAlert aria-hidden="true" size={16} {...stylex.props(s.warn)} /> : <Check aria-hidden="true" size={16} {...stylex.props(s.ok)} />} />
      </Popover>
      {/* noShrink: label tombol Astryx terpotong (Otoma…) bila baris menyempit */}
      <span {...stylex.props(s.noShrink)}><DropdownMenu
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
      {!ctx.bmode && <span {...stylex.props(s.noShrink, s.pushEnd)}><ToggleButton size="sm" label="Lantai" isPressed={floor.open} onPressedChange={floor.toggle} tooltip="Setelan lantai dan gedung" /></span>}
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
  const big = mobile ? s.big : undefined
  // Konfirmasi batal sendiri bila riwayat sesi habis, agar tidak muncul lagi tanpa diminta
  useEffect(() => { if (!past) setConfirm(false) }, [past])
  return (
    // z-10: kartu map-float (efek kaca glass) membuat stacking context sendiri, jadi z-30 menu ⋮ dan konfirmasi terkurung di dalamnya.
    // Tanpa z-index di pembungkus ini, panel Properti (saudara sesudahnya) tergambar di atas menu dan menutupi "Data & riwayat".
    <div {...stylex.props(s.rel, s.z10, mobile ? s.rootMobile : s.rootDesk)}>
      <div {...withClass('nm-map-float', stylex.props(s.card, s.bar, mobile ? s.barMobile : s.barDesk))}>
        {mobile && <div {...stylex.props(s.grow)}><BuildingFloor compact /></div>}
        {!mobile && <Peers ctx={ctx} />}
        {mobile ? (
          // tersimpan = keadaan biasa, cukup dibacakan; ikon hanya muncul saat menyambung / offline supaya pemilih gedung lega
          <span role="status" aria-label={st.label} title={st.title} {...stylex.props(s.status, st.tone, st.label === 'Tersimpan' ? u.srOnly : s.size6)}>
            <st.Icon aria-hidden="true" size={16} {...stylex.props(st.spin && s.spin)} />
            <span {...stylex.props(u.srOnly)}>{st.label}</span>
          </span>
        ) : (
          <span role="status" aria-label={st.label} {...stylex.props(s.statusRow, t.caption, fw.title, st.tone)} title={st.title}>
            <span aria-hidden="true" {...stylex.props(s.dot, st.dot)} />
            <span>{st.label}</span>
          </span>
        )}
        <IconButton label="Urungkan" tooltip={mobile ? undefined : 'Urungkan (Ctrl+Z)'} variant="ghost" size="sm" xstyle={big} isDisabled={!canUndo} icon={<Undo2 aria-hidden="true" size={16} {...stylex.props(s.noShrink)} />} onClick={() => undo()} />
        <IconButton label="Ulangi" tooltip={mobile ? undefined : 'Ulangi (Ctrl+Y)'} variant="ghost" size="sm" xstyle={big} isDisabled={!canRedo} icon={<Redo2 aria-hidden="true" size={16} {...stylex.props(s.noShrink)} />} onClick={() => redo()} />
        {mobile
          ? <span data-editor-done {...stylex.props(s.contents)}><Button variant="primary" size="sm" label="Selesai" xstyle={s.doneMobile} onClick={() => setEditing(false)} /></span>
          : <span data-editor-done {...stylex.props(s.contents)}><Button variant="primary" size="sm" label="Selesai edit" xstyle={s.doneDesk} onClick={() => setEditing(false)} /></span>}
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
        xstyle={s.confirm}
        onConfirm={() => { undoAll(); setEditing(false) }}
      />
    </div>
  )
}

const kPulse = stylex.keyframes({ '50%': { opacity: 0.5 } })
const kSpin = stylex.keyframes({ to: { transform: 'rotate(360deg)' } })
const trans = 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke'

const s = stylex.create({
  noShrink: { flexShrink: 0 },
  contents: { display: 'contents' },
  card: { pointerEvents: 'auto' },
  topLeft: { display: 'flex', height: 52, alignItems: 'center', gap: '0.25rem', padding: '0.5rem' },
  // max-content (seperti barDesk): label tidak pernah terpotong; minWidth 100% menjaga lebar kolom 296 bila cukup
  planRow: { marginTop: '0.5rem', display: 'flex', width: 'max-content', minWidth: '100%', alignItems: 'center', gap: '0.25rem', padding: '0.25rem' },
  pushEnd: { marginLeft: 'auto' },
  compact: { display: 'flex', minHeight: '2.75rem', minWidth: 0, alignItems: 'center' },
  grow: { minWidth: 0, flex: 1 },
  rel: { position: 'relative' },
  // z-10: kartu nm-map-float (efek kaca glass) membuat stacking context sendiri, jadi z-30 menu ⋮ dan konfirmasi terkurung di dalamnya
  z10: { zIndex: 10 },
  rootMobile: { maxWidth: '100%' },
  rootDesk: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end' },
  bar: { display: 'flex', height: 52, alignItems: 'center' },
  barMobile: { gap: '0.5rem', padding: '0.5rem', paddingLeft: '0.25rem' },
  barDesk: { position: 'relative', zIndex: 2, width: 'max-content', minWidth: '100%', gap: '0.5rem', padding: '0.5rem', paddingLeft: '0.75rem' },
  big: { width: '2.75rem', height: '2.75rem' },
  toneError: { color: c.error },
  toneSuccess: { color: c.success },
  toneMuted: { color: c.muted },
  dot: { width: '0.5rem', height: '0.5rem', borderRadius: r.pill },
  dotError: { backgroundColor: c.error },
  dotSuccess: { backgroundColor: c.success },
  dotMuted: { backgroundColor: c.muted },
  pulse: { animationName: { default: kPulse, [bp.reduce]: 'none' }, animationDuration: '2s', animationTimingFunction: 'cubic-bezier(.4, 0, .6, 1)', animationIterationCount: 'infinite' },
  spin: { animationName: { default: kSpin, [bp.reduce]: 'none' }, animationDuration: '1s', animationTimingFunction: 'linear', animationIterationCount: 'infinite' },
  status: { display: 'grid', flexShrink: 0, placeItems: 'center' },
  size6: { width: '1.5rem', height: '1.5rem' },
  statusRow: { display: 'flex', alignItems: 'center', gap: '0.5rem', whiteSpace: 'nowrap', marginRight: 'auto' },
  peers: { display: 'flex', alignItems: 'center' },
  peer: {
    position: 'relative', display: 'grid', flexShrink: 0, cursor: 'pointer', placeItems: 'center', borderRadius: r.pill,
    width: { default: '1.75rem', [bp.coarse]: '2.75rem' }, height: { default: '1.75rem', [bp.coarse]: '2.75rem' },
    boxShadow: '0 0 0 2px var(--color-bg)',
    marginInlineEnd: { default: null, ':not(:last-child)': '-0.5rem' },
    outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent },
  },
  peerOn: { boxShadow: '0 0 0 2px var(--color-accent)' },
  menu: {
    position: 'absolute', top: '100%', right: 0, zIndex: 30, marginTop: '0.5rem', width: '14rem', borderRadius: r.tile, padding: '0.25rem',
    borderColor: c.border, borderWidth: 1, borderStyle: 'solid', backgroundColor: c.bg, boxShadow: r.float,
  },
  item: {
    display: 'flex', width: '100%', cursor: { default: 'pointer', ':disabled': 'default' }, alignItems: 'center', gap: '0.75rem', borderRadius: r.ctl,
    padding: '0.5rem', textAlign: 'left', fontSize: 'var(--text-body)', lineHeight: 'var(--text-body--line-height)',
    transitionProperty: trans, transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
    outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent },
    opacity: { default: null, ':disabled': 0.45 },
    minHeight: { default: null, [bp.coarse]: '2.75rem' },
  },
  itemPlain: { backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } } },
  itemTouch: { minHeight: '2.75rem' },
  itemDanger: { color: c.error, backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surfaceError } } },
  muted: { color: c.muted },
  warn: { color: c.warning },
  ok: { color: c.success },
  check: { maxHeight: '60dvh', overflowY: 'auto', padding: '0.75rem' },
  doneMobile: { minHeight: '2.75rem', flexShrink: 0, paddingInline: '0.75rem' },
  doneDesk: { flexShrink: 0, whiteSpace: 'nowrap' },
  confirm: { pointerEvents: 'auto', position: 'absolute', top: '100%', right: 0, zIndex: 30, marginTop: '0.5rem', width: '100%' },
})

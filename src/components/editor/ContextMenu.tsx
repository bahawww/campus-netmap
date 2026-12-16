import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { BottomSheet } from '@astryxdesign/core/BottomSheet'
import { IconButton } from '@astryxdesign/core/IconButton'
import { colorVars, radiusVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { createPortal } from 'react-dom'
import type { MapRef } from 'react-map-gl/maplibre'
import { useDataStore } from '../../dataStore'
import { editorActions } from '../../editorActions'
import { useUndo } from '../../collab'
import { menuItems, menuKind, type FloorTarget, type MenuItem, type MenuKind } from '../../editorMenu'
import { moveSelectionTo, neighborLevel } from '../../floorOps'
import { ChevronLeft, Search, X } from '../../icons'
import { effStatus, useLiveDevices } from '../../live'
import { usePhone } from '../../shell/phone'
import { StatusIcon } from '../StatusIcon'
import type { Icon } from '../../icons'
import { ActionRow } from './kit'
import { c, r } from '../../styles/app.stylex'
import { fw, t, u } from '../../styles/ui'
import { useEditor } from '../../editorStore'
import { pickableHit } from '../../editorLayers'
import { useMapStore } from '../../store'
import { open as openRing, type Pt } from '../../geo'
import { getTwinPicker } from '../twin3dEdit'

const HIT = ['devices-hit', 'devices', 'doors-hit', 'links-hit', 'rooms-fill'] // urutan sama dengan klik biasa di MapView
const Blank: Icon = (p) => <svg {...p} /> // jaga kolom ikon untuk aksi tanpa ikon supaya label sejajar
const DRAG_PX = 4 // klik-kanan + geser = putar peta (MapLibre), bukan menu
const LONG_MS = 500

// Menu klik-kanan editor (2D dan 3D): aksi `menu` dari registry yang berlaku, dikelompokkan sesuai Properti.
export default function ContextMenu({ mapRef }: { mapRef: RefObject<MapRef | null> }) {
  const editing = useEditor((s) => s.editing)
  const [at, setAt] = useState<{ x: number; y: number; key?: boolean } | null>(null)
  const [kind, setKind] = useState<MenuKind>('empty')
  const close = useCallback(() => { setAt(null); mapRef.current?.getMap().getCanvas().focus() }, [mapRef])

  useEffect(() => {
    if (!editing) return
    let down: { x: number; y: number; t: number } | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let longFired = false
    const isCanvas = (t: EventTarget | null) => t instanceof HTMLCanvasElement && t.classList.contains('maplibregl-canvas')
    // permukaan peta: canvas, atau pegangan editor (marker DOM) yang menutupi objek terpilih
    const onMap = (t: EventTarget | null) => isCanvas(t) || (t instanceof Element && !!t.closest('.maplibregl-marker'))

    const show = (x: number, y: number, key?: boolean) => {
      setKind(menuKind(useEditor.getState().selectedIds, useDataStore.getState().data))
      setAt({ x, y, key })
    }
    // Klik-kanan di objek yang belum terpilih memilihnya dulu (hit-test sama dengan onClick)
    const pickUnder = (x: number, y: number) => {
      const map = mapRef.current?.getMap()
      const st = useEditor.getState()
      if (!map || st.tool !== 'select' || st.mode === 'building') return
      const r = map.getCanvas().getBoundingClientRect()
      // 3D aktif: hanya picker twin (layer 2D di bawah pelat bisa salah pilih); selain perangkat tidak mengubah pilihan
      const twin = getTwinPicker()
      if (twin) {
        const hit = twin({ x: x - r.left, y: y - r.top }, true)
        if (hit?.kind === 'device' && !st.selectedIds.includes(hit.id)) st.select([hit.id])
        return
      }
      const layers = HIT.filter((l) => map.getLayer(l))
      const { buildingId, level } = useMapStore.getState()
      // sama dengan klik kiri: lewati layer terkunci dan objek gedung/lantai lain (yang hanya tampil redup)
      const here = (p: Record<string, unknown> | null) => !p?.building || (p.building === buildingId && (p.level === undefined || p.level === level))
      const f = layers.length ? map.queryRenderedFeatures([x - r.left, y - r.top], { layers }).find((h) => pickableHit(h) && here(h.properties)) : undefined
      const id = f?.properties?.id as string | undefined
      if (id && !st.selectedIds.includes(id)) st.select([id])
    }
    const openAt = (x: number, y: number) => { pickUnder(x, y); show(x, y) }

    const onDown = (e: MouseEvent) => {
      if (!onMap(e.target)) return
      down = { x: e.clientX, y: e.clientY, t: Date.now() }
    }
    const onCtx = (e: MouseEvent) => {
      if (!onMap(e.target)) return
      e.preventDefault() // tanpa menu bawaan browser saat mengedit
      if (longFired) { longFired = false; return } // contextmenu susulan dari tahan lama: menu sudah terbuka
      const d = down
      down = null
      if (!d || Date.now() - d.t > 1500 || Math.hypot(e.clientX - d.x, e.clientY - d.y) >= DRAG_PX) return // seret / tombol keyboard
      openAt(e.clientX, e.clientY)
    }
    const onTouchStart = (e: TouchEvent) => {
      clearTimeout(timer)
      longFired = false
      if (!isCanvas(e.target) || e.touches.length !== 1) return
      const { clientX: x, clientY: y } = e.touches[0]
      down = { x, y, t: Date.now() }
      timer = setTimeout(() => { longFired = true; openAt(x, y) }, LONG_MS)
    }
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0]
      if (down && t && Math.hypot(t.clientX - down.x, t.clientY - down.y) > 8) clearTimeout(timer)
    }
    const onTouchEnd = (e: TouchEvent) => {
      clearTimeout(timer)
      if (longFired && e.cancelable) e.preventDefault() // tahan lama jangan jadi klik pilih
    }
    const onKey = (e: KeyboardEvent) => {
      if (!isCanvas(e.target) || !((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu')) return
      e.preventDefault()
      const map = mapRef.current?.getMap()
      if (!map) return
      const r = map.getCanvas().getBoundingClientRect()
      const st = useEditor.getState(), d = useDataStore.getState().data
      const pts: Pt[] = d ? [...d.rooms.features.filter((f) => st.selectedIds.includes(f.properties.id)).flatMap((f) => openRing(f.geometry.coordinates[0])), ...d.devices.features.filter((f) => st.selectedIds.includes(f.properties.id)).map((f) => f.geometry.coordinates as Pt)] : []
      const c = pts.length ? map.project([pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]) : { x: r.width / 2, y: r.height / 2 }
      show(r.left + Math.min(Math.max(c.x, 0), r.width), r.top + Math.min(Math.max(c.y, 0), r.height), true)
    }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('contextmenu', onCtx, true)
    document.addEventListener('touchstart', onTouchStart, { capture: true, passive: true })
    document.addEventListener('touchmove', onTouchMove, { capture: true, passive: true })
    document.addEventListener('touchend', onTouchEnd, { capture: true, passive: false })
    document.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(timer)
      setAt(null) // editing berakhir: menu tidak boleh muncul lagi nanti
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('contextmenu', onCtx, true)
      document.removeEventListener('touchstart', onTouchStart, true)
      document.removeEventListener('touchmove', onTouchMove, true)
      document.removeEventListener('touchend', onTouchEnd, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [editing, mapRef])

  const phone = usePhone()
  // Sheet menutup 62% bawah layar: geser peta supaya titik yang ditahan tetap terlihat di atasnya
  useEffect(() => {
    if (!phone || !at || at.key) return
    const over = at.y - window.innerHeight * 0.25
    if (over > 0) mapRef.current?.getMap().panBy?.([0, over])
  }, [phone, at, mapRef])
  if (!editing || !at) return null
  return phone && !at.key ? <Sheet kind={kind} onClose={close} /> : createPortal(<Menu at={at} kind={kind} onClose={close} />, document.body)
}

const m = stylex.create({
  list: {
    position: 'fixed', zIndex: 50, maxHeight: 'calc(100dvh - 8px)', width: 'max-content', maxWidth: 'calc(100vw - 8px)', minWidth: '15rem', overflowY: 'auto', overscrollBehavior: 'contain',
    borderRadius: r.card, outlineStyle: 'none', borderWidth: 1, borderStyle: 'solid', borderColor: c.border, backgroundColor: c.bg, padding: '0.25rem', boxShadow: r.float,
  },
  sep: { marginInline: '0.5rem', marginBlock: '0.25rem', height: 1, backgroundColor: c.border },
  head: { display: 'flex', alignItems: 'center', gap: '0.5rem', paddingInline: '0.5rem', paddingBlock: '0.5rem' },
  who: { minWidth: 0, color: c.fg },
  kind: { flexShrink: 0, color: c.muted },
  tileIc: { width: '1.25rem', height: '1.25rem' },
})

const TYPE: Record<string, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server' }

// Kepala menu: objek apa yang sedang diubah. null = kanvas kosong.
function useTarget(kind: MenuKind): { name: string; type: string; tone?: 'up' | 'down' | 'unknown' } | null {
  const ids = useEditor((s) => s.selectedIds)
  const d = useDataStore((s) => s.data)
  const live = useLiveDevices()
  if (kind === 'empty' || !d) return null
  if (kind === 'multi') return { name: `${ids.length} objek`, type: 'Pilihan' }
  const id = ids[0]!
  if (kind === 'device') {
    const p = d.devices.features.find((f) => f.properties.id === id)?.properties
    if (!p) return null
    const st = effStatus(p, live)
    return { name: p.name, type: TYPE[p.type] ?? 'Perangkat', tone: st === 'none' ? 'unknown' : st }
  }
  if (kind === 'link') {
    const l = d.links.find((x) => x.id === id)
    if (!l) return null
    const nameOf = (v: string) => d.devices.features.find((f) => f.properties.id === v)?.properties.name ?? v
    return { name: `${nameOf(l.a)} – ${nameOf(l.b)}`, type: 'Kabel' }
  }
  if (kind === 'door') return { name: 'Pintu', type: 'Ruangan' }
  return { name: d.rooms.features.find((f) => f.properties.id === id)?.properties.name || 'Tanpa nama', type: 'Ruangan' }
}

// Lantai gedung aktif, atas ke bawah; yang bersebelahan memakai pintasan Alt+PageUp/PageDown
function floorTargets(): FloorTarget[] {
  const { buildingId, level } = useMapStore.getState()
  const b = useDataStore.getState().data?.buildings.find((x) => x.id === buildingId)
  const up = neighborLevel(1), down = neighborLevel(-1)
  return [...(b?.floors ?? [])].sort((x, y) => y.level - x.level).map((f) => ({
    level: f.level, name: f.name.trim(), current: f.level === level,
    kbd: f.level === up ? 'alt+pgup' : f.level === down ? 'alt+pgdn' : undefined,
    run: () => { moveSelectionTo(f.level) },
  }))
}

function useItems(kind: MenuKind) {
  const canUndo = useUndo((s) => s.canUndo)
  const canRedo = useUndo((s) => s.canRedo)
  return menuItems(kind, editorActions(), { undo: canUndo, redo: canRedo }, floorTargets())
}

const openPalette = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))

interface ListProps {
  items: MenuItem[]
  label: string
  /** baris awal yang difokus; -1 = wadah */
  initial: number
  header?: ReactNode
  style: CSSProperties
  openId?: string
  onRun: (a: MenuItem) => void
  onSub: (a: MenuItem, row: HTMLElement, byKey: boolean) => void
  onHover: (a: MenuItem, row: HTMLElement) => void
  /** Escape; di submenu juga panah kiri */
  onBack: () => void
  isSub?: boolean
}

function List({ items, label, initial, header, style, openId, onRun, onSub, onHover, onBack, isSub }: ListProps) {
  const ref = useRef<HTMLDivElement>(null)
  const live = items.flatMap((a, i) => (a.disabled ? [] : [i])) // navigasi panah melewati baris nonaktif
  const [idx, setIdx] = useState(initial)
  const rowAt = (i: number) => ref.current?.querySelectorAll<HTMLElement>('[role=menuitem]')[i]
  useEffect(() => { (idx >= 0 ? rowAt(idx) : ref.current)?.focus() }, [idx])
  const run = (a: MenuItem, byKey: boolean) => { if (a.disabled) return; if (a.items) onSub(a, rowAt(items.indexOf(a))!, byKey); else onRun(a) }
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation() // tombol di menu tidak boleh sampai ke pintasan editor (panah = geser, Delete = hapus)
    if (e.key === 'Escape' || (isSub && e.key === 'ArrowLeft')) { e.preventDefault(); return onBack() }
    if (e.key === 'Tab') return e.preventDefault()
    const n = live.length, k = live.indexOf(idx)
    const to = !n ? null : e.key === 'ArrowDown' ? live[(k + 1) % n] : e.key === 'ArrowUp' ? live[k < 0 ? n - 1 : (k - 1 + n) % n] : e.key === 'Home' ? live[0] : e.key === 'End' ? live[n - 1] : null
    if (to != null) { e.preventDefault(); setIdx(to!) }
    else if (items[idx] && (e.key === 'Enter' || e.key === ' ' || (e.key === 'ArrowRight' && items[idx]!.items))) { e.preventDefault(); run(items[idx]!, true) }
  }
  return (
    <div ref={ref} role="menu" aria-label={label} tabIndex={-1} onKeyDown={onKey} onContextMenu={(e) => e.preventDefault()} {...stylex.props(u.enter, m.list)} style={style}>
      {header}
      {items.map((a, i) => (
        // pointermove bergerak, bukan mouseenter: menu dari keyboard bisa muncul di bawah kursor diam dan mencuri fokus baris
        <div key={a.id} onPointerMove={(e) => { if (!(e.movementX || e.movementY) || a.disabled) return; if (idx !== i) setIdx(i); if (openId !== a.id) onHover(a, rowAt(i)!) }}>
          {(i > 0 ? a.group !== items[i - 1]!.group : !!header) && <div role="separator" {...stylex.props(m.sep)} />}
          <ActionRow role="menuitem" icon={a.icon ?? Blank} label={a.label} kbd={a.kbd} danger={a.danger} disabled={a.disabled} hasSubmenu={!!a.items} expanded={a.items ? openId === a.id : undefined} tabIndex={i === idx ? 0 : -1} onClick={() => run(a, false)} />
        </div>
      ))}
    </div>
  )
}

const fit = (p: number, size: number, max: number, back = size) => Math.max(4, Math.min(p + size > max - 4 ? p - back : p, max - size - 4))

function Menu({ at, kind, onClose }: { at: { x: number; y: number; key?: boolean }; kind: MenuKind; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(at)
  const [sub, setSub] = useState<{ id: string; rect: DOMRect; parentLeft: number; parentRight: number; byKey: boolean } | null>(null)
  const items = useItems(kind)
  const target = useTarget(kind)
  const rows: MenuItem[] = [...items, { id: 'all-actions', label: target ? 'Semua aksi untuk objek ini' : 'Semua aksi', kbd: 'ctrl+k', icon: Search, group: 'footer', run: openPalette }]
  const open = sub && items.find((a) => a.id === sub.id)

  // Balik arah di tepi layar (seperti menu OS), jepit bila tetap tidak muat
  useLayoutEffect(() => {
    const r = ref.current?.firstElementChild?.getBoundingClientRect()
    if (!r) return
    setPos({ x: fit(at.x, r.width, window.innerWidth), y: fit(at.y, r.height, window.innerHeight) })
  }, [at])
  // Submenu di kanan menu; pindah ke kiri bila tidak muat
  useLayoutEffect(() => {
    const el = ref.current?.children[1] as HTMLElement | undefined
    if (!el || !sub) return
    const r = el.getBoundingClientRect()
    el.style.left = `${fit(sub.parentRight + 2, r.width, window.innerWidth, r.width + sub.parentRight - sub.parentLeft + 4)}px`
    el.style.top = `${fit(sub.rect.top - 5, r.height, window.innerHeight, r.height - sub.rect.height - 10)}px`
  }, [sub])
  useEffect(() => {
    const out = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    document.addEventListener('pointerdown', out, true)
    window.addEventListener('blur', onClose)
    window.addEventListener('resize', onClose)
    return () => { document.removeEventListener('pointerdown', out, true); window.removeEventListener('blur', onClose); window.removeEventListener('resize', onClose) }
  }, [onClose])

  const onRun = (a: MenuItem) => { onClose(); a.run() }
  const openSub = (a: MenuItem, row: HTMLElement, byKey: boolean) => {
    const parent = (ref.current!.firstElementChild as HTMLElement).getBoundingClientRect()
    setSub({ id: a.id, rect: row.getBoundingClientRect(), parentLeft: parent.left, parentRight: parent.right, byKey })
  }
  const closeSub = () => {
    const i = rows.findIndex((a) => a.id === sub?.id)
    setSub(null)
    ref.current?.firstElementChild?.querySelectorAll<HTMLElement>('[role=menuitem]')[i]?.focus()
  }

  return (
    <div ref={ref}>
      <List
        items={rows}
        label="Aksi editor"
        // dibuka mouse: fokus di wadah (tanpa cincin di baris pertama); dibuka keyboard: baris pertama
        initial={at.key ? rows.findIndex((a) => !a.disabled) : -1}
        style={{ left: pos.x, top: pos.y }}
        openId={sub?.id}
        onRun={onRun}
        onSub={openSub}
        onHover={(a, row) => (a.items ? openSub(a, row, false) : setSub(null))}
        onBack={onClose}
        header={target && (
          <div {...stylex.props(m.head)}>
            {target.tone && <StatusIcon tone={target.tone} />}
            <span {...stylex.props(m.who, u.truncate, t.body, fw.title)}>{target.name}</span>
            <span {...stylex.props(m.kind, t.caption)}>{target.type}</span>
          </div>
        )}
      />
      {open && <List key={open.id} isSub items={open.items!} label={open.label} initial={sub!.byKey ? open.items!.findIndex((a) => !a.disabled) : -1} style={{ left: sub!.parentRight + 2, top: sub!.rect.top }} onRun={onRun} onSub={() => {}} onHover={() => {}} onBack={closeSub} />}
    </div>
  )
}

const QUICK = ['duplicate', 'copy', 'floor', 'zoom-selection']
const QUICK_LABEL: Record<string, string> = { duplicate: 'Duplikat', copy: 'Salin', floor: 'Pindah lantai', 'zoom-selection': 'Zoom' }

const sheet = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-2'], padding: spacingVars['--spacing-3'] },
  head: { display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-2'] },
  who: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 },
  name: { fontWeight: 'var(--font-weight-title)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: colorVars['--color-text-primary'] },
  type: { fontSize: 'var(--text-caption)', color: colorVars['--color-text-secondary'] },
  quick: { display: 'grid', gridAutoFlow: 'column', gridAutoColumns: '1fr', gap: spacingVars['--spacing-2'] },
  tile: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: spacingVars['--spacing-1'], minHeight: 56, justifyContent: 'center',
    fontSize: 'var(--text-caption)', color: colorVars['--color-text-primary'], backgroundColor: colorVars['--color-background-muted'], borderWidth: 0, borderRadius: radiusVars['--radius-element'],
  },
})

// Ponsel: tahan lama membuka bottom sheet; objek tetap terlihat di atasnya. Submenu membuka di tempat.
function Sheet({ kind, onClose }: { kind: MenuKind; onClose: () => void }) {
  const items = useItems(kind)
  const target = useTarget(kind)
  const [subId, setSubId] = useState<string | null>(null)
  const open = items.find((a) => a.id === subId)
  const press = (a: MenuItem) => { if (a.items) return setSubId(a.id); onClose(); a.run() }
  const quick = open ? [] : QUICK.flatMap((id) => items.find((a) => a.id === id) ?? [])
  const rows = open ? open.items! : items.filter((a) => !quick.includes(a))
  return (
    <BottomSheet isOpen onOpenChange={(v) => !v && onClose()} label="Aksi editor" height="62dvh">
      <div {...stylex.props(sheet.root)}>
        <div {...stylex.props(sheet.head)}>
          {open ? <IconButton label="Kembali" variant="ghost" size="sm" icon={<ChevronLeft aria-hidden="true" size={16} />} onClick={() => setSubId(null)} /> : target?.tone && <StatusIcon tone={target.tone} />}
          <span {...stylex.props(sheet.who)}>
            <span {...stylex.props(sheet.name)}>{open?.label ?? target?.name ?? 'Kanvas'}</span>
            {!open && target && <span {...stylex.props(sheet.type)}>{target.type}{target.tone === 'down' ? ' · Mati' : target.tone === 'up' ? ' · Normal' : ''}</span>}
          </span>
          <IconButton label="Tutup" variant="ghost" size="sm" icon={<X aria-hidden="true" size={16} />} onClick={onClose} />
        </div>
        {quick.length > 0 && (
          <div {...stylex.props(sheet.quick)}>
            {quick.map((a) => {
              const I = a.icon ?? Blank
              return <button key={a.id} type="button" {...stylex.props(sheet.tile)} onClick={() => press(a)}><I aria-hidden="true" {...stylex.props(m.tileIc)} />{QUICK_LABEL[a.id]}</button>
            })}
          </div>
        )}
        <div>
          {rows.map((a, i) => (
            <div key={a.id}>
              {i > 0 && a.group !== rows[i - 1]!.group && <div role="separator" {...stylex.props(m.sep)} />}
              <ActionRow icon={a.icon ?? Blank} label={a.id === 'delete' && target?.tone ? 'Hapus perangkat' : a.label} danger={a.danger} disabled={a.disabled} hasSubmenu={!!a.items} onClick={() => press(a)} />
            </div>
          ))}
        </div>
      </div>
    </BottomSheet>
  )
}

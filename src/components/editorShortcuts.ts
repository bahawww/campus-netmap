import { useEffect } from 'react'
import { redo, undo } from '../collab'
import { editorActions } from '../editorActions'
import { matchKeys } from '../editorKeys'
import { inspActions } from '../inspActions'
import { mods, nudgeStep, useEditor } from '../editorStore'

const PROPS = '[role=region][aria-label=Properti]'
const FIELD = 'input:not([type=hidden]):not([disabled]),textarea:not([disabled]),select:not([disabled])'
const OPEN_POPUP = '[role=listbox],[role=combobox][aria-expanded=true],[aria-haspopup][aria-expanded=true]'
const isMap = (t: EventTarget | null) => t === document.body || (t instanceof HTMLElement && t.classList.contains('maplibregl-canvas'))

/** Lompat fokus peta <-> Properti. Enter di peta dengan pilihan = isian pertama Properti; Esc di Properti = kembali ke peta, pilihan tetap. true = tombol dipakai. */
export function focusHop(e: Pick<KeyboardEvent, 'key' | 'target' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>, hasSel: boolean): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false
  const t = e.target
  if (e.key === 'Escape' && t instanceof Element && t.closest(PROPS) && !t.closest(OPEN_POPUP)) {
    if (t instanceof HTMLElement) t.blur()
    document.querySelector<HTMLElement>('.maplibregl-canvas')?.focus()
    return true
  }
  if (e.key === 'Enter' && hasSel && isMap(t)) {
    const el = document.querySelector(PROPS)?.querySelector<HTMLElement>(FIELD)
    if (!el) return false
    el.focus()
    if (el instanceof HTMLInputElement) el.select()
    return true
  }
  return false
}

/** Klik dua kali objek di kanvas dengan alat Pilih = ganti nama (F2). Pegangan titik/belokan (DOM di atas kanvas) punya klik dua kalinya sendiri. true = dipakai, cegah zoom. */
export function dblRename(tool: string, target: EventTarget | null): boolean {
  // klik pertama memilih perangkat lalu pegangan geser (ui.handle.move/dev, cursor-move) muncul di bawah kursor: klik kedua mengenai pegangan itu
  const moveHandle = target instanceof HTMLElement && target.classList.contains('cursor-move') && !!target.closest('.maplibregl-marker')
  if (tool !== 'select' || !(target instanceof HTMLCanvasElement || moveHandle)) return false
  const rename = inspActions.find((a) => a.id === 'insp-rename')
  if (!rename?.enabled()) return false
  rename.run()
  return true
}

// Pintasan keyboard editor (gaya CAD): dipasang selama panel editor terbuka
export function useEditorShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s0 = useEditor.getState()
      if (!s0.draft.length && focusHop(e, s0.selectedIds.length > 0)) { e.preventDefault(); return }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return
      if (e.target instanceof Element && e.target.closest('[role=menu]')) return // menu klik-kanan menangani tombolnya sendiri
      // Kontrol Astryx (grup segmen, tab, pemilih terbuka) memakai panah/Esc sendiri; kunci ini mencegah tombol itu ikut mengubah editor
      if (e.target instanceof Element && e.target.closest('[role=radiogroup],[role=tablist],[role=listbox],[role=combobox][aria-expanded=true],[aria-haspopup][aria-expanded=true]')) return
      const s = useEditor.getState()
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      const step = nudgeStep(s.grid, e.shiftKey)
      // Ketik ukuran saat menggambar (CAD dynamic input)
      if (!mod && s.draft.length && ['rect', 'brect', 'stair', 'void', 'poly', 'bpoly', 'ruler', 'split'].includes(s.tool)) {
        if (/^[0-9.,xXa]$/.test(e.key) || (e.key === 'Backspace' && s.numInput)) { e.preventDefault(); s.typeKey(e.key); return }
        if (e.key === 'Enter' && s.numInput) { e.preventDefault(); s.commitTyped(); return }
      }
      const bm = s.mode === 'building'
      // Alat, sakelar, dan pintasan huruf lain: dispatch dari registry (src/editorActions.ts, src/editorTools.ts); yang tidak aktif/tidak berlaku di mode ini jatuh ke kasus khusus di bawah
      const hit = editorActions().find((a) => a.keys && (a.when ?? 'both') !== (bm ? 'rooms' : 'building') && matchKeys(e, a.keys) && a.enabled())
      if (hit) { e.preventDefault(); hit.run(); return }
      if (mod && k === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)() }
      else if (mod && k === 'y') { e.preventDefault(); redo() }
      else if (!mod && k === 'r' && s.selectedIds.length) s.rotate(e.shiftKey ? -90 : 90)
      else if (!mod && (e.key === ',' || e.key === '.') && s.selectedIds.length) s.rotate(e.key === '.' ? 15 : -15)
      else if (mod && k === 'c') s.copy()
      else if (mod && k === 'v') { e.preventDefault(); s.paste() }
      else if (mod && k === 'd') { e.preventDefault(); s.duplicate() }
      else if (mod && e.shiftKey && k === 'a') { e.preventDefault(); const m = editorActions().find((x) => x.id === 'select-matching'); if (m?.enabled()) m.run() }
      else if (mod && k === 'a') { e.preventDefault(); s.selectAll() }
      else if (mod && k === 'j') { e.preventDefault(); s.mergeRooms() }
      // Tab diambil alih hanya di kanvas peta dengan pilihan; dari body/panel, atau kanvas tanpa pilihan (Esc dulu), fokus tetap pindah supaya pengguna keyboard tidak terjebak
      else if (e.key === 'Tab' && !mod && !bm && s.selectedIds.length && e.target instanceof HTMLElement && e.target.classList.contains('maplibregl-canvas')) { e.preventDefault(); s.selectNext(e.shiftKey ? -1 : 1) }
      else if (e.key === 'Escape') { if (s.help) s.setHelp(false); else if (s.draft.length) s.cancelDraft(); else if (s.tool !== 'select') s.setTool('select'); else s.select([]) }
      else if (e.key === 'Enter' && (s.tool === 'poly' || s.tool === 'bpoly' || (s.tool === 'stair' && s.draft.length === 1))) s.finishPoly()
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
}

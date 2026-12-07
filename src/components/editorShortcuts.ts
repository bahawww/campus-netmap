import { useEffect } from 'react'
import { redo, undo } from '../collab'
import { editorActions } from '../editorActions'
import { matchKeys } from '../editorKeys'
import { mods, nudgeStep, useEditor } from '../editorStore'
import { togglePlanHidden } from '../planActions'
import type { DeviceType } from '../types'

// Pintasan keyboard editor (gaya CAD): dipasang selama panel editor terbuka
export function useEditorShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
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
      if (e.key === 'F3') { e.preventDefault(); s.toggleSnap(); return }
      if (e.key === 'F8') { e.preventDefault(); s.toggleOrtho(); return }
      // Aksi registry dengan keys didahulukan; yang tidak aktif jatuh ke pintasan tetap di bawah
      const hit = editorActions().find((a) => a.keys && matchKeys(e, a.keys) && a.enabled())
      if (hit) { e.preventDefault(); hit.run(); return }
      if (!mod && !e.altKey) {
        const dev: Record<string, DeviceType> = { '1': 'router', '2': 'switch', '3': 'ap', '4': 'server' }
        if (k === 'v') { s.setTool('select'); return }
        if (k === 'b') { s.setTool(bm ? 'brect' : 'rect'); return }
        if (k === 'p') { s.setTool(bm ? 'bpoly' : 'poly'); return }
        if (k === 'm') { s.setTool('ruler'); return }
        if (!bm && k === 'd') { s.setTool('door'); return }
        if (!bm && k === 'o') { s.setTool('void'); return }
        if (!bm && k === 't') { if (s.tool === 'stair') s.setStairKind(s.stairKind === 'straight' ? 'landing' : s.stairKind === 'landing' ? 'u' : 'straight'); else s.setTool('stair'); return } // T lagi = ganti bentuk
        if (!bm && k === 's') { const ids = s.selectedIds; s.setTool('split'); s.select(ids); return } // pilihan dibawa: hanya ruangan itu yang dipotong
        if (k === 'u') { togglePlanHidden(); return }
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
      else if (mod && e.shiftKey && k === 'a') { e.preventDefault(); const m = editorActions().find((x) => x.id === 'select-matching'); if (m?.enabled()) m.run() }
      else if (mod && k === 'a') { e.preventDefault(); s.selectAll() }
      else if (mod && k === 'j') { e.preventDefault(); s.mergeRooms() }
      // Tab hanya diambil alih saat fokus di peta/halaman; di panel tetap pindah fokus seperti biasa
      else if (e.key === 'Tab' && !mod && !bm && (e.target === document.body || (e.target instanceof HTMLElement && e.target.classList.contains('maplibregl-canvas')))) { e.preventDefault(); s.selectNext(e.shiftKey ? -1 : 1) }
      else if (e.key === 'Escape') { if (s.help) s.setHelp(false); else if (s.draft.length) s.cancelDraft(); else if (s.tool !== 'select') s.setTool('select'); else s.select([]) }
      else if (e.key === 'Enter' && (s.tool === 'poly' || s.tool === 'bpoly')) s.finishPoly()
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

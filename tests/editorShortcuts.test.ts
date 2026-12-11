// @vitest-environment happy-dom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
vi.mock('../src/planActions', () => ({ togglePlanHidden: vi.fn() }))
const { useEditorShortcuts } = await import('../src/components/editorShortcuts')
const { useEditor } = await import('../src/editorStore')
const { togglePlanHidden } = await import('../src/planActions')
const toggle = vi.mocked(togglePlanHidden)

// Rantai if pintasan huruf lama (sebelum dispatch registry), disalin apa adanya sebagai acuan perilaku
function legacy(e: KeyboardEvent) {
  const s = useEditor.getState()
  const mod = e.ctrlKey || e.metaKey
  const k = e.key.toLowerCase()
  const bm = s.mode === 'building'
  if (e.key === 'F3') { s.toggleSnap(); return }
  if (e.key === 'F8') { s.toggleOrtho(); return }
  if (!mod && !e.altKey) {
    const dev = { '1': 'router', '2': 'switch', '3': 'ap', '4': 'server' } as const
    if (k === 'v') { s.setTool('select'); return }
    if (k === 'b') { s.setTool(bm ? 'brect' : 'rect'); return }
    if (k === 'p') { s.setTool(bm ? 'bpoly' : 'poly'); return }
    if (k === 'm') { s.setTool('ruler'); return }
    if (!bm && k === 'd') { s.setTool('door'); return }
    if (!bm && k === 'o') { s.setTool('void'); return }
    if (!bm && k === 't') { if (s.tool === 'stair') s.setStairKind(s.stairKind === 'auto' ? 'straight' : s.stairKind === 'straight' ? 'landing' : s.stairKind === 'landing' ? 'u' : 'auto'); else s.setTool('stair'); return }
    if (!bm && k === 's') { const ids = s.selectedIds; s.setTool('split'); s.select(ids); return }
    if (k === 'u') { toggle(); return }
    if (k === 'x') { s.toggleFocus(); return }
    if (k === 'f') { s.requestFit(); return }
    if (k === 'l') { s.toggleLock(); return }
    if (k === 'q' && !e.shiftKey) { s.toggleToolLock(); return } // dulu aksi registry: Shift tidak cocok
    if (e.key === '?') { s.setHelp(!s.help); return }
    if (!bm && k === 'k') { s.setTool('link'); return }
    if (!bm && dev[k as keyof typeof dev]) { s.setTool('device', dev[k as keyof typeof dev]); return }
  }
}

const snap = () => {
  const s = useEditor.getState()
  return { tool: s.tool, deviceType: s.deviceType, stairKind: s.stairKind, focus: s.focus, help: s.help, toolLock: s.toolLock, fit: s.fit, sel: s.selectedIds, snapOn: s.snapOn, ortho: s.ortho, mode: s.mode, grid: s.grid, toggled: toggle.mock.calls.length }
}
const reset = (init: Record<string, unknown>) => {
  useEditor.setState({ editing: true, tool: 'select', mode: 'rooms', selectedIds: ['r1'], focus: false, help: false, toolLock: false, snapOn: true, ortho: false, grid: 0, gridAuto: false, stairKind: 'straight', deviceType: 'router', fit: 0, draft: [], numInput: '', ...init })
  toggle.mockClear()
}
const press = (key: string, init: KeyboardEventInit = {}) => {
  const code = /^\d$/.test(key) ? `Digit${key}` : /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key
  const e = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, ...init })
  window.dispatchEvent(e)
  return e
}

const KEYS = ['v', 'b', 'p', 'm', 'd', 'o', 't', 's', 'u', 'x', 'f', 'l', 'k', 'q', '1', '2', '3', '4', '?', 'F3', 'F8']
const STARTS: Record<string, unknown>[] = [
  {}, { tool: 'stair' }, { tool: 'stair', stairKind: 'landing' }, { tool: 'stair', stairKind: 'u' }, { tool: 'device', deviceType: 'ap' }, { selectedIds: [] }, { help: true }, { focus: true }, { toolLock: true },
]

beforeEach(() => { renderHook(() => useEditorShortcuts()) })
afterEach(() => { cleanup(); useEditor.setState({ editing: false, tool: 'select', mode: 'rooms', draft: [] }) })

describe('dispatcher registry = rantai pintasan lama', () => {
  for (const mode of ['rooms', 'building'] as const) {
    for (const shift of [false, true]) {
      it(`semua pintasan lama, mode ${mode}${shift ? ' + Shift' : ''}`, () => {
        for (const start of STARTS) for (const key of KEYS) {
          const init = { mode, ...start }
          const ev = { shiftKey: shift }
          const k = shift && key.length === 1 && /[a-z]/.test(key) ? key.toUpperCase() : key
          if (shift && /^\d$/.test(key)) continue // Shift+angka = simbol, bukan pintasan
          reset(init); legacy(new KeyboardEvent('keydown', { key: k, ...ev })); const want = snap()
          reset(init); press(k, ev); const got = snap()
          expect(got, `${k} start=${JSON.stringify(start)}`).toEqual(want)
        }
      })
    }
  }
  it('pin isu: pintasan baru I', () => {
    reset({}); press('i')
    expect(useEditor.getState().tool).toBe('pin')
  })
  it('tanpa mode edit, pintasan tidak berbuat apa-apa', () => {
    reset({ editing: false }); press('v'); press('b')
    expect(useEditor.getState().tool).toBe('select')
  })
  it('pengubah Ctrl/Alt tidak memicu alat', () => {
    reset({}); press('b', { ctrlKey: true }); press('b', { altKey: true })
    expect(useEditor.getState().tool).toBe('select')
  })
  it('ketik ukuran saat menggambar: x dan a tetap masuk ke ukuran, bukan mode fokus', () => {
    reset({ tool: 'rect', draft: [[0, 0]] }); press('5'); press('x'); press('3')
    expect(useEditor.getState().numInput).toBe('5x3')
    expect(useEditor.getState().focus).toBe(false)
  })
})

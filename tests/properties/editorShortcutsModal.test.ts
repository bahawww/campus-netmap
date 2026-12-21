/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from '../helpers/jestCompat'
import { cleanup, renderHook } from '@testing-library/react'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
jest.mock('../../src/editorActions', () => {
  const { toolActions } = jest.requireActual('../../src/editorTools')
  return { editorActions: () => toolActions }
})

const { useEditorShortcuts } = require('../../src/components/editorShortcuts')
const { useEditor } = require('../../src/editorStore')

const origActions = {
  rotate: useEditor.getState().rotate,
  nudge: useEditor.getState().nudge,
  copy: useEditor.getState().copy,
}

const press = (target: EventTarget, key: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(e)
  return e
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  useEditor.setState({
    ...origActions,
    editing: true,
    focus: false,
    tool: 'select',
    mode: 'rooms',
    shape: 'building',
    selectedIds: [],
    draft: [],
    numInput: '',
    help: false,
  })
})

describe('editorShortcuts mode, modifier, and modal guards', () => {
  it('allows R, Shift+R, comma, period, and Arrow keys in building mode without selectedIds', () => {
    const rotate = jest.fn()
    const nudge = jest.fn()
    useEditor.setState({ editing: true, mode: 'building', shape: 'floor', selectedIds: [], rotate, nudge })
    renderHook(() => useEditorShortcuts())

    press(document.body, 'r')
    press(document.body, 'R', { shiftKey: true })
    press(document.body, ',')
    press(document.body, '.')
    expect(rotate.mock.calls).toEqual([[90], [-90], [-15], [15]])

    const left = press(document.body, 'ArrowLeft')
    expect(left.defaultPrevented).toBe(true)
    press(document.body, 'ArrowRight')
    press(document.body, 'ArrowUp')
    press(document.body, 'ArrowDown')
    expect(nudge).toHaveBeenCalledTimes(4)
  })

  it('ignores Alt+ArrowLeft and Ctrl+Shift+C while keeping Ctrl+C working', () => {
    const nudge = jest.fn()
    const copy = jest.fn()
    useEditor.setState({ editing: true, mode: 'rooms', selectedIds: ['r1'], nudge, copy })
    renderHook(() => useEditorShortcuts())

    const altLeft = press(document.body, 'ArrowLeft', { altKey: true })
    expect(altLeft.defaultPrevented).toBe(false)
    expect(nudge).not.toHaveBeenCalled()

    press(document.body, 'c', { ctrlKey: true, shiftKey: true })
    expect(copy).not.toHaveBeenCalled()

    press(document.body, 'c', { ctrlKey: true })
    expect(copy).toHaveBeenCalledTimes(1)
  })

  it('blocks shortcuts inside contentEditable and Radix dialog/alertdialog', () => {
    const rotate = jest.fn()
    const nudge = jest.fn()
    useEditor.setState({ editing: true, mode: 'rooms', selectedIds: ['r1'], tool: 'rect', draft: [], rotate, nudge })
    renderHook(() => useEditorShortcuts())

    document.body.innerHTML = '<div contenteditable="true"><span id="ce">edit</span></div>'
    const ce = document.getElementById('ce')!
    expect(press(ce, 'r').defaultPrevented).toBe(false)
    expect(press(ce, 'ArrowLeft').defaultPrevented).toBe(false)
    expect(rotate).not.toHaveBeenCalled()
    expect(nudge).not.toHaveBeenCalled()

    document.body.innerHTML = '<div role="dialog"><button id="dlg">OK</button></div>'
    const dlg = document.getElementById('dlg')!
    expect(press(dlg, 'r').defaultPrevented).toBe(false)
    expect(press(dlg, 'ArrowLeft').defaultPrevented).toBe(false)
    expect(press(dlg, 'Escape').defaultPrevented).toBe(false)
    expect(rotate).not.toHaveBeenCalled()
    expect(nudge).not.toHaveBeenCalled()

    document.body.innerHTML = '<div role="alertdialog" data-state="open"><button id="adlg">Hapus</button></div>'
    const adlg = document.getElementById('adlg')!
    expect(press(adlg, 'r').defaultPrevented).toBe(false)
    expect(press(document.body, 'ArrowLeft').defaultPrevented).toBe(false)
    expect(rotate).not.toHaveBeenCalled()
    expect(nudge).not.toHaveBeenCalled()
  })

  it('accepts uppercase A in numeric dynamic input during draft', () => {
    useEditor.setState({ editing: true, tool: 'poly', draft: [[0, 0]], numInput: '' })
    renderHook(() => useEditorShortcuts())

    press(document.body, '4')
    const evA = press(document.body, 'A', { shiftKey: true })
    press(document.body, '9')
    press(document.body, '0')
    expect(evA.defaultPrevented).toBe(true)
    expect(useEditor.getState().numInput).toBe('4a90')
  })
})

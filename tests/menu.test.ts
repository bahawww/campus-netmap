import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Penggerak hook ringan untuk menguji interaksi nyata Menu di lingkungan Node (tanpa jsdom).
type HookSlot =
  | { kind: 'state'; value: unknown }
  | { kind: 'ref'; ref: { current: unknown } }
  | { kind: 'effect'; deps: unknown[] | undefined; cleanup?: () => void }

let slots: HookSlot[] = []
let idx = 0
let pendingEffects: Array<{ slotIdx: number; fn: () => void | (() => void) }> = []

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useState: <T,>(init: T | (() => T)) => {
      const i = idx++
      if (!slots[i]) {
        slots[i] = { kind: 'state', value: typeof init === 'function' ? (init as () => T)() : init }
      }
      const slot = slots[i] as Extract<HookSlot, { kind: 'state' }>
      const setState = (next: T | ((prev: T) => T)) => {
        slot.value = typeof next === 'function' ? (next as (prev: T) => T)(slot.value as T) : next
      }
      return [slot.value as T, setState] as const
    },
    useRef: <T,>(init: T) => {
      const i = idx++
      if (!slots[i]) slots[i] = { kind: 'ref', ref: { current: init } }
      return (slots[i] as Extract<HookSlot, { kind: 'ref' }>).ref as { current: T }
    },
    useEffect: (fn: () => void | (() => void), deps?: unknown[]) => {
      const i = idx++
      const prev = slots[i] as Extract<HookSlot, { kind: 'effect' }> | undefined
      const changed = !prev || !deps || !prev.deps || deps.length !== prev.deps.length || deps.some((d, j) => !Object.is(d, prev.deps![j]))
      if (changed) {
        slots[i] = { kind: 'effect', deps, cleanup: prev?.cleanup }
        pendingEffects.push({ slotIdx: i, fn })
      }
    },
  }
})

const { Menu, MenuItem } = await import('../src/components/ui/Menu')
type MenuProps = import('../src/components/ui/Menu').MenuProps

type AnyEl = ReactElement<Record<string, unknown>>

function walk(node: ReactNode, out: AnyEl[] = []): AnyEl[] {
  if (!node) return out
  if (Array.isArray(node)) {
    for (const n of node) walk(n, out)
  } else if (isValidElement(node)) {
    const el = node as AnyEl
    out.push(el)
    if (typeof el.type === 'function') {
      walk((el.type as (p: Record<string, unknown>) => ReactNode)(el.props), out)
    } else if (el.props.children) {
      walk(el.props.children as ReactNode, out)
    }
  }
  return out
}

interface FakeItem {
  label: string
  disabled: boolean
  offsetParent: object | null
  focus: ReturnType<typeof vi.fn>
  getAttribute: (name: string) => string | null
}

function setupMockDocument() {
  const listeners = new Map<string, Set<(e: unknown) => void>>()
  let dialogOpen = false
  let activeElement: unknown = null

  const doc = {
    get activeElement() { return activeElement },
    set activeElement(v: unknown) { activeElement = v },
    querySelector: (sel: string) => (sel === 'dialog[open]' && dialogOpen ? {} : null),
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(fn)
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      listeners.get(type)?.delete(fn)
    },
  }

  vi.stubGlobal('document', doc)

  return {
    doc,
    setDialogOpen: (v: boolean) => { dialogOpen = v },
    dispatch(type: string, event: Record<string, unknown>) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(event)
    },
  }
}

function mountMenu(props: MenuProps, itemNodes: FakeItem[] = []) {
  slots = []
  const triggerFocus = vi.fn()
  const insideNode = { id: 'inside' }
  const outsideNode = { id: 'outside' }

  const attachRefs = (els: AnyEl[]) => {
    for (const el of els) {
      const ref = el.props.ref as { current: unknown } | undefined
      if (!ref || typeof ref !== 'object' || !('current' in ref)) continue
      if (el.props['aria-haspopup'] === 'menu') {
        ref.current = { focus: triggerFocus }
      } else if (el.props.role === 'menu') {
        ref.current = {
          querySelectorAll: () => itemNodes,
        }
      } else {
        ref.current = {
          contains: (target: unknown) => target === insideNode,
        }
      }
    }
  }

  const render = () => {
    idx = 0
    pendingEffects = []
    const tree = Menu(props)
    const els = walk(tree)
    attachRefs(els)
    for (const eff of pendingEffects) {
      const slot = slots[eff.slotIdx] as Extract<HookSlot, { kind: 'effect' }>
      slot.cleanup?.()
      const c = eff.fn()
      slot.cleanup = typeof c === 'function' ? c : undefined
    }
    return els
  }

  let els = render()
  const trigger = () => els.find((e) => e.props['aria-haspopup'] === 'menu')
  const menu = () => els.find((e) => e.props.role === 'menu')
  const items = () => els.filter((e) => e.type === 'button' && typeof e.props.role === 'string' && e.props.role.startsWith('menuitem'))

  return {
    get els() { return els },
    trigger,
    menu,
    items,
    triggerFocus,
    insideNode,
    outsideNode,
    rerender() { els = render() },
    clickTrigger() {
      ;(trigger()!.props.onClick as () => void)()
      els = render()
    },
    pressMenuKey(key: string) {
      const preventDefault = vi.fn()
      ;(menu()!.props.onKeyDown as (e: unknown) => void)({ key, preventDefault })
      return { preventDefault }
    },
    unmount() {
      for (const s of slots) {
        if (s.kind === 'effect') s.cleanup?.()
      }
      slots = []
    },
  }
}

describe('Menu perilaku keyboard & popover', () => {
  beforeEach(() => {
    slots = []
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('membuka dan menutup lewat trigger, Esc menutup + mengembalikan fokus, klik luar menutup tanpa memaksa fokus', () => {
    const env = setupMockDocument()
    const h = mountMenu({
      label: 'Aksi peta',
      trigger: '...',
      children: (close) => createElement(MenuItem, { onClick: () => close() }, 'Item 1'),
    })

    expect(h.trigger()?.props['aria-expanded']).toBe(false)
    expect(h.menu()).toBeUndefined()

    // Buka menu
    h.clickTrigger()
    expect(h.trigger()?.props['aria-expanded']).toBe(true)
    expect(h.menu()?.props['aria-label']).toBe('Aksi peta')

    // Esc saat dialog modal terbuka: diabaikan
    env.setDialogOpen(true)
    const escBlocked = { key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() }
    env.dispatch('keydown', escBlocked)
    h.rerender()
    expect(h.menu()).toBeDefined()
    expect(escBlocked.preventDefault).not.toHaveBeenCalled()

    // Esc normal: tutup dan fokus balik ke trigger
    env.setDialogOpen(false)
    const esc = { key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() }
    env.dispatch('keydown', esc)
    h.rerender()
    expect(esc.preventDefault).toHaveBeenCalledTimes(1)
    expect(esc.stopPropagation).toHaveBeenCalledTimes(1)
    expect(h.menu()).toBeUndefined()
    expect(h.triggerFocus).toHaveBeenCalledTimes(1)

    // Buka lagi, klik di dalam tidak menutup, klik di luar menutup tanpa fokus balik
    h.clickTrigger()
    env.dispatch('mousedown', { target: h.insideNode })
    h.rerender()
    expect(h.menu()).toBeDefined()

    env.dispatch('mousedown', { target: h.outsideNode })
    h.rerender()
    expect(h.menu()).toBeUndefined()
    expect(h.triggerFocus).toHaveBeenCalledTimes(1)
    h.unmount()
  })

  it('ArrowDown, ArrowUp, Home, dan End berpindah antar item aktif sambil melewati item tersembunyi dan nonaktif', () => {
    const env = setupMockDocument()
    const makeItem = (label: string, opts: { disabled?: boolean; hidden?: boolean } = {}): FakeItem => {
      const item: FakeItem = {
        label,
        disabled: !!opts.disabled,
        offsetParent: opts.hidden ? null : {},
        focus: vi.fn(() => { env.doc.activeElement = item }),
        getAttribute: () => null,
      }
      return item
    }

    const hiddenItem = makeItem('Tersembunyi', { hidden: true })
    const first = makeItem('Pertama')
    const disabledItem = makeItem('Nonaktif', { disabled: true })
    const second = makeItem('Kedua')
    const third = makeItem('Ketiga')

    const h = mountMenu(
      {
        label: 'Aksi',
        trigger: '...',
        children: [
          createElement(MenuItem, { key: 'h' }, 'Tersembunyi'),
          createElement(MenuItem, { key: '1' }, 'Pertama'),
          createElement(MenuItem, { key: 'd', disabled: true }, 'Nonaktif'),
          createElement(MenuItem, { key: '2' }, 'Kedua'),
          createElement(MenuItem, { key: '3' }, 'Ketiga'),
        ],
      },
      [hiddenItem, first, disabledItem, second, third],
    )

    h.clickTrigger()

    // ArrowDown dari luar item -> item aktif pertama
    expect(h.pressMenuKey('ArrowDown').preventDefault).toHaveBeenCalledTimes(1)
    expect(env.doc.activeElement).toBe(first)

    // ArrowDown -> lewati disabledItem, pindah ke second
    h.pressMenuKey('ArrowDown')
    expect(env.doc.activeElement).toBe(second)

    // End -> pindah ke third
    h.pressMenuKey('End')
    expect(env.doc.activeElement).toBe(third)

    // ArrowDown di ujung -> melingkar ke first
    h.pressMenuKey('ArrowDown')
    expect(env.doc.activeElement).toBe(first)

    // ArrowUp di awal -> melingkar ke third
    h.pressMenuKey('ArrowUp')
    expect(env.doc.activeElement).toBe(third)

    // Home -> kembali ke first
    h.pressMenuKey('Home')
    expect(env.doc.activeElement).toBe(first)

    expect(hiddenItem.focus).not.toHaveBeenCalled()
    expect(disabledItem.focus).not.toHaveBeenCalled()
    h.unmount()
  })

  it('render-prop close() mengembalikan fokus secara bawaan dan close(false) tidak mencuri fokus', () => {
    setupMockDocument()
    let closeFn: ((restoreFocus?: boolean) => void) | undefined
    const h = mountMenu({
      label: 'Opsi',
      trigger: '...',
      children: (close) => {
        closeFn = close
        return [
          createElement(MenuItem, { key: 'a', role: 'menuitemcheckbox', checked: true, onClick: () => close() }, 'Aktifkan'),
          createElement(MenuItem, { key: 'b', onClick: () => close(false) }, 'Buka konfirmasi'),
        ]
      },
    })

    h.clickTrigger()
    expect(h.items()[0]?.props['aria-checked']).toBe(true)
    expect(h.items()[1]?.props['aria-checked']).toBeUndefined()

    closeFn!(false)
    h.rerender()
    expect(h.menu()).toBeUndefined()
    expect(h.triggerFocus).not.toHaveBeenCalled()

    h.clickTrigger()
    closeFn!()
    h.rerender()
    expect(h.menu()).toBeUndefined()
    expect(h.triggerFocus).toHaveBeenCalledTimes(1)
    h.unmount()
  })
})

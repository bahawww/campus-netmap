import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Penggerak hook ringan untuk menguji interaksi nyata InlineConfirm di lingkungan Node (tanpa jsdom).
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

const { InlineConfirm } = await import('../src/components/ui/InlineConfirm')
type InlineConfirmProps = import('../src/components/ui/InlineConfirm').InlineConfirmProps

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

function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf((node as AnyEl).props.children as ReactNode)
  return ''
}

function mount(initialProps: InlineConfirmProps) {
  slots = []
  let props = initialProps
  let tree: ReactNode = null
  const focusMap = new Map<string, ReturnType<typeof vi.fn>>()

  const attachRefs = (els: AnyEl[]) => {
    for (const el of els) {
      const ref = el.props.ref as { current: unknown } | undefined
      if (ref && typeof ref === 'object' && 'current' in ref) {
        const label = textOf(el.props.children as ReactNode) || String(el.props['aria-label'] ?? 'btn')
        let focus = focusMap.get(label)
        if (!focus) {
          focus = vi.fn()
          focusMap.set(label, focus)
        }
        ref.current = { focus }
      }
    }
  }

  const render = (nextProps?: InlineConfirmProps) => {
    if (nextProps) props = nextProps
    idx = 0
    pendingEffects = []
    tree = InlineConfirm(props)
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

  const unmount = () => {
    for (const s of slots) {
      if (s.kind === 'effect') s.cleanup?.()
    }
    slots = []
  }

  let els = render()
  const buttons = () => els.filter((e) => e.type === 'button')
  const findBtn = (label: string) => buttons().find((b) => textOf(b.props.children as ReactNode) === label || b.props['aria-label'] === label)

  return {
    get tree() { return tree },
    get els() { return els },
    rerender(nextProps?: InlineConfirmProps) { els = render(nextProps) },
    findBtn,
    focusOf(label: string) { return focusMap.get(label) },
    click(label: string, event?: Record<string, unknown>) {
      const btn = findBtn(label)
      expect(btn, `tombol "${label}" harus ada`).toBeDefined()
      ;(btn!.props.onClick as (e: Record<string, unknown>) => void)(event ?? { stopPropagation: vi.fn() })
      els = render()
    },
    unmount,
  }
}

describe('InlineConfirm perilaku interaktif', () => {
  beforeEach(() => {
    slots = []
  })

  it('klik pertama menampilkan pertanyaan + body + tombol aksi & Batal, fokus pindah ke Batal; Batal mengembalikan ke awal', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    const h = mount({
      label: 'Hapus denah',
      question: 'Hapus denah latar Lantai 1?',
      body: 'Ruangan tidak ikut terhapus.',
      confirmText: 'Hapus',
      danger: true,
      onConfirm,
      onCancel,
    })

    // Keadaan awal: hanya tombol pemicu
    expect(h.findBtn('Hapus denah')).toBeDefined()
    expect(textOf(h.tree)).not.toContain('Hapus denah latar Lantai 1?')

    // Klik pertama -> pertanyaan inline muncul, fokus ke Batal
    h.click('Hapus denah')
    expect(textOf(h.tree)).toContain('Hapus denah latar Lantai 1?')
    expect(textOf(h.tree)).toContain('Ruangan tidak ikut terhapus.')
    expect(h.els.some((e) => e.props['aria-live'] === 'polite')).toBe(true)
    expect(h.findBtn('Hapus')).toBeDefined()
    expect(h.findBtn('Batal')).toBeDefined()
    expect(h.focusOf('Batal')).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()

    // Klik Batal -> kembali ke pemicu, fokus balik ke pemicu, onConfirm tidak dipanggil
    h.click('Batal')
    expect(h.findBtn('Hapus denah')).toBeDefined()
    expect(textOf(h.tree)).not.toContain('Hapus denah latar Lantai 1?')
    expect(h.focusOf('Hapus denah')).toHaveBeenCalledTimes(1)
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
    h.unmount()
  })

  it('konfirmasi memanggil onConfirm tepat sekali lalu menutup konfirmasi', () => {
    const onConfirm = vi.fn()
    const h = mount({
      label: 'Hapus gedung',
      question: 'Hapus gedung A?',
      confirmText: 'Hapus',
      danger: true,
      onConfirm,
    })

    h.click('Hapus gedung')
    h.click('Hapus')
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(h.findBtn('Hapus gedung')).toBeDefined()
    expect(h.findBtn('Batal')).toBeUndefined()
    h.unmount()
  })

  it('tombol Escape membatalkan konfirmasi tanpa memanggil onConfirm', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    const h = mount({
      label: 'Kembalikan',
      question: 'Kembalikan data?',
      confirmText: 'Kembalikan',
      danger: true,
      onConfirm,
      onCancel,
    })

    h.click('Kembalikan')
    const box = h.els.find((e) => e.props.role === 'group')
    expect(box).toBeDefined()
    const preventDefault = vi.fn()
    const stopPropagation = vi.fn()
    const nativeStop = vi.fn()
    ;(box!.props.onKeyDown as (e: unknown) => void)({
      key: 'Escape',
      preventDefault,
      stopPropagation,
      nativeEvent: { stopPropagation: nativeStop },
    })
    h.rerender()

    expect(preventDefault).toHaveBeenCalledTimes(1)
    expect(stopPropagation).toHaveBeenCalledTimes(1)
    expect(nativeStop).toHaveBeenCalledTimes(1)
    expect(h.findBtn('Kembalikan')).toBeDefined()
    expect(h.findBtn('Batal')).toBeUndefined()
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
    h.unmount()
  })

  it('tidak otomatis mengonfirmasi saat blur/klik di luar dan menghormati disabled serta stopPropagation', () => {
    const onConfirm = vi.fn()
    const h = mount({
      label: 'Hapus lantai',
      question: 'Hapus Lantai 2?',
      confirmText: 'Hapus',
      danger: true,
      stopPropagation: true,
      onConfirm,
    })

    const stop = vi.fn()
    h.click('Hapus lantai', { stopPropagation: stop })
    expect(stop).toHaveBeenCalledTimes(1)

    const box = h.els.find((e) => e.props.role === 'group')
    expect(box?.props.onBlur).toBeUndefined()
    const boxStop = vi.fn()
    ;(box!.props.onClick as (e: { stopPropagation: () => void }) => void)({ stopPropagation: boxStop })
    expect(boxStop).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()

    // Saat disabled berubah true, konfirmasi tidak tampil
    h.rerender({
      label: 'Hapus lantai',
      question: 'Hapus Lantai 2?',
      confirmText: 'Hapus',
      danger: true,
      disabled: true,
      onConfirm,
    })
    expect(h.findBtn('Batal')).toBeUndefined()
    expect(onConfirm).not.toHaveBeenCalled()
    h.unmount()
  })

  it('mode terkontrol (open / onOpenChange) bekerja tanpa tombol pemicu sendiri', () => {
    const onConfirm = vi.fn()
    const onOpenChange = vi.fn()
    const h = mount({
      open: false,
      onOpenChange,
      question: 'Ganti semua data peta?',
      body: 'Seluruh data peta diganti.',
      confirmText: 'Ganti',
      danger: true,
      onConfirm,
    })
    expect(h.tree).toBeNull()

    h.rerender({
      open: true,
      onOpenChange,
      question: 'Ganti semua data peta?',
      body: 'Seluruh data peta diganti.',
      confirmText: 'Ganti',
      danger: true,
      onConfirm,
    })
    expect(textOf(h.tree)).toContain('Ganti semua data peta?')
    h.click('Ganti')
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
    h.unmount()
  })
})

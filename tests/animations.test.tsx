/** @jest-environment @happy-dom/jest-environment */
import './ui/setup'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { useEffect, useRef, useState } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { press } from './ui/press'
import {
  Button, Card, CommandPalette, DropdownMenu, FilterChip, LayerProvider, Popover,
  SegmentedControl, SegmentedControlItem, Selector, Skeleton, Switch, Tab, TabList,
  TextInput, Tooltip, useToast,
} from '../src/ui'
import { ConfirmAction } from '../src/components/ConfirmAction'
import { DataState } from '../src/components/DataState'
import { startTabGlide } from '../src/components/Glide'
import { startSkeletonHandoff, useSkeletonHandoff } from '../src/components/SkeletonHandoff'
import { DashCard } from '../src/screens/dashUi'
import { Popup } from '../src/ui/popup'
import { BottomNav, SubSwitch } from '../src/shell/BottomNav'
import { SideNav, SideNavItem } from '../src/shell/frame'
import { createSpring1D, createSpring2D } from '../src/formwork/spring'
import { easings, springEasings } from '../src/formwork/motionTokens'
import { currentTransition, isTransitioning, navigate, registerNextRouter, syncFromNext, useRoute, watchTransitions } from '../src/router'

const origMatchMedia = window.matchMedia
const origRaf = window.requestAnimationFrame
const origCancelRaf = window.cancelAnimationFrame
const origAnimate = HTMLElement.prototype.animate
const origPerfNow = performance.now.bind(performance)

function mockMatchMedia(opts: { fine?: boolean; reduced?: boolean } = {}) {
  const { fine = true, reduced = false } = opts
  window.matchMedia = ((query: string) => ({
    matches: query.includes('prefers-reduced-motion')
      ? reduced
      : query.includes('pointer: fine') || query.includes('hover: hover')
        ? fine
        : false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia
}

function createFakeClock() {
  let now = 0
  let nextId = 1
  const queue = new Map<number, FrameRequestCallback>()
  performance.now = () => now
  window.requestAnimationFrame = (cb: FrameRequestCallback) => {
    const id = nextId++
    queue.set(id, cb)
    return id
  }
  window.cancelAnimationFrame = (id: number) => {
    queue.delete(id)
  }
  const step = (ms = 16) => {
    now += ms
    const batch = [...queue.values()]
    queue.clear()
    for (const cb of batch) cb(now)
  }
  const flush = (frames = 120, dt = 16) => {
    for (let i = 0; i < frames && queue.size > 0; i++) step(dt)
  }
  return { step, flush, pending: () => queue.size, setNow: (ms: number) => { now = ms } }
}

function mockAnimate() {
  const calls: { el: Element; keyframes: Keyframe[] | PropertyIndexedKeyframes | null; options?: number | KeyframeAnimationOptions }[] = []
  HTMLElement.prototype.animate = function (keyframes, options) {
    calls.push({ el: this, keyframes, options })
    const listeners = new Map<string, (() => void)[]>()
    return {
      cancel: jest.fn(),
      finish: jest.fn(),
      addEventListener: (type: string, fn: () => void) => {
        const list = listeners.get(type) ?? []
        list.push(fn)
        listeners.set(type, list)
      },
      removeEventListener: jest.fn(),
    } as unknown as Animation
  }
  return calls
}

// Transisi layar tiruan yang dikendalikan tes: show() = potret baru tampil, finish() = selesai
function fakeTransition(types: string[] = []) {
  const p = () => { let done = () => {}; const promise = new Promise<void>((r) => { done = r }); return { promise, done } }
  const ready = p(), finished = p()
  const skipTransition = jest.fn(() => finished.done())
  const doc = document as Document & { startViewTransition?: unknown }
  Object.defineProperty(doc, 'startViewTransition', { configurable: true, writable: true, value: () => ({ ready: ready.promise, finished: finished.promise, skipTransition }) })
  watchTransitions(doc as Parameters<typeof watchTransitions>[0])
  ;(doc.startViewTransition as (o: object) => void)({ update: () => {}, types })
  const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve() }
  return {
    skipTransition,
    show: async () => { ready.done(); await flush() },
    finish: async () => { ready.done(); finished.done(); await flush(); Reflect.deleteProperty(doc, 'startViewTransition') },
  }
}

function mockRect(el: Element, rect: Partial<DOMRect>) {
  el.getBoundingClientRect = () => ({
    x: rect.left ?? 0,
    y: rect.top ?? 0,
    left: rect.left ?? 0,
    top: rect.top ?? 0,
    right: rect.right ?? ((rect.left ?? 0) + (rect.width ?? 100)),
    bottom: rect.bottom ?? ((rect.top ?? 0) + (rect.height ?? 40)),
    width: rect.width ?? 100,
    height: rect.height ?? 40,
    toJSON: () => ({}),
  })
}

beforeEach(() => {
  mockMatchMedia({ fine: true, reduced: false })
})

afterEach(() => {
  cleanup()
  window.matchMedia = origMatchMedia
  window.requestAnimationFrame = origRaf
  window.cancelAnimationFrame = origCancelRaf
  HTMLElement.prototype.animate = origAnimate
  performance.now = origPerfNow
  jest.useRealTimers()
})

describe('spring physics engine', () => {
  it('createSpring1D converges, retargets mid-flight, snaps, and stops cleanly', () => {
    const clock = createFakeClock()
    let latest = 0
    const onRest = jest.fn()
    const sp = createSpring1D({
      stiffness: 260,
      damping: 20,
      precision: 0.01,
      onUpdate: (v) => { latest = v },
      onRest,
    })

    sp.setTarget(100)
    clock.step(16)
    clock.step(16)
    expect(latest).toBeGreaterThan(0)
    expect(latest).toBeLessThan(100)

    sp.setTarget(20)
    clock.flush(200, 16)
    expect(latest).toBe(20)
    expect(onRest).toHaveBeenCalledWith(20)
    expect(clock.pending()).toBe(0)

    sp.snap(5)
    expect(latest).toBe(5)
    expect(sp.getValue()).toBe(5)
    sp.setTarget(50)
    sp.stop()
    expect(clock.pending()).toBe(0)
  })

  it('createSpring2D converges to 2D target and resets on rest', () => {
    const clock = createFakeClock()
    let cur: [number, number] = [0, 0]
    const onRest = jest.fn()
    const sp = createSpring2D({
      stiffness: 200,
      damping: 18,
      precision: 0.02,
      onUpdate: (x, y) => { cur = [x, y] },
      onRest,
    })
    sp.setTarget(4, -3)
    clock.flush(200, 16)
    expect(cur).toEqual([4, -3])
    expect(onRest).toHaveBeenCalledWith(4, -3)
    expect(sp.getValue()).toEqual([4, -3])
  })
})

describe('Toggle squash', () => {
  it('Switch flips data-state, uses squash classes, and animates on change only', () => {
    const anims = mockAnimate()
    const { container, rerender } = render(<Switch label="Pantau" value={false} onChange={() => {}} />)
    const track = container.querySelector('[data-switch-track]') as HTMLElement
    const knob = container.querySelector('[data-switch-knob]') as HTMLElement
    expect(track.className).toContain('ui-switch-track')
    expect(knob.className).toContain('ui-switch-knob')
    expect(knob.dataset.state).toBe('off')
    expect(anims).toHaveLength(0)

    rerender(<Switch label="Pantau" value onChange={() => {}} />)
    expect(knob.dataset.state).toBe('on')
    expect(anims).toHaveLength(1)
    expect(anims[0]!.el).toBe(knob)
  })

  it('Switch skips WAAPI squash under prefers-reduced-motion', () => {
    mockMatchMedia({ fine: true, reduced: true })
    const anims = mockAnimate()
    const { rerender } = render(<Switch label="Pantau" value={false} onChange={() => {}} />)
    rerender(<Switch label="Pantau" value onChange={() => {}} />)
    expect(anims).toHaveLength(0)
  })
})

describe('Hold to confirm', () => {
  it('short pointer press cancels without confirming; holding past duration confirms once and suppresses click', () => {
    const clock = createFakeClock()
    const onClick = jest.fn()
    render(<Button label="Hapus" variant="destructive" size="md" holdToConfirm={300} onClick={onClick} />)
    const btn = screen.getByRole('button', { name: 'Hapus' })
    expect(btn.className).toContain('ui-hold-confirm')

    fireEvent.pointerDown(btn, { button: 0, pointerId: 1, pointerType: 'mouse' })
    expect(btn.hasAttribute('data-holding')).toBe(true)
    clock.step(100)
    fireEvent.pointerUp(btn)
    fireEvent.click(btn)
    expect(onClick).not.toHaveBeenCalled()
    clock.flush(120, 16)
    expect(btn.hasAttribute('data-holding')).toBe(false)

    fireEvent.pointerDown(btn, { button: 0, pointerId: 2, pointerType: 'mouse' })
    clock.step(350)
    expect(onClick).toHaveBeenCalledTimes(1)
    fireEvent.click(btn)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('ConfirmAction danger defaults to hold-to-confirm while preserving programmatic click', () => {
    const onConfirm = jest.fn()
    render(<ConfirmAction label="Hapus data" question="Yakin hapus?" confirmText="Hapus" danger onConfirm={onConfirm} />)
    fireEvent.click(screen.getByRole('button', { name: 'Hapus data' }))
    const confirmBtn = screen.getByRole('button', { name: 'Hapus' })
    expect(confirmBtn.className).toContain('ui-hold-confirm')
    fireEvent.click(confirmBtn)
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})

describe('Magnetic button', () => {
  it('sets --mag-x and --mag-y on fine pointer move and clears on leave', () => {
    const clock = createFakeClock()
    render(<Button label="Simpan" variant="primary" size="md" />)
    const btn = screen.getByRole('button', { name: 'Simpan' })
    mockRect(btn, { left: 0, top: 0, width: 100, height: 40 })
    expect(btn.className).toContain('ui-magnetic')

    fireEvent.pointerEnter(btn, { pointerType: 'mouse' })
    fireEvent.pointerMove(btn, { clientX: 95, clientY: 36, pointerType: 'mouse' })
    clock.step(16)
    clock.step(16)
    expect(btn.style.getPropertyValue('--mag-x')).not.toBe('')
    expect(btn.style.getPropertyValue('--mag-y')).not.toBe('')

    fireEvent.pointerLeave(btn)
    clock.flush(200, 16)
    expect(btn.style.getPropertyValue('--mag-x')).toBe('')
    expect(btn.style.getPropertyValue('--mag-y')).toBe('')
  })

  it('stays idle when disabled or prefers-reduced-motion is active', () => {
    const clock = createFakeClock()
    mockMatchMedia({ fine: true, reduced: true })
    render(<Button label="Simpan" variant="primary" size="md" />)
    const btn = screen.getByRole('button', { name: 'Simpan' })
    mockRect(btn, { left: 0, top: 0, width: 100, height: 40 })
    fireEvent.pointerEnter(btn, { pointerType: 'mouse' })
    fireEvent.pointerMove(btn, { clientX: 90, clientY: 35, pointerType: 'mouse' })
    clock.flush(20, 16)
    expect(btn.style.getPropertyValue('--mag-x')).toBe('')
  })
})

describe('Tap pill glide', () => {
  it('SegmentedControl renders gliding pill layer', () => {
    const { container } = render(
      <SegmentedControl label="Mode" size="sm" value="a" onChange={() => {}}>
        <SegmentedControlItem value="a" label="Satu" />
        <SegmentedControlItem value="b" label="Dua" />
      </SegmentedControl>,
    )
    expect(container.querySelector('[data-seg-pill]')).toBeTruthy()
  })

  it('startTabGlide animates indicator with spring easing on tab switch', async () => {
    const anims = mockAnimate()
    const { container, rerender } = render(
      <TabList aria-label="Bagian" value="a" onChange={() => {}}>
        <Tab value="a" label="Tab A" />
        <Tab value="b" label="Tab B" />
      </TabList>,
    )
    const tabs = screen.getAllByRole('tab')
    mockRect(tabs[0]!.querySelector('span[aria-hidden="true"]')!, { left: 0, width: 60 })
    mockRect(tabs[1]!.querySelector('span[aria-hidden="true"]')!, { left: 72, width: 80 })
    const stop = startTabGlide(container)

    rerender(
      <TabList aria-label="Bagian" value="b" onChange={() => {}}>
        <Tab value="a" label="Tab A" />
        <Tab value="b" label="Tab B" />
      </TabList>,
    )
    await waitFor(() => expect(anims.length).toBeGreaterThanOrEqual(1))
    expect((anims[0]!.options as KeyframeAnimationOptions).easing).toBe(springEasings.glide)
    stop()
  })

  it('BottomNav menandai tab aktif di tempatnya dan pindah seketika', () => {
    act(() => { useRoute.setState({ path: '/pemantauan', search: '' }) })
    const { container } = render(<><BottomNav /><SubSwitch /></>)
    const on = () => [...container.querySelectorAll('[data-nav-ind=on]')].map((e) => e.closest('a')!.getAttribute('href'))
    expect(on()).toEqual(['/pemantauan'])
    act(() => { useRoute.setState({ path: '/perangkat', search: '' }) })
    expect(on()).toEqual(['/perangkat'])
  })

  it('SideNav glides [data-sidenav-pill] without dropping data-glide-anim on activeKey switch', () => {
    const clock = createFakeClock()
    const { container, rerender } = render(
      <SideNav width={240} collapsible={{ isCollapsed: false }} activeKey="/">
        <SideNavItem href="/" label="Ringkasan" icon={<span />} isSelected />
        <SideNavItem href="/alarm" label="Alarm" icon={<span />} />
      </SideNav>,
    )
    const pill = container.querySelector('[data-sidenav-pill]') as HTMLElement
    const box = pill.parentElement as HTMLElement
    const links = box.getElementsByTagName('a')
    mockRect(box, { left: 0, top: 0, width: 240, height: 400 })
    mockRect(links[0]!, { left: 8, top: 0, width: 224, height: 36 })
    mockRect(links[1]!, { left: 8, top: 40, width: 224, height: 36 })

    rerender(
      <SideNav width={240} collapsible={{ isCollapsed: false }} activeKey="/alarm">
        <SideNavItem href="/" label="Ringkasan" icon={<span />} />
        <SideNavItem href="/alarm" label="Alarm" icon={<span />} isSelected />
      </SideNav>,
    )
    clock.step(16)
    expect(pill.hasAttribute('data-glide-anim')).toBe(true)
    expect(pill.style.transform).toContain('40px')

    rerender(
      <SideNav width={240} collapsible={{ isCollapsed: false }} activeKey="/">
        <SideNavItem href="/" label="Ringkasan" icon={<span />} isSelected />
        <SideNavItem href="/alarm" label="Alarm" icon={<span />} />
      </SideNav>,
    )
    expect(pill.hasAttribute('data-glide-anim')).toBe(true)
    expect(pill.style.transform).toContain('0px')
  })

  it('SegmentedControl ignores unchanged-size ResizeObserver callbacks so data-glide-anim stays intact', () => {
    const clock = createFakeClock()
    const origRO = globalThis.ResizeObserver
    let roCb: ResizeObserverCallback | null = null
    globalThis.ResizeObserver = class {
      constructor(cb: ResizeObserverCallback) { roCb = cb }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
    try {
      const { container, rerender } = render(
        <SegmentedControl label="Mode" size="sm" value="a" onChange={() => {}}>
          <SegmentedControlItem value="a" label="Satu" />
          <SegmentedControlItem value="b" label="Dua" />
        </SegmentedControl>,
      )
      const root = container.querySelector('[role="radiogroup"]') as HTMLElement
      const pill = container.querySelector('[data-seg-pill]') as HTMLElement
      const radios = container.querySelectorAll('[role="radio"]')
      mockRect(root, { left: 0, top: 0, width: 200, height: 32 })
      mockRect(pill, { left: 4, top: 4, width: 192, height: 24 })
      mockRect(radios[0]!, { left: 4, top: 4, width: 96, height: 24 })
      mockRect(radios[1]!, { left: 100, top: 4, width: 96, height: 24 })

      rerender(
        <SegmentedControl label="Mode" size="sm" value="b" onChange={() => {}}>
          <SegmentedControlItem value="a" label="Satu" />
          <SegmentedControlItem value="b" label="Dua" />
        </SegmentedControl>,
      )
      clock.step(16)
      expect(pill.hasAttribute('data-glide-anim')).toBe(true)
      act(() => {
        roCb?.([{ contentRect: { width: 0, height: 0 } } as ResizeObserverEntry], {} as ResizeObserver)
      })
      expect(pill.hasAttribute('data-glide-anim')).toBe(true)
      act(() => {
        roCb?.([{ contentRect: { width: 240, height: 32 } } as ResizeObserverEntry], {} as ResizeObserver)
      })
      expect(pill.hasAttribute('data-glide-anim')).toBe(false)
      clock.step(16)
      expect(pill.hasAttribute('data-glide-anim')).toBe(true)
    } finally {
      globalThis.ResizeObserver = origRO
    }
  })
})

describe('Skeleton handoff', () => {
  it('Skeleton marks data-skeleton and DataState applies ui-handoff-in only after loading', () => {
    const { container, rerender } = render(<Skeleton width={80} height={16} />)
    expect((container.firstElementChild as HTMLElement).hasAttribute('data-skeleton')).toBe(true)

    const initial = render(
      <DataState label="a" loading={false} skeleton={<Skeleton width={80} height={16} />}>
        <p>langsung</p>
      </DataState>,
    )
    expect(initial.container.querySelector('[data-handoff]')).toBeNull()

    rerender(
      <DataState label="b" loading skeleton={<Skeleton width={80} height={16} />}>
        <p>nanti</p>
      </DataState>,
    )
    rerender(
      <DataState label="b" loading={false} skeleton={<Skeleton width={80} height={16} />}>
        <p>nanti</p>
      </DataState>,
    )
    const handoff = container.querySelector('[data-handoff]')
    expect(handoff).toBeTruthy()
    expect(handoff!.className).toContain('ui-handoff-in')
  })

  it('startSkeletonHandoff fades out ghost and animates incoming node cleanly', async () => {
    mockAnimate()
    const host = document.createElement('div')
    mockRect(host, { left: 10, top: 20, width: 200, height: 80 })
    const sk = document.createElement('div')
    sk.setAttribute('data-skeleton', '')
    sk.setAttribute('role', 'status')
    host.appendChild(sk)
    document.body.appendChild(host)

    const stop = startSkeletonHandoff(document.body)
    const content = document.createElement('div')
    content.textContent = 'Konten asli'
    host.replaceChild(content, sk)

    await waitFor(() => expect(document.body.querySelector('[data-handoff-ghost]')).toBeTruthy())
    const ghost = document.body.querySelector('[data-handoff-ghost]')!
    expect(ghost.getAttribute('aria-hidden')).toBe('true')
    expect(ghost.querySelector('[role="status"]')).toBeNull()

    await waitFor(() => expect(document.body.querySelector('[data-handoff-ghost]')).toBeNull(), { timeout: 1000 })
    stop()
    host.remove()
  })

  it('useSkeletonHandoff only observes while a Skeleton is mounted and disconnects after idle', () => {
    jest.useFakeTimers()
    const origMO = globalThis.MutationObserver
    const observe = jest.fn()
    const disconnect = jest.fn()
    globalThis.MutationObserver = class {
      observe = observe
      disconnect = disconnect
      takeRecords = () => []
    } as unknown as typeof MutationObserver
    try {
      function Host({ loading }: { loading: boolean }) {
        useSkeletonHandoff()
        return loading ? <Skeleton width={40} height={12} /> : <p>done</p>
      }
      const { rerender, unmount } = render(<Host loading={false} />)
      expect(observe).not.toHaveBeenCalled()

      rerender(<Host loading />)
      expect(observe).toHaveBeenCalledTimes(1)

      rerender(<Host loading={false} />)
      expect(disconnect).not.toHaveBeenCalled()
      act(() => { jest.advanceTimersByTime(150) })
      expect(disconnect).toHaveBeenCalledTimes(1)
      unmount()
    } finally {
      globalThis.MutationObserver = origMO
    }
  })
})

describe('Button to progress', () => {
  it('sets data-progress and --btn-progress and shows animated spinner arc when loading', () => {
    const { rerender } = render(<Button label="Unggah" variant="primary" size="md" progress={65} />)
    const btn = screen.getByRole('button', { name: 'Unggah' })
    expect(btn.hasAttribute('data-progress')).toBe(true)
    expect(btn.style.getPropertyValue('--btn-progress')).toBe('0.65')
    expect(btn.className).toContain('ui-btn-progress')

    rerender(<Button label="Unggah" variant="primary" size="md" isLoading />)
    expect(btn.hasAttribute('data-loading')).toBe(true)
    expect(btn.querySelector('svg')!.getAttribute('class')).toContain('ui-progress-in')
    expect(btn.querySelector('circle')!.getAttribute('class')).toContain('ui-spinner-arc')
  })
})

describe('Origin aware menu', () => {
  it('Popover, DropdownMenu, Selector, and Tooltip apply origin-aware classes', async () => {
    render(
      <>
        <Popover label="Pop" content={<p>isi pop</p>}><Button size="sm" variant="ghost" label="Open Pop" /></Popover>
        <DropdownMenu button={{ size: 'sm', variant: 'ghost', label: 'Open Menu' }} items={[{ id: 'a', label: 'A' }]} />
        <Selector label="Pilih" size="sm" value="a" onChange={() => {}} options={[{ value: 'a', label: 'Alpha' }]} />
        <Tooltip text="Tip"><button type="button">Tip Btn</button></Tooltip>
      </>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open Pop' }))
    const dlg = await screen.findByRole('dialog', { name: 'Pop' })
    expect(dlg.className).toContain('ui-origin-popover')
    expect(dlg.className).toContain('ui-origin-motion')
    fireEvent.keyDown(dlg, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Pop' })).toBeNull())

    const menuTrigger = screen.getByRole('button', { name: 'Open Menu' })
    menuTrigger.focus()
    press(menuTrigger)
    const menu = await screen.findByRole('menu')
    expect(menu.className).toContain('ui-origin-menu')
    expect(menu.className).toContain('ui-origin-motion')
    fireEvent.keyDown(menu, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())

    const selTrigger = screen.getByRole('combobox', { name: 'Pilih' })
    selTrigger.focus()
    press(selTrigger)
    const listbox = await screen.findByRole('listbox')
    const selPopup = listbox.closest('.ui-origin-select')! // Base UI: role listbox ada di List, kelas asal di Popup
    expect(selPopup.className).toContain('ui-origin-motion')
    fireEvent.keyDown(listbox, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())

    act(() => { screen.getByRole('button', { name: 'Tip Btn' }).focus() })
    await waitFor(() => {
      const tip = document.querySelector('.ui-origin-tooltip')
      expect(tip).toBeTruthy()
      expect(tip!.className).toContain('ui-tooltip-motion')
    })
  })

  it('Popup sets data-side and transformOrigin based on anchor position', async () => {
    function Harness() {
      const anchor = useRef<HTMLDivElement>(null)
      const [ready, setReady] = useState(false)
      useEffect(() => { setReady(true) }, [])
      return (
        <div ref={anchor}>
          {ready && <Popup anchor={anchor} onDismiss={() => {}}><div>opsi</div></Popup>}
        </div>
      )
    }
    render(<Harness />)
    const popup = (await screen.findByText('opsi')).parentElement!
    expect(popup.getAttribute('data-side')).toBe('bottom')
    expect(popup.style.transformOrigin).toBe('top left')
    expect(popup.className).toContain('ui-origin-motion')
  })
})

describe('Search expand', () => {
  it('TextInput type="search" toggles data-expanded on focus and value and uses ui-search-field', () => {
    const { rerender } = render(<TextInput label="Cari" isLabelHidden type="search" size="sm" value="" onChange={() => {}} />)
    const input = screen.getByRole('searchbox', { name: 'Cari' })
    const skin = input.parentElement!
    const field = skin.parentElement!
    expect(skin.className).toContain('ui-search-field')
    expect(field.hasAttribute('data-expanded')).toBe(false)

    fireEvent.focus(input)
    expect(field.hasAttribute('data-expanded')).toBe(true)
    fireEvent.blur(input)
    expect(field.hasAttribute('data-expanded')).toBe(false)

    rerender(<TextInput label="Cari" isLabelHidden type="search" size="sm" value="router" onChange={() => {}} />)
    expect(field.hasAttribute('data-expanded')).toBe(true)
  })

  it('CommandPalette dialog uses ui-search-dialog', async () => {
    const src = { search: () => [{ id: '1', label: 'Switch 1' }] }
    render(<CommandPalette isOpen onOpenChange={() => {}} searchSource={src} label="Cari cepat" renderItem={(i) => <span>{i.label}</span>} onValueChange={() => {}} />)
    const dlg = await screen.findByRole('dialog', { name: 'Cari cepat' })
    expect(dlg.className).toContain('ui-search-dialog')
  })
})

describe('Velocity tilt', () => {
  function ToastTrigger() {
    const show = useToast()
    return <button type="button" onClick={() => show({ body: 'Berhasil', isAutoHide: false })}>toast</button>
  }

  it('Card tilt, FilterChip, and Toast tilt on fine pointer velocity and clean up on rest', () => {
    const clock = createFakeClock()
    const { container } = render(
      <LayerProvider>
        <Card padding={4} tilt><p>Kartu</p></Card>
        <FilterChip label="Mati" size="sm" isSelected={false} onChange={() => {}} />
        <ToastTrigger />
      </LayerProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'toast' }))

    const card = container.querySelector('.ui-velocity-tilt') as HTMLElement
    const chip = screen.getByRole('button', { name: 'Mati' })
    const toast = screen.getByRole('status')
    for (const el of [card, chip, toast]) {
      mockRect(el, { left: 0, top: 0, width: 120, height: 60 })
      fireEvent.pointerEnter(el, { pointerType: 'mouse' })
      fireEvent.pointerMove(el, { clientX: 20, clientY: 30, pointerType: 'mouse' })
      clock.setNow(20)
      fireEvent.pointerMove(el, { clientX: 100, clientY: 15, pointerType: 'mouse' })
      clock.step(16)
      clock.step(16)
      expect(el.hasAttribute('data-tilting')).toBe(true)
      expect(el.style.getPropertyValue('--tilt-y')).not.toBe('')

      fireEvent.pointerLeave(el)
      clock.flush(220, 16)
      expect(el.hasAttribute('data-tilting')).toBe(false)
      expect(el.style.getPropertyValue('--tilt-x')).toBe('')
      expect(el.style.getPropertyValue('--tilt-y')).toBe('')
    }
  })

  it('Velocity tilt is a no-op under prefers-reduced-motion', () => {
    const clock = createFakeClock()
    mockMatchMedia({ fine: true, reduced: true })
    render(<Card padding={4} tilt><p>Kartu</p></Card>)
    const card = screen.getByText('Kartu').parentElement!
    mockRect(card, { left: 0, top: 0, width: 120, height: 60 })
    fireEvent.pointerEnter(card, { pointerType: 'mouse' })
    fireEvent.pointerMove(card, { clientX: 20, clientY: 30, pointerType: 'mouse' })
    clock.setNow(20)
    fireEvent.pointerMove(card, { clientX: 100, clientY: 15, pointerType: 'mouse' })
    clock.flush(20, 16)
    expect(card.hasAttribute('data-tilting')).toBe(false)
  })

  it('DashCard does not enable 3D velocity tilt', () => {
    const { container } = render(<DashCard title="Statistik"><p>Isi</p></DashCard>)
    expect(container.querySelector('.ui-velocity-tilt')).toBeNull()
  })
})

describe('Blink-free page transitions', () => {
  function mockAnimateWithEvents() {
    const calls: {
      el: Element
      keyframes: Keyframe[] | PropertyIndexedKeyframes | null
      options?: number | KeyframeAnimationOptions
      emit: (type: string) => void
    }[] = []
    HTMLElement.prototype.animate = function (keyframes, options) {
      const listeners = new Map<string, (() => void)[]>()
      const emit = (type: string) => {
        const list = listeners.get(type) ?? []
        listeners.delete(type)
        for (const fn of list) fn()
      }
      calls.push({ el: this, keyframes, options, emit })
      return {
        cancel: jest.fn(),
        finish: jest.fn(),
        addEventListener: (type: string, fn: () => void) => {
          const list = listeners.get(type) ?? []
          list.push(fn)
          listeners.set(type, list)
        },
        removeEventListener: jest.fn(),
      } as unknown as Animation
    }
    return calls
  }

  it('navigate meneruskan jenis gerak ke router Next, tanpa animasi WAAPI di halaman, dan melewati transisi yang masih berjalan', async () => {
    const anims = mockAnimate()
    const push = jest.fn()
    const replace = jest.fn()
    const unregister = registerNextRouter({ push, replace })
    const vt = fakeTransition(['page'])
    try {
      useRoute.setState({ path: '/', search: '', navSeq: 0 })
      expect(currentTransition()?.types).toEqual(['page'])
      navigate('/alarm')
      expect(push).toHaveBeenLastCalledWith('/alarm', { scroll: false, transitionTypes: ['page'] })
      await Promise.resolve()
      expect(vt.skipTransition).not.toHaveBeenCalled() // sebelum potret siap, melewatkan menolak janji milik React
      await vt.show()
      expect(vt.skipTransition).toHaveBeenCalledTimes(1)
      navigate('/digital-twin')
      expect(push).toHaveBeenLastCalledWith('/digital-twin', { scroll: false, transitionTypes: ['morph'] })
      navigate('/laporan', { replace: true })
      expect(replace).toHaveBeenLastCalledWith('/laporan', { scroll: false })
      syncFromNext('/laporan', '')
      expect(useRoute.getState().path).toBe('/laporan')
      expect(anims).toHaveLength(0)
      mockMatchMedia({ reduced: true })
      navigate('/perangkat')
      expect(push).toHaveBeenLastCalledWith('/perangkat', { scroll: false })
    } finally {
      await vt.finish()
      unregister()
      useRoute.setState({ path: '/', search: '', navSeq: 0 })
    }
    expect(isTransitioning()).toBe(false)
  })

  it('kembali dari detail memulihkan gulir daftar', () => {
    const unregister = registerNextRouter({ push: jest.fn(), replace: jest.fn() })
    const main = document.createElement('div')
    main.setAttribute('role', 'main')
    document.body.append(main)
    try {
      useRoute.setState({ path: '/perangkat', search: '', navSeq: 0 })
      main.scrollTop = 600
      navigate('/perangkat/AP-1')
      syncFromNext('/perangkat/AP-1', '')
      expect(main.scrollTop).toBe(0)
      syncFromNext('/perangkat/AP-2', '')
      expect(main.scrollTop).toBe(0)
      syncFromNext('/perangkat', '')
      expect(main.scrollTop).toBe(600)
    } finally {
      unregister()
      main.remove()
      useRoute.setState({ path: '/', search: '', navSeq: 0 })
    }
  })

  it('klik menu yang sedang tampil membatalkan navigasi lain yang belum ter-commit', () => {
    const push = jest.fn()
    const replace = jest.fn()
    const unregister = registerNextRouter({ push, replace })
    try {
      const here = location.pathname
      syncFromNext(here, '')
      navigate('/alarm')
      navigate(here)
      expect(replace).toHaveBeenCalledWith(here, { scroll: false })
      navigate(here) // tidak ada lagi yang tertunda: History API biasa
      expect(replace).toHaveBeenCalledTimes(1)
    } finally {
      unregister()
      useRoute.setState({ path: '/', search: '', navSeq: 0 })
    }
  })

  it('klik selama transisi diteruskan setelah gerak selesai; klik ke layar lama yang belum tergantikan dibuang', async () => {
    const main = document.createElement('div')
    main.setAttribute('role', 'main')
    mockRect(main, { left: 200, top: 0, width: 800, height: 600 })
    const btn = document.createElement('button')
    document.body.append(main, btn)
    const onClick = jest.fn()
    btn.addEventListener('click', onClick)
    const origFromPoint = document.elementFromPoint
    document.elementFromPoint = () => btn
    const click = (x: number) => {
      const e = new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: 10, detail: 1 })
      Object.defineProperty(e, 'isTrusted', { value: true })
      document.documentElement.dispatchEvent(e)
      return e
    }
    const vt = fakeTransition(['page'])
    try {
      expect(click(300).defaultPrevented).toBe(true)
      await vt.show()
      expect(vt.skipTransition).not.toHaveBeenCalled()
      click(300)
      await vt.finish()
      expect(vt.skipTransition).toHaveBeenCalledTimes(1)
      expect(onClick).toHaveBeenCalledTimes(1)
      expect(click(300).defaultPrevented).toBe(false) // layar diam: klik biasa
    } finally {
      await vt.finish()
      document.elementFromPoint = origFromPoint
      main.remove(); btn.remove()
    }
  })

  it('startSkeletonHandoff skips while a view transition runs and skips double-fade on [data-handoff]', async () => {
    const anims = mockAnimate()
    const stop = startSkeletonHandoff(document.body)

    const entering = document.createElement('div')
    const vt = fakeTransition()
    const hostA = document.createElement('div')
    mockRect(hostA, { left: 0, top: 0, width: 120, height: 60 })
    const skA = document.createElement('div')
    skA.setAttribute('data-skeleton', '')
    hostA.appendChild(skA)
    entering.appendChild(hostA)
    document.body.appendChild(entering)

    const contentA = document.createElement('div')
    contentA.textContent = 'baru'
    hostA.replaceChild(contentA, skA)
    await Promise.resolve()
    await Promise.resolve()
    expect(document.body.querySelector('[data-handoff-ghost]')).toBeNull()
    expect(anims).toHaveLength(0)
    entering.remove()
    await vt.finish()

    const hostB = document.createElement('div')
    mockRect(hostB, { left: 0, top: 0, width: 120, height: 60 })
    const skB = document.createElement('div')
    skB.setAttribute('data-skeleton', '')
    hostB.appendChild(skB)
    document.body.appendChild(hostB)

    const handoffEl = document.createElement('div')
    handoffEl.setAttribute('data-handoff', '')
    handoffEl.className = 'ui-handoff-in'
    handoffEl.textContent = 'siap'
    hostB.replaceChild(handoffEl, skB)

    await waitFor(() => expect(document.body.querySelector('[data-handoff-ghost]')).toBeTruthy())
    expect(anims.some((a) => a.el === handoffEl)).toBe(false)
    for (const g of document.body.querySelectorAll('[data-handoff-ghost]')) g.remove()
    hostB.remove()
    stop()
  })

  it('globals.css: potret lama tetap pekat di bawah yang baru (tanpa kedip) dan animasi masuk tidak diputar ulang', () => {
    const css = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8')
    expect(css).toMatch(/::view-transition-old\(netmap-map\) \{ animation: fw-vt-hold [^}]*mix-blend-mode: normal/)
    expect(css).toMatch(/@keyframes fw-vt-hold \{ to \{ opacity: 1; \} \}/)
    expect(css).toMatch(/@keyframes fw-vt-in \{ from \{ opacity: 0; \} \}/)
    const entering = css.match(/html:active-view-transition \.fade-in,[^}]*\}/)?.[0] ?? ''
    expect(entering).toMatch(/animation-duration: 0s/)
    expect(entering).not.toMatch(/animation: none/)
  })
})

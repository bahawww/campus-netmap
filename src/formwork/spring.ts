import { useCallback, useEffect, useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type Ref, type RefCallback, type RefObject } from 'react'
import { prefersReducedMotion } from './motionTokens'

const MAX_FRAME_DT = 0.032
const MAX_SUB_STEP = 0.008

const nowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now())

let cachedMm: {
  fn: typeof matchMedia
  fine: MediaQueryList
  reduce: MediaQueryList
} | null = null

function getMediaQueries() {
  if (typeof matchMedia !== 'function') return null
  if (!cachedMm || cachedMm.fn !== matchMedia) {
    cachedMm = {
      fn: matchMedia,
      fine: matchMedia('(hover: hover) and (pointer: fine)'),
      reduce: matchMedia('(prefers-reduced-motion: reduce)'),
    }
  }
  return cachedMm
}

export function canUseFineHover(): boolean {
  const m = getMediaQueries()
  return !!m && m.fine.matches && !m.reduce.matches
}

export function mergeRefs<T>(...refs: (Ref<T> | undefined)[]): RefCallback<T> {
  return (node: T | null) => {
    for (const r of refs) {
      if (!r) continue
      if (typeof r === 'function') r(node)
      else (r as { current: T | null }).current = node
    }
  }
}

export interface Spring1DOptions {
  stiffness: number
  damping: number
  mass?: number
  precision?: number
  initial?: number
  onUpdate: (value: number) => void
  onRest?: (value: number) => void
}

export interface Spring1D {
  setTarget: (target: number) => void
  impulse: (velocity: number) => void
  snap: (value: number) => void
  stop: () => void
  getValue: () => number
  getTarget: () => number
}

export function createSpring1D(opts: Spring1DOptions): Spring1D {
  const { stiffness, damping, mass = 1, precision = 0.02, initial = 0, onUpdate, onRest } = opts
  let value = initial
  let target = initial
  let velocity = 0
  let raf = 0
  let lastT = 0

  const step = (dt: number) => {
    let rem = Math.min(Math.max(dt, 0), MAX_FRAME_DT)
    while (rem > 0) {
      const h = Math.min(rem, MAX_SUB_STEP)
      const force = -stiffness * (value - target) - damping * velocity
      velocity += (force / mass) * h
      value += velocity * h
      rem -= h
    }
  }

  const tick = (t: number) => {
    raf = 0
    const dt = lastT ? (t - lastT) / 1000 : 1 / 60
    lastT = t
    step(dt)
    const settled = Math.abs(value - target) < precision && Math.abs(velocity) < precision
    if (settled) {
      value = target
      velocity = 0
      lastT = 0
      onUpdate(value)
      onRest?.(value)
      return
    }
    onUpdate(value)
    raf = requestAnimationFrame(tick)
  }

  const ensureRunning = () => {
    if (raf || typeof requestAnimationFrame !== 'function') return
    lastT = 0
    raf = requestAnimationFrame(tick)
  }

  return {
    setTarget(next: number) {
      target = next
      if (Math.abs(value - target) < precision && Math.abs(velocity) < precision) {
        value = target
        velocity = 0
        onUpdate(value)
        onRest?.(value)
        return
      }
      ensureRunning()
    },
    impulse(v: number) {
      velocity += v
      ensureRunning()
    },
    snap(next: number) {
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf)
      raf = 0
      lastT = 0
      value = next
      target = next
      velocity = 0
      onUpdate(value)
      onRest?.(value)
    },
    stop() {
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf)
      raf = 0
      lastT = 0
    },
    getValue: () => value,
    getTarget: () => target,
  }
}

export interface Spring2DOptions {
  stiffness: number
  damping: number
  mass?: number
  precision?: number
  onUpdate: (x: number, y: number) => void
  onRest?: (x: number, y: number) => void
}

export interface Spring2D {
  setTarget: (x: number, y: number) => void
  impulse: (vx: number, vy: number) => void
  snap: (x: number, y: number) => void
  stop: () => void
  getValue: () => [number, number]
}

export function createSpring2D(opts: Spring2DOptions): Spring2D {
  const { stiffness, damping, mass = 1, precision = 0.02, onUpdate, onRest } = opts
  let x = 0
  let y = 0
  let tx = 0
  let ty = 0
  let vx = 0
  let vy = 0
  let raf = 0
  let lastT = 0

  const step = (dt: number) => {
    let rem = Math.min(Math.max(dt, 0), MAX_FRAME_DT)
    while (rem > 0) {
      const h = Math.min(rem, MAX_SUB_STEP)
      const fx = -stiffness * (x - tx) - damping * vx
      const fy = -stiffness * (y - ty) - damping * vy
      vx += (fx / mass) * h
      vy += (fy / mass) * h
      x += vx * h
      y += vy * h
      rem -= h
    }
  }

  const tick = (t: number) => {
    raf = 0
    const dt = lastT ? (t - lastT) / 1000 : 1 / 60
    lastT = t
    step(dt)
    const settled = Math.abs(x - tx) < precision && Math.abs(y - ty) < precision && Math.abs(vx) < precision && Math.abs(vy) < precision
    if (settled) {
      x = tx
      y = ty
      vx = 0
      vy = 0
      lastT = 0
      onUpdate(x, y)
      onRest?.(x, y)
      return
    }
    onUpdate(x, y)
    raf = requestAnimationFrame(tick)
  }

  const ensureRunning = () => {
    if (raf || typeof requestAnimationFrame !== 'function') return
    lastT = 0
    raf = requestAnimationFrame(tick)
  }

  return {
    setTarget(nx: number, ny: number) {
      tx = nx
      ty = ny
      if (Math.abs(x - tx) < precision && Math.abs(y - ty) < precision && Math.abs(vx) < precision && Math.abs(vy) < precision) {
        x = tx
        y = ty
        vx = 0
        vy = 0
        onUpdate(x, y)
        onRest?.(x, y)
        return
      }
      ensureRunning()
    },
    impulse(dvx: number, dvy: number) {
      vx += dvx
      vy += dvy
      ensureRunning()
    },
    snap(nx: number, ny: number) {
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf)
      raf = 0
      lastT = 0
      x = nx
      y = ny
      tx = nx
      ty = ny
      vx = 0
      vy = 0
      onUpdate(x, y)
      onRest?.(x, y)
    },
    stop() {
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf)
      raf = 0
      lastT = 0
    },
    getValue: () => [x, y],
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export interface MagneticOptions {
  enabled?: boolean
  strength?: number
  maxX?: number
  maxY?: number
}

export function useMagnetic<T extends HTMLElement>(ref: RefObject<T | null>, opts: MagneticOptions = {}) {
  const { enabled = true, strength = 0.35, maxX = 3, maxY = 2 } = opts

  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) {
      if (el) {
        el.style.removeProperty('--mag-x')
        el.style.removeProperty('--mag-y')
      }
      return
    }
    let spring: Spring2D | null = null
    let rect: DOMRect | null = null
    let active = false

    const stopMove = () => {
      if (!active) return
      active = false
      rect = null
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('pointercancel', onLeave)
      el.removeEventListener('blur', onLeave)
    }

    const onMove = (e: PointerEvent) => {
      if (!rect || !spring || !canUseFineHover() || e.pointerType === 'touch') return
      if (!rect.width || !rect.height) return
      const nx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1)
      const ny = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1)
      const scale = strength / 0.35
      spring.setTarget(nx * maxX * scale, ny * maxY * scale)
    }

    const onLeave = () => {
      stopMove()
      if (!spring) return
      if (prefersReducedMotion()) {
        spring.snap(0, 0)
        return
      }
      spring.setTarget(0, 0)
    }

    const onEnter = (e: PointerEvent) => {
      if (!canUseFineHover() || e.pointerType === 'touch') return
      rect = el.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      if (!spring) {
        spring = createSpring2D({
          stiffness: 120,
          damping: 18,
          mass: 1,
          precision: 0.03,
          onUpdate(x, y) {
            el.style.setProperty('--mag-x', `${x.toFixed(2)}px`)
            el.style.setProperty('--mag-y', `${y.toFixed(2)}px`)
          },
          onRest(x, y) {
            if (x === 0 && y === 0) {
              el.style.removeProperty('--mag-x')
              el.style.removeProperty('--mag-y')
              if (!active) {
                spring?.stop()
                spring = null
              }
            }
          },
        })
      }
      if (!active) {
        active = true
        el.addEventListener('pointermove', onMove, { passive: true })
        el.addEventListener('pointerleave', onLeave, { passive: true })
        el.addEventListener('pointercancel', onLeave, { passive: true })
        el.addEventListener('blur', onLeave)
      }
    }

    el.addEventListener('pointerenter', onEnter, { passive: true })
    return () => {
      el.removeEventListener('pointerenter', onEnter)
      stopMove()
      spring?.stop()
      spring = null
      el.style.removeProperty('--mag-x')
      el.style.removeProperty('--mag-y')
    }
  }, [ref, enabled, strength, maxX, maxY])
}

export interface VelocityTiltOptions {
  enabled?: boolean
  maxDeg?: number
}

export function useVelocityTilt<T extends HTMLElement>(ref: RefObject<T | null>, opts: VelocityTiltOptions = {}) {
  const { enabled = true, maxDeg = 2.5 } = opts

  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) {
      if (el) {
        delete el.dataset.tilting
        el.style.removeProperty('--tilt-x')
        el.style.removeProperty('--tilt-y')
      }
      return
    }
    let lastX = 0
    let lastY = 0
    let lastT = 0
    let hasPrev = false
    let isTilting = false
    let active = false
    let rect: DOMRect | null = null
    let spring: Spring2D | null = null
    let idleTimer: ReturnType<typeof setTimeout> | null = null

    const clearIdle = () => {
      if (idleTimer !== null) {
        clearTimeout(idleTimer)
        idleTimer = null
      }
    }

    const setTilting = (next: boolean) => {
      if (isTilting === next) return
      isTilting = next
      if (next) el.dataset.tilting = ''
      else delete el.dataset.tilting
    }

    const stopMove = () => {
      if (!active) return
      active = false
      rect = null
      hasPrev = false
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('pointercancel', onLeave)
    }

    const onMove = (e: PointerEvent) => {
      if (!rect || !spring || !canUseFineHover() || e.pointerType === 'touch') return
      if (!rect.width || !rect.height) return
      const t = nowMs()
      const px = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1)
      const py = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1)
      let vx = 0
      let vy = 0
      if (hasPrev) {
        const dt = Math.max((t - lastT) / 1000, 0.008)
        vx = clamp((e.clientX - lastX) / dt, -2200, 2200) / 2200
        vy = clamp((e.clientY - lastY) / dt, -2200, 2200) / 2200
      }
      hasPrev = true
      lastX = e.clientX
      lastY = e.clientY
      lastT = t
      const rx = clamp(-(vy * 0.85 + py * 0.15) * maxDeg, -maxDeg, maxDeg)
      const ry = clamp((vx * 0.85 + px * 0.15) * maxDeg, -maxDeg, maxDeg)
      setTilting(true)
      spring.setTarget(rx, ry)
      clearIdle()
      idleTimer = setTimeout(() => {
        idleTimer = null
        spring?.setTarget(0, 0)
      }, 160)
    }

    const onLeave = () => {
      clearIdle()
      stopMove()
      if (!spring) return
      if (prefersReducedMotion()) {
        spring.snap(0, 0)
        return
      }
      spring.setTarget(0, 0)
    }

    const onEnter = (e: PointerEvent) => {
      if (!canUseFineHover() || e.pointerType === 'touch') return
      rect = el.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      if (!spring) {
        spring = createSpring2D({
          stiffness: 95,
          damping: 17,
          mass: 1,
          precision: 0.03,
          onUpdate(rx, ry) {
            setTilting(true)
            el.style.setProperty('--tilt-x', `${rx.toFixed(2)}deg`)
            el.style.setProperty('--tilt-y', `${ry.toFixed(2)}deg`)
          },
          onRest(rx, ry) {
            if (rx === 0 && ry === 0) {
              setTilting(false)
              el.style.removeProperty('--tilt-x')
              el.style.removeProperty('--tilt-y')
              if (!active) {
                spring?.stop()
                spring = null
              }
            }
          },
        })
      }
      if (!active) {
        active = true
        el.addEventListener('pointermove', onMove, { passive: true })
        el.addEventListener('pointerleave', onLeave, { passive: true })
        el.addEventListener('pointercancel', onLeave, { passive: true })
      }
    }

    el.addEventListener('pointerenter', onEnter, { passive: true })
    return () => {
      clearIdle()
      el.removeEventListener('pointerenter', onEnter)
      stopMove()
      spring?.stop()
      spring = null
      setTilting(false)
      el.style.removeProperty('--tilt-x')
      el.style.removeProperty('--tilt-y')
    }
  }, [ref, enabled, maxDeg])
}

export interface HoldToConfirmOptions {
  enabled: boolean
  durationMs?: number
  disabled?: boolean
  onComplete: () => void
}

export function useHoldToConfirm<T extends HTMLElement>(ref: RefObject<T | null>, opts: HoldToConfirmOptions) {
  const { enabled, durationMs = 800, disabled = false, onComplete } = opts
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete
  const holdingRef = useRef(false)
  const completedRef = useRef(false)
  const suppressClickRef = useRef(false)
  const suppressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rafRef = useRef(0)
  const startTimeRef = useRef(0)
  const progressRef = useRef(0)
  const reboundRef = useRef<Spring1D | null>(null)

  const clearSuppressTimer = () => {
    if (suppressTimerRef.current !== null) {
      clearTimeout(suppressTimerRef.current)
      suppressTimerRef.current = null
    }
  }

  const armSuppressClick = () => {
    suppressClickRef.current = true
    clearSuppressTimer()
    suppressTimerRef.current = setTimeout(() => {
      suppressClickRef.current = false
      suppressTimerRef.current = null
    }, 300)
  }

  const stopRaf = () => {
    if (rafRef.current && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafRef.current)
    }
    rafRef.current = 0
  }

  useEffect(() => {
    const el = ref.current
    if (!enabled) {
      stopRaf()
      reboundRef.current?.stop()
      reboundRef.current = null
      clearSuppressTimer()
      suppressClickRef.current = false
      holdingRef.current = false
      completedRef.current = false
      progressRef.current = 0
      if (el) {
        delete el.dataset.holding
        el.style.removeProperty('--hold-progress')
        el.style.removeProperty('--hold-scale')
      }
    }
    return () => {
      stopRaf()
      reboundRef.current?.stop()
      reboundRef.current = null
      clearSuppressTimer()
    }
  }, [ref, enabled])

  const releaseVisual = useCallback((el: T) => {
    reboundRef.current?.stop()
    if (prefersReducedMotion()) {
      progressRef.current = 0
      delete el.dataset.holding
      el.style.removeProperty('--hold-progress')
      el.style.removeProperty('--hold-scale')
      return
    }
    const startP = progressRef.current
    const spring = createSpring1D({
      stiffness: 160,
      damping: 22,
      precision: 0.008,
      initial: startP,
      onUpdate(p) {
        const clamped = clamp(p, 0, 1)
        progressRef.current = clamped
        el.style.setProperty('--hold-progress', clamped.toFixed(4))
        el.style.setProperty('--hold-scale', (1 - clamped * 0.035).toFixed(4))
      },
      onRest() {
        progressRef.current = 0
        delete el.dataset.holding
        el.style.removeProperty('--hold-progress')
        el.style.removeProperty('--hold-scale')
        reboundRef.current = null
      },
    })
    reboundRef.current = spring
    spring.setTarget(0)
  }, [])

  const onPointerDown = useCallback((e: ReactPointerEvent<T>) => {
    if (!enabled || disabled) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const el = ref.current
    if (!el) return
    reboundRef.current?.stop()
    reboundRef.current = null
    stopRaf()
    clearSuppressTimer()
    suppressClickRef.current = false
    holdingRef.current = true
    completedRef.current = false
    startTimeRef.current = nowMs()
    progressRef.current = 0
    el.dataset.holding = ''
    el.style.setProperty('--hold-progress', '0')
    el.style.setProperty('--hold-scale', '1')
    try { el.setPointerCapture(e.pointerId) } catch { /* happy-dom / unsupported */ }

    const tick = () => {
      rafRef.current = 0
      if (!holdingRef.current) return
      const elapsed = nowMs() - startTimeRef.current
      const p = clamp(durationMs > 0 ? elapsed / durationMs : 1, 0, 1)
      progressRef.current = p
      el.style.setProperty('--hold-progress', p.toFixed(4))
      if (!prefersReducedMotion()) {
        el.style.setProperty('--hold-scale', (1 - p * 0.035).toFixed(4))
      }
      if (p >= 1) {
        holdingRef.current = false
        completedRef.current = true
        armSuppressClick()
        delete el.dataset.holding
        el.style.removeProperty('--hold-progress')
        el.style.removeProperty('--hold-scale')
        progressRef.current = 0
        if (!prefersReducedMotion() && typeof el.animate === 'function') {
          el.animate(
            { scale: ['0.965', '1.025', '1'] },
            { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
          )
        }
        onCompleteRef.current()
        return
      }
      if (typeof requestAnimationFrame === 'function') {
        rafRef.current = requestAnimationFrame(tick)
      }
    }
    if (typeof requestAnimationFrame === 'function') {
      rafRef.current = requestAnimationFrame(tick)
    }
  }, [enabled, disabled, durationMs, ref])

  const cancelHold = useCallback(() => {
    if (!enabled || !holdingRef.current) return
    holdingRef.current = false
    stopRaf()
    if (!completedRef.current) {
      armSuppressClick()
    }
    const el = ref.current
    if (el) releaseVisual(el)
  }, [enabled, ref, releaseVisual])

  const wrapClick = useCallback((orig?: (e: ReactMouseEvent<T>) => void) => {
    return (e: ReactMouseEvent<T>) => {
      if (enabled && suppressClickRef.current) {
        e.preventDefault()
        suppressClickRef.current = false
        clearSuppressTimer()
        return
      }
      orig?.(e)
    }
  }, [enabled])

  return {
    onPointerDown,
    onPointerUp: cancelHold,
    onPointerLeave: cancelHold,
    onPointerCancel: cancelHold,
    wrapClick,
  }
}

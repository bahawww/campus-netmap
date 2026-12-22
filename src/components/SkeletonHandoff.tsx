import { useEffect } from 'react'
import { easings, prefersReducedMotion } from '../formwork/motionTokens'
import { isTransitioning } from '../router'

const hasSkeleton = (node: Node): node is HTMLElement =>
  node instanceof HTMLElement &&
  !node.hasAttribute('data-handoff-ghost') &&
  (node.hasAttribute('data-skeleton') || node.querySelector('[data-skeleton]') !== null)

const isIncomingElement = (node: Node): node is HTMLElement =>
  node instanceof HTMLElement &&
  !node.hasAttribute('data-handoff-ghost') &&
  !node.hasAttribute('data-skeleton') &&
  node.querySelector('[data-skeleton]') === null &&
  node.tagName !== 'SCRIPT' &&
  node.tagName !== 'STYLE'

function stripSemantics(el: HTMLElement) {
  const clean = (node: Element) => {
    node.removeAttribute('role')
    node.removeAttribute('id')
    node.removeAttribute('aria-live')
    node.removeAttribute('aria-label')
    node.removeAttribute('tabindex')
    node.setAttribute('aria-hidden', 'true')
  }
  clean(el)
  for (const child of el.querySelectorAll('*')) clean(child)
}

function mountGhost(parent: HTMLElement, skeletons: HTMLElement[]) {
  if (!parent.ownerDocument?.body) return
  const rect = parent.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const vh = parent.ownerDocument.defaultView?.innerHeight ?? 0
  if (vh > 0 && (rect.bottom <= 0 || rect.top >= vh)) return
  const host = parent.ownerDocument.createElement('div')
  host.setAttribute('data-handoff-ghost', '')
  host.setAttribute('aria-hidden', 'true')
  Object.assign(host.style, {
    position: 'fixed',
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    overflow: 'hidden',
    pointerEvents: 'none',
    zIndex: '1',
  })
  for (const sk of skeletons) {
    const clone = sk.cloneNode(true)
    if (clone instanceof HTMLElement) {
      stripSemantics(clone)
      host.appendChild(clone)
    }
  }
  parent.ownerDocument.body.appendChild(host)
  const remove = () => { host.remove() }
  if (typeof host.animate !== 'function') {
    remove()
    return
  }
  const anim = host.animate(
    [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.996)' }],
    { duration: 280, easing: easings.out, fill: 'forwards' },
  )
  const safety = setTimeout(remove, 400)
  const done = () => { clearTimeout(safety); remove() }
  anim.addEventListener?.('finish', done, { once: true })
  anim.addEventListener?.('cancel', done, { once: true })
}

export function startSkeletonHandoff(root: Node): () => void {
  if (typeof MutationObserver !== 'function') return () => {}
  const mo = new MutationObserver((records) => {
    if (prefersReducedMotion()) return
    const batches = new Map<HTMLElement, { removed: HTMLElement[]; added: HTMLElement[] }>()
    for (const r of records) {
      if (r.type !== 'childList') continue
      const target = r.target
      if (!(target instanceof HTMLElement) || target.closest('[data-handoff-ghost]')) continue
      let entry = batches.get(target)
      for (const node of Array.from(r.removedNodes)) {
        if (hasSkeleton(node)) {
          if (!entry) { entry = { removed: [], added: [] }; batches.set(target, entry) }
          entry.removed.push(node)
        }
      }
      for (const node of Array.from(r.addedNodes)) {
        if (isIncomingElement(node)) {
          if (!entry) { entry = { removed: [], added: [] }; batches.set(target, entry) }
          entry.added.push(node)
        }
      }
    }
    for (const [target, { removed, added }] of batches) {
      if (!removed.length || !added.length) continue
      if (isTransitioning()) continue
      mountGhost(target, removed)
      for (const el of added) {
        if (el.hasAttribute('data-handoff') || el.classList.contains('ui-handoff-in')) continue
        if (typeof el.animate !== 'function') continue
        const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null
        if (style?.display === 'none') continue
        const hasVt = style?.viewTransitionName && style.viewTransitionName !== 'none'
        const keyframes = hasVt
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [{ opacity: 0, transform: 'translateY(4px) scale(0.996)' }, { opacity: 1, transform: 'none' }]
        el.animate(keyframes, { duration: 280, easing: easings.out })
      }
    }
  })
  mo.observe(root, { childList: true, subtree: true })
  return () => mo.disconnect()
}

let activeSkeletonCount = 0
let stopObserver: (() => void) | null = null
let disconnectTimer: ReturnType<typeof setTimeout> | null = null
let hostMounted = false

function clearDisconnectTimer() {
  if (disconnectTimer !== null) {
    clearTimeout(disconnectTimer)
    disconnectTimer = null
  }
}

function ensureObserver() {
  if (!hostMounted || stopObserver || typeof document === 'undefined') return
  clearDisconnectTimer()
  stopObserver = startSkeletonHandoff(document.body)
}

function scheduleDisconnect() {
  if (disconnectTimer !== null) return
  disconnectTimer = setTimeout(() => {
    disconnectTimer = null
    if (activeSkeletonCount === 0 && stopObserver) {
      stopObserver()
      stopObserver = null
    }
  }, 120)
}

export function registerSkeleton(): () => void {
  activeSkeletonCount += 1
  ensureObserver()
  return () => {
    activeSkeletonCount = Math.max(0, activeSkeletonCount - 1)
    if (activeSkeletonCount === 0) scheduleDisconnect()
  }
}

export function useSkeletonHandoff() {
  useEffect(() => {
    hostMounted = true
    if (activeSkeletonCount > 0) ensureObserver()
    return () => {
      hostMounted = false
      clearDisconnectTimer()
      if (stopObserver) {
        stopObserver()
        stopObserver = null
      }
    }
  }, [])
}

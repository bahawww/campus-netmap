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

const px = (v?: string) => (v ? parseFloat(v) || 0 : 0)

function measureNodes(nodes: HTMLElement[]): { left: number; top: number; right: number; bottom: number; width: number; height: number } | null {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  const visit = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    if (r.width > 0 || r.height > 0) {
      if (r.left < left) left = r.left
      if (r.top < top) top = r.top
      if (r.right > right) right = r.right
      if (r.bottom > bottom) bottom = r.bottom
      return
    }
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null
    if (cs?.display === 'contents') {
      for (const child of Array.from(el.children)) {
        if (child instanceof HTMLElement) visit(child)
      }
    }
  }
  for (const el of nodes) visit(el)
  if (!Number.isFinite(left) || right <= left || bottom <= top) return null
  return { left, top, right, bottom, width: right - left, height: bottom - top }
}

function isInFlowSibling(el: HTMLElement): boolean {
  const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null
  if (cs && (cs.display === 'none' || cs.position === 'absolute' || cs.position === 'fixed')) return false
  const r = el.getBoundingClientRect()
  return r.width > 1 && r.height > 1
}

function copyLayout(host: HTMLElement, cs: CSSStyleDeclaration | null, copyGrid: boolean) {
  if (!cs) return
  const d = cs.display
  if (d === 'flex' || d === 'inline-flex') {
    Object.assign(host.style, {
      display: 'flex',
      flexDirection: cs.flexDirection,
      flexWrap: cs.flexWrap,
      alignItems: cs.alignItems,
      alignContent: cs.alignContent,
      justifyContent: cs.justifyContent,
      rowGap: cs.rowGap,
      columnGap: cs.columnGap,
    })
  } else if (copyGrid && (d === 'grid' || d === 'inline-grid')) {
    Object.assign(host.style, {
      display: 'grid',
      gridTemplateColumns: cs.gridTemplateColumns,
      gridTemplateRows: cs.gridTemplateRows,
      gridAutoColumns: cs.gridAutoColumns,
      gridAutoRows: cs.gridAutoRows,
      gridAutoFlow: cs.gridAutoFlow,
      alignItems: cs.alignItems,
      alignContent: cs.alignContent,
      justifyItems: cs.justifyItems,
      justifyContent: cs.justifyContent,
      rowGap: cs.rowGap,
      columnGap: cs.columnGap,
    })
  }
}

function mountGhost(parent: HTMLElement, skeletons: HTMLElement[], added: HTMLElement[]) {
  if (!parent.ownerDocument?.body) return
  const rect = parent.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const vh = parent.ownerDocument.defaultView?.innerHeight ?? 0
  if (vh > 0 && (rect.bottom <= 0 || rect.top >= vh)) return

  const cs = typeof getComputedStyle === 'function' ? getComputedStyle(parent) : null
  const bL = px(cs?.borderLeftWidth), bT = px(cs?.borderTopWidth), bR = px(cs?.borderRightWidth), bB = px(cs?.borderBottomWidth)
  const pL = px(cs?.paddingLeft), pT = px(cs?.paddingTop), pR = px(cs?.paddingRight), pB = px(cs?.paddingBottom)
  const clipLeft = rect.left + bL, clipTop = rect.top + bT
  const clipRight = Math.max(clipLeft, rect.right - bR), clipBottom = Math.max(clipTop, rect.bottom - bB)
  const innerLeft = clipLeft + pL, innerTop = clipTop + pT
  const innerRight = Math.max(innerLeft, clipRight - pR), innerBottom = Math.max(innerTop, clipBottom - pB)

  const addedSet = new Set(added)
  const children = Array.from(parent.children).filter((c): c is HTMLElement => c instanceof HTMLElement)
  let hasSiblings = false
  let hasSiblingAfter = false
  let lastAddedIdx = -1
  children.forEach((c, idx) => { if (addedSet.has(c)) lastAddedIdx = idx })
  for (let i = 0; i < children.length; i++) {
    const c = children[i]!
    if (addedSet.has(c) || !isInFlowSibling(c)) continue
    hasSiblings = true
    if (lastAddedIdx >= 0 && i > lastAddedIdx) hasSiblingAfter = true
  }

  const host = parent.ownerDocument.createElement('div')
  host.setAttribute('data-handoff-ghost', '')
  host.setAttribute('aria-hidden', 'true')

  const addedRect = hasSiblings ? measureNodes(added) : null
  const isRowFlex = cs?.display === 'flex' || cs?.display === 'inline-flex'
    ? cs.flexDirection === 'row' || cs.flexDirection === 'row-reverse'
    : false
  const isGrid = cs?.display === 'grid' || cs?.display === 'inline-grid'
  const addedFullWidth = addedRect ? Math.abs(addedRect.width - (innerRight - innerLeft)) <= 4 : false

  let usedPartial = false
  if (hasSiblings && addedRect) {
    const horizontal = isRowFlex || (isGrid && !addedFullWidth)
    const gLeft = Math.max(clipLeft, addedRect.left)
    const gTop = Math.max(clipTop, addedRect.top)
    const gRight = horizontal
      ? Math.min(clipRight, addedRect.right)
      : Math.min(clipRight, Math.max(addedRect.right, innerRight))
    const gBottom = horizontal || hasSiblingAfter
      ? Math.min(clipBottom, addedRect.bottom)
      : Math.min(clipBottom, Math.max(addedRect.bottom, innerBottom))
    if (gRight > gLeft && gBottom > gTop) {
      usedPartial = true
      Object.assign(host.style, {
        position: 'fixed',
        left: `${gLeft}px`,
        top: `${gTop}px`,
        width: `${gRight - gLeft}px`,
        height: `${gBottom - gTop}px`,
        boxSizing: 'border-box',
        padding: '0px',
        listStyle: 'none',
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: '1',
      })
      copyLayout(host, cs, addedFullWidth)
    }
  }

  if (!usedPartial) {
    Object.assign(host.style, {
      position: 'fixed',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      boxSizing: 'border-box',
      paddingTop: `${bT + pT}px`,
      paddingRight: `${bR + pR}px`,
      paddingBottom: `${bB + pB}px`,
      paddingLeft: `${bL + pL}px`,
      listStyle: 'none',
      overflow: 'hidden',
      pointerEvents: 'none',
      zIndex: '1',
    })
    copyLayout(host, cs, true)
  }

  for (const sk of skeletons) {
    const clone = sk.cloneNode(true)
    if (clone instanceof HTMLElement) {
      stripSemantics(clone)
      host.appendChild(clone)
    }
  }
  parent.ownerDocument.body.appendChild(host)
  if (!usedPartial) {
    if (parent.scrollTop) host.scrollTop = parent.scrollTop
    if (parent.scrollLeft) host.scrollLeft = parent.scrollLeft
  }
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
      mountGhost(target, removed, added)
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

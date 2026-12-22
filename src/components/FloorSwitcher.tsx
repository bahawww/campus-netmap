import { useEffect, useLayoutEffect, useRef } from 'react'
import { useMapStore } from '../store'
import type { Floor } from '../types'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'
import { cn } from '../ui/cn'
import { usePhone } from '../shell/phone'
import { TONE_WORD, type TwinTone } from '../twinLevel'
import { ToneDot } from './twin/ToneDot'

/** Status yang diberi titik di tombol lantai (lantai bermasalah). ok dan empty tanpa titik. */
const PROBLEM: ReadonlySet<TwinTone> = new Set(['warn', 'down', 'offline'])

// Tombol ganti lantai, lantai tertinggi di atas (pola umum peta indoor).
// `inline`: dirender di dalam rail vertikal kanan peta (mode edit desktop, tepat di bawah tombol Home/Kompas/3D).
// `right` (px): menggeser rail ke kiri kartu detail; `below` (px): mulai di bawah kontrol atas.
// `mobileEdit`: editor ponsel, di bawah bilah atas (52 + 12 + jarak) dan menyisakan ruang untuk dok alat di bawah.
// `side="left"`: mode lihat desktop dengan panel tersembunyi (chip lantai ada di panel saat panel tampil); kanan dipakai kartu detail.
// `tones` (opsional): status per level lantai (Floor.level). Lantai warn/down/offline diberi titik status kecil di pojok tombol
// dan kata statusnya ditambahkan ke aria-label ("Lantai 2: Lab, Mati"); awalan "Lantai N: nama" tetap.
export default function FloorSwitcher({ floors, right, below, mobileEdit, side, inline, tones }: { floors: Floor[]; right?: number; below?: number; mobileEdit?: boolean; side?: 'left'; inline?: boolean; tones?: Readonly<Record<number, TwinTone>> }) {
  const level = useMapStore((s) => s.level)
  const setLevel = useMapStore((s) => s.setLevel)
  const phone = usePhone()
  const deskRail = inline || (!phone && !mobileEdit && side !== 'left')
  const listRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const rafRef = useRef(0)
  const placeRef = useRef<(instant?: boolean) => void>(() => {})

  placeRef.current = (instant = false) => {
    const list = listRef.current
    const pill = pillRef.current
    if (!list || !pill) return
    const sel = list.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!sel || !sel.offsetHeight) {
      pill.style.opacity = '0'
      delete list.dataset.floorReady
      delete pill.dataset.glideAnim
      return
    }
    if (instant) delete pill.dataset.glideAnim
    pill.style.width = `${sel.offsetWidth}px`
    pill.style.height = `${sel.offsetHeight}px`
    pill.style.transform = `translate3d(${sel.offsetLeft}px, ${sel.offsetTop}px, 0)`
    pill.style.opacity = '1'
    if (list.dataset.floorReady === undefined || instant) {
      list.dataset.floorReady = ''
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0
        pill.dataset.glideAnim = ''
      })
    }
  }

  useLayoutEffect(() => {
    placeRef.current(false)
  }, [level, floors.length, deskRail])

  useEffect(() => {
    const list = listRef.current
    if (!list || typeof ResizeObserver !== 'function') return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current) }
    let lastW = list.getBoundingClientRect().width
    let lastH = list.getBoundingClientRect().height
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      const w = r ? r.width : list.getBoundingClientRect().width
      const h = r ? r.height : list.getBoundingClientRect().height
      if (Math.abs(w - lastW) < 0.5 && Math.abs(h - lastH) < 0.5) return
      lastW = w
      lastH = h
      placeRef.current(true)
    })
    ro.observe(list)
    return () => {
      ro.disconnect()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        const val = Number(fd.get('level'))
        if (Number.isFinite(val)) setLevel(val)
      }}
      {...webmcpFormProps({
        name: 'switch_floor',
        description: 'Switch the active building floor level on the indoor campus map.',
        autoSubmit: true,
      })}
      // inline: di dalam rail kanan mode edit desktop; mode lihat desktop sejajar di top-4 right-4 (w-10); ponsel melayang di kiri
      className={inline
        ? 'pointer-events-auto flex min-h-0 w-10 flex-initial flex-col overflow-hidden rounded-panel border border-line bg-surface text-fg shadow-popover'
        : cn(
            'absolute z-6 flex flex-col overflow-hidden border border-line bg-surface text-fg shadow-popover',
            mobileEdit
              ? 'right-3 rounded-pill'
              : side === 'left'
                ? 'top-1/2 left-4 max-h-7/10 -translate-y-1/2 rounded-pill'
                : phone
                  ? 'top-17 left-4 rounded-pill'
                  : 'top-4 right-4 w-10 rounded-panel',
          )}
      style={
        inline
          ? undefined
          : mobileEdit
            ? { top: 76, translate: 'none', maxHeight: 'min(calc(100% - 5.75rem), max(calc(100% - 76px - 13rem), 5.75rem))' }
            : right === undefined
              ? phone
                ? { maxHeight: 'min(calc(100% - 5.25rem), max(2.75rem, calc(100% - 7.5rem)))' }
                : side === 'left'
                  ? undefined
                  : { maxHeight: 'max(calc(100% - 316px), 5.75rem)' }
              : below
                ? { right, top: below, translate: 'none', maxHeight: `max(calc(100% - ${below + 156}px), 5.75rem)` }
                : { right, maxHeight: 'max(calc(100% - 316px), 5.75rem)' }
      }
    >
      <select
        name="level"
        value={level}
        onChange={(e) => setLevel(Number(e.target.value))}
        aria-label="Pilih lantai"
        className="sr-only"
        {...webmcpParamProps('Zero-based floor level index (0 = floor 1, 1 = floor 2, etc.).')}
      >
        {floors.map((f) => (
          <option key={f.level} value={f.level}>
            {f.level + 1} - {f.name}
          </option>
        ))}
      </select>
      {/* Judul rail: kata "Lantai" di atas nomor (bukan tombol, tidak ikut gulir) */}
      <span aria-hidden="true" data-floor-heading="" className={cn('block shrink-0 text-center text-caption text-fg-muted select-none', deskRail ? 'border-b border-line py-1' : 'px-1 pt-2')}>
        Lantai
      </span>
      <div ref={listRef} className={cn('relative isolate flex min-h-0 flex-col overflow-y-auto', deskRail ? 'divide-y divide-line' : 'gap-1 p-1')}>
      <span aria-hidden="true" data-floor-pill="" ref={pillRef} className={cn('ui-nav-pill pointer-events-none absolute top-0 left-0 -z-10 bg-action opacity-0', !deskRail && 'rounded-pill')} />
      {/* native: ubin lantai (segmen bergaya, aria-pressed) */}
      {[...floors].reverse().map((f) => {
        const tone = tones?.[f.level]
        const word = tone && PROBLEM.has(tone) ? TONE_WORD[tone] : ''
        return (
        <button
          key={f.level}
          type="button"
          aria-label={`Lantai ${f.level + 1}: ${f.name}${word ? `, ${word}` : ''}`}
          aria-pressed={f.level === level}
          className={cn(
            deskRail ? 'w-full h-9 coarse:h-11 focus-visible:-outline-offset-2' : 'w-9 h-9 rounded-pill coarse:w-11 coarse:h-11 focus-visible:outline-offset-2',
            'relative shrink-0 cursor-pointer tabular-nums transition-colors duration-fast ease-out ui-press focus-visible:outline-2 focus-visible:outline-interactive text-caption font-emphasis',
            f.level === level ? 'bg-action text-on-action hover:bg-action-hover' : 'bg-transparent text-fg-muted hover:text-fg hover:bg-surface-subtle active:bg-surface-active',
          )}
          onClick={() => setLevel(f.level)}
          title={word ? `${f.name}, ${word}` : f.name}
        >
          {f.level + 1}
          {tone && word && <ToneDot tone={tone} className={cn('absolute top-1 right-1', tone !== 'offline' && 'ring-2 ring-surface')} />}
        </button>
        )
      })}
      </div>
    </form>
  )
}

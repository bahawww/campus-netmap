import { useEffect, useState } from 'react'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { SlidersHorizontal, X } from '../icons'
import { TelemetryControls } from './TelemetryControls'
import { cx } from '../ui'
import { BOOKMARK_MAX, VIEW_MODES, type CamBookmark, type TwinViewState, type ViewMode } from './twin3d'
import { DEFAULT_SECTION, type SectionAxis, type SectionState } from './twin3dSection'
import { TwinViewBar } from './TwinViewBar'
import { EXPLODE_MAX } from '../links'

const MOBILE_MQ = '(max-width: 700px)'
const isMobileViewport = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(MOBILE_MQ).matches

const btn = 'h-7 rounded-ctl px-2 text-micro font-title text-(--color-fg) hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) disabled:opacity-40 pointer-coarse:h-9 pointer-coarse:px-2.5'
const onBtn = 'bg-(--color-accent) text-(--color-bg) hover:bg-(--color-accent)'
const AXES: { key: SectionAxis; label: string; title: string }[] = [
  { key: 'x', label: 'X', title: 'Bidang potong sumbu X (timur–barat)' },
  { key: 'y', label: 'Y', title: 'Bidang potong sumbu Y (utara–selatan)' },
  { key: 'z', label: 'Z', title: 'Bidang potong sumbu Z (elevasi)' },
]

// Kontrol Digital Twin 3D: mode tampilan lantai, slider terurai, bidang potong X/Y/Z, penggaris 3D, bookmark kamera, putar 360.
// Di desktop melayang di samping tombol 2D/3D; di mobile (<= 700px) terlipat menjadi pil ringkas dan membuka bottom sheet agar kanvas 3D lega.
export function Twin3dControls({ mode, onMode, explode, onExplode, bookmarks, onSave, onGo, onRemove, onCapture, orbiting, onOrbit, section = DEFAULT_SECTION, onSection, onResetSection, rulerActive, onRuler, tourActive = false, incidentCount = 0, onTour, mobileOffsetTop = false, defaultOpen, className, style }: {
  mode: ViewMode; onMode: (m: ViewMode) => void
  explode: number; onExplode: (k: number) => void
  bookmarks: CamBookmark[]; onSave: () => void; onGo: (b: CamBookmark) => void; onRemove: (id: string) => void
  onCapture?: () => TwinViewState | null
  orbiting: boolean; onOrbit: () => void
  section?: SectionState; onSection?: (s: SectionState) => void; onResetSection?: () => void
  rulerActive?: boolean; onRuler?: () => void
  tourActive?: boolean; incidentCount?: number; onTour?: () => void
  mobileOffsetTop?: boolean
  defaultOpen?: boolean
  className?: string
  style?: React.CSSProperties // geser kiri panel Properti saat edit (desktop)
}) {
  const [mobile, setMobile] = useState(isMobileViewport)
  const [open, setOpen] = useState(() => defaultOpen ?? !isMobileViewport())

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(MOBILE_MQ)
    const sync = () => {
      const next = mq.matches
      setMobile(next)
      setOpen(defaultOpen ?? !next)
    }
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [defaultOpen])

  useEffect(() => {
    if (!mobile || !open) return
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobile, open])

  const upd = (patch: Partial<SectionState>) => onSection?.({ ...section, ...patch })
  const updAxis = (ax: SectionAxis, patch: Partial<SectionState['x']>) => onSection?.({ ...section, [ax]: { ...section[ax], ...patch } })
  const hasActive = orbiting || section.active || !!rulerActive || tourActive || mode !== 'terurai'
  const handleGo = (b: CamBookmark) => {
    onGo(b)
    if (mobile) setOpen(false)
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-expanded={false}
        aria-label="Kontrol 3D"
        title="Buka kontrol 3D"
        onClick={() => setOpen(true)}
        className={cx(
          'map-float inline-flex h-10 cursor-pointer items-center gap-1.5 px-3 text-caption font-title text-(--color-fg) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-(--color-accent) pointer-coarse:min-h-11',
          mobile ? cx('absolute z-6', mobileOffsetTop ? 'top-45 left-39' : 'top-3 left-3') : cx('absolute z-2', className),
          hasActive && 'border-(--color-accent)',
        )}
        style={mobile ? undefined : style}
      >
        <SlidersHorizontal aria-hidden="true" className="size-4 shrink-0" />
        <span>Kontrol 3D</span>
        {hasActive && <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--color-accent)" />}
      </button>
    )
  }

  return (
    <div
      className={mobile
        ? 'map-float enter absolute inset-x-2 bottom-2 z-10 flex max-h-[min(65dvh,calc(100%-1rem))] flex-col gap-2 overflow-y-auto p-3 text-caption text-(--color-fg)'
        : cx('map-float absolute z-2 flex max-h-[calc(100%-7.5rem)] max-w-[calc(100%-5rem)] flex-col gap-1.5 overflow-y-auto p-2 text-caption text-(--color-fg)', className)}
      style={mobile ? undefined : style}
      role="group"
      aria-label="Kontrol 3D"
    >
      <div className="flex items-center justify-between gap-2">
        <SegmentedControl size="sm" label="Mode tampilan lantai" value={mode} onChange={(v) => onMode(v as ViewMode)}>
          {VIEW_MODES.map((m) => <SegmentedControlItem key={m.value} value={m.value} label={m.label} />)}
        </SegmentedControl>
        <button
          type="button"
          aria-label="Tutup kontrol 3D"
          title="Sembunyikan kontrol 3D"
          onClick={() => setOpen(false)}
          className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-ctl text-(--color-muted) hover:bg-(--color-surface-2) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) pointer-coarse:min-h-9 pointer-coarse:min-w-9"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <label className="flex items-center gap-2 text-micro text-(--color-muted)">
        <span className="shrink-0">Terurai</span>
        <input type="range" min={0} max={EXPLODE_MAX} step={0.05} value={explode} onChange={(e) => onExplode(Number(e.target.value))} aria-label="Jarak antar lantai (E untuk ganti preset)" title="Jarak antar lantai (tombol E ganti preset)" className="w-28 cursor-pointer accent-(--color-accent) max-[700px]:w-auto max-[700px]:min-w-0 max-[700px]:flex-1" />
        <kbd className="rounded-ctl border border-(--color-border) px-1 font-mono max-[700px]:hidden">E</kbd>
      </label>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          className={btn}
          onClick={() => {
            onOrbit()
            if (mobile && !orbiting) setOpen(false)
          }}
          aria-pressed={orbiting}
          title="Putar kamera 360° (berhenti saat peta disentuh)"
        >
          {orbiting ? 'Berhenti' : 'Putar 360'}
        </button>
        {onTour && (
          <button
            type="button"
            className={cx(btn, tourActive && onBtn)}
            onClick={() => {
              onTour()
              if (mobile && !tourActive) setOpen(false)
            }}
            aria-pressed={tourActive}
            title="Tur otomatis kamera ke tiap perangkat bermasalah"
          >
            {tourActive ? 'Hentikan tur' : incidentCount ? `Tur insiden (${incidentCount})` : 'Tur insiden'}
          </button>
        )}
        {onSection && (
          <button type="button" className={cx(btn, section.active && onBtn)} onClick={() => upd({ active: !section.active })} aria-pressed={section.active} aria-label="Bidang potong" title="Aktifkan bidang potong X/Y/Z (Esc untuk matikan)">Bidang potong</button>
        )}
        {onRuler && (
          <button
            type="button"
            className={cx(btn, rulerActive && onBtn)}
            onClick={() => {
              onRuler()
              if (mobile && !rulerActive) setOpen(false)
            }}
            aria-pressed={!!rulerActive}
            title="Ukur jarak 3D titik ke titik (Esc untuk batal)"
          >
            Ukur 3D
          </button>
        )}
        <button type="button" className={btn} onClick={onSave} disabled={bookmarks.length >= BOOKMARK_MAX} title={bookmarks.length >= BOOKMARK_MAX ? `Maksimal ${BOOKMARK_MAX} sudut` : 'Simpan sudut kamera sekarang'}>+ Sudut</button>
        {bookmarks.map((b) => (
          <span key={b.id} className="inline-flex items-center overflow-hidden rounded-ctl bg-(--color-surface-2)">
            <button type="button" className={btn} onClick={() => handleGo(b)} title="Pulihkan sudut kamera">{b.name}</button>
            <button type="button" className="h-7 px-1 text-micro text-(--color-muted) hover:text-(--color-error) pointer-coarse:h-9 pointer-coarse:px-2" onClick={() => onRemove(b.id)} aria-label={`Hapus ${b.name}`}>×</button>
          </span>
        ))}
      </div>
      {section.active && onSection && (
        <div className="flex flex-col gap-1 border-t border-(--color-border) pt-1.5" role="group" aria-label="Bidang potong 3D">
          <div className="flex items-center justify-between gap-1">
            <button type="button" className={cx(btn, section.box && onBtn)} onClick={() => upd({ box: !section.box })} aria-pressed={section.box} title="Mode kotak potong (rentang min–maks)">Kotak</button>
            <button type="button" className={btn} onClick={onResetSection ?? (() => upd({ active: false }))} title="Matikan bidang potong (Esc)">Reset</button>
          </div>
          {AXES.map(({ key, label, title }) => {
            const r = section[key]
            return (
              <div key={key} className="flex items-center gap-1.5 text-micro">
                <button type="button" className={cx(btn, 'w-6 px-0 text-center', r.on && onBtn)} onClick={() => updAxis(key, { on: !r.on })} aria-pressed={r.on} aria-label={`Potong sumbu ${label}`} title={title}>{label}</button>
                {section.box && (
                  <input type="range" min={0} max={1} step={0.01} disabled={!r.on} value={r.min} onChange={(e) => updAxis(key, { min: Math.min(Number(e.target.value), r.max - 0.02) })} aria-label={`Batas bawah sumbu ${label}`} className="w-16 cursor-pointer accent-(--color-accent) disabled:opacity-40 max-[700px]:w-auto max-[700px]:min-w-0 max-[700px]:flex-1" />
                )}
                <input type="range" min={0} max={1} step={0.01} disabled={!r.on} value={r.max} onChange={(e) => updAxis(key, { max: Math.max(Number(e.target.value), section.box ? r.min + 0.02 : 0) })} aria-label={`Batas potong sumbu ${label}`} className={cx(section.box ? 'w-16' : 'w-28', 'cursor-pointer accent-(--color-accent) disabled:opacity-40 max-[700px]:w-auto max-[700px]:min-w-0 max-[700px]:flex-1')} />
              </div>
            )
          })}
        </div>
      )}
      <div className="border-t border-(--color-border) pt-1.5">
        <TelemetryControls compact />
      </div>
      {onCapture && <TwinViewBar onCapture={onCapture} onGo={handleGo} />}
    </div>
  )
}

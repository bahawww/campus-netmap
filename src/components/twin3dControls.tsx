import { useEffect, useRef, useState } from 'react'
import { useMapStore } from '../store'
import { SlidersHorizontal, X } from '../icons'
import { TelemetryControls } from './TelemetryControls'
import { refocus } from './refocus'
import { BOOKMARK_MAX, VIEW_MODES, type CamBookmark, type TraceSel, type TwinViewState, type ViewMode } from './twin3d'
import { DEFAULT_SECTION, type SectionAxis, type SectionState } from './twin3dSection'
import { TwinViewBar } from './TwinViewBar'
import { EXPLODE_MAX } from '../links'
import { cn } from '../ui/cn'
import { SegmentedControl, SegmentedControlItem } from '../ui'

const MOBILE_MQ = '(max-width: 700px)'
const isMobileViewport = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(MOBILE_MQ).matches

// Aksi = pil sekunder (isian netral, radius pil), bukan teks polos. Aktif: warna dan latar aksen (hover tetap)
const BTN = 'h-ctl-sm rounded-pill px-3 coarse:px-4 text-caption font-emphasis focus-visible:outline-2 focus-visible:outline-interactive disabled:opacity-40'
const btn = (on?: boolean) => cn(BTN, on ? 'text-interactive bg-surface-selected hover:bg-surface-selected' : 'text-fg bg-surface-subtle hover:bg-surface-hover')
// Permukaan padat chrome peta (tanpa kaca/blur); panel dan lembar memakainya langsung, pil pembuka memakai nm-material
const FLOAT = 'rounded-card border border-line bg-surface text-fg shadow-popover'
const AXES: { key: SectionAxis; label: string; title: string }[] = [
  { key: 'x', label: 'X', title: 'Bidang potong sumbu X (timur–barat)' },
  { key: 'y', label: 'Y', title: 'Bidang potong sumbu Y (utara–selatan)' },
  { key: 'z', label: 'Z', title: 'Bidang potong sumbu Z (elevasi)' },
]

// Kontrol Digital Twin 3D: mode tampilan lantai, slider terurai, bidang potong X/Y/Z, penggaris 3D, bookmark kamera, putar 360.
// Di desktop melayang di samping tombol 2D/3D; di mobile (<= 700px) terlipat menjadi pil ringkas dan membuka bottom sheet agar kanvas 3D lega.
export function Twin3dControls({ mode, onMode, explode, onExplode, bookmarks, onSave, onGo, onRemove, onCapture, orbiting, onOrbit, section = DEFAULT_SECTION, onSection, onResetSection, rulerActive, onRuler, tourActive = false, traceSel = null, incidentCount = 0, onTour, mobileOffsetTop = false, defaultOpen, className, style }: {
  mode: ViewMode; onMode: (m: ViewMode) => void
  explode: number; onExplode: (k: number) => void
  bookmarks: CamBookmark[]; onSave: () => void; onGo: (b: CamBookmark) => void; onRemove: (id: string) => void
  onCapture?: () => TwinViewState | null
  orbiting: boolean; onOrbit: () => void
  section?: SectionState; onSection?: (s: SectionState) => void; onResetSection?: () => void
  rulerActive?: boolean; onRuler?: () => void
  tourActive?: boolean; traceSel?: TraceSel | null; incidentCount?: number; onTour?: () => void
  mobileOffsetTop?: boolean
  defaultOpen?: boolean
  className?: string
  style?: React.CSSProperties // geser kiri panel Properti saat edit (desktop)
}) {
  const [mobile, setMobile] = useState(isMobileViewport)
  // Masuk 3D: panel tertutup (pil 'Kontrol 3D'), tidak langsung menutupi gedung
  const [open, setOpen] = useState(() => defaultOpen ?? false)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(MOBILE_MQ)
    const sync = () => {
      const next = mq.matches
      setMobile(next)
      setOpen(defaultOpen ?? false)
    }
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [defaultOpen])

  // Panel dilepas dari DOM saat ditutup: fokus kembali ke pil "Kontrol 3D" yang membukanya
  const pillRef = useRef<HTMLButtonElement>(null)
  const close = () => { setOpen(false); requestAnimationFrame(() => pillRef.current?.focus()) }
  const closeRef = useRef(close)
  closeRef.current = close
  // Escape menutup panel (desktop dan ponsel). Bidang potong / penggaris memakai Escape sendiri, dan pilihan perangkat dilepas lebih dulu oleh halaman.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return
      if (section.active || rulerActive || tourActive || traceSel || useMapStore.getState().selectedId) return
      e.preventDefault()
      closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, section.active, rulerActive, tourActive, traceSel])

  const upd = (patch: Partial<SectionState>) => onSection?.({ ...section, ...patch })
  const updAxis = (ax: SectionAxis, patch: Partial<SectionState['x']>) => onSection?.({ ...section, [ax]: { ...section[ax], ...patch } })
  const toggleBox = () => {
    if (section.box) { upd({ box: false }); return }
    const clampAxis = (r: SectionState['x']) => {
      const max = Math.max(0.02, r.max)
      return { ...r, max, min: Math.min(r.min, max - 0.02) }
    }
    onSection?.({
      ...section,
      box: true,
      x: clampAxis(section.x),
      y: clampAxis(section.y),
      z: clampAxis(section.z),
    })
  }
  const hasActive = orbiting || section.active || !!rulerActive || tourActive || mode !== 'terurai'
  const handleGo = (b: CamBookmark) => {
    onGo(b)
    if (mobile) setOpen(false)
  }

  if (!open) {
    // native: pil padat pembuka panel, bukan tombol aksi biasa
    return (
      <button
        ref={pillRef}
        type="button"
        aria-expanded={false}
        aria-label="Kontrol 3D"
        title="Buka kontrol 3D"
        onClick={() => { setOpen(true); refocus('[aria-label="Tutup kontrol 3D"]') }}
        className={cn(
          'text-caption font-emphasis rounded-pill border border-line bg-surface text-fg hover:bg-surface-subtle',
          'inline-flex h-8 coarse:min-h-11 cursor-pointer items-center gap-2 px-3 transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-interactive',
          mobile ? cn('absolute z-6', mobileOffsetTop ? 'top-45 left-39' : 'top-16 phone:top-16 right-4') : 'absolute z-2',
          !mobile && className,
        )}
        style={mobile ? undefined : style}
      >
        <SlidersHorizontal aria-hidden="true" className="w-4 h-4 shrink-0" />
        <span>Kontrol 3D</span>
        {hasActive && <span aria-hidden="true" className="w-2 h-2 shrink-0 rounded-pill bg-interactive" />}
      </button>
    )
  }

  return (
    <div
      className={mobile
        ? cn('enter text-caption', FLOAT, 'absolute inset-x-2 bottom-2 z-10 flex flex-col gap-2 overflow-y-auto p-3')
        : cn('text-caption', FLOAT, 'absolute z-2 flex flex-col gap-2 overflow-y-auto p-3', className)}
      style={mobile ? { maxHeight: 'min(65dvh, 100% - 1rem)' } : { maxHeight: 'calc(100% - 7.5rem)', maxWidth: 'calc(100% - 5rem)', ...style }}
      role="group"
      aria-label="Kontrol 3D"
    >
      <div className="flex items-center justify-between gap-2">
        <SegmentedControl size="sm" label="Mode tampilan lantai" value={mode} onChange={(v) => onMode(v as ViewMode)}>
          {VIEW_MODES.map((m) => <SegmentedControlItem key={m.value} value={m.value} label={m.label} />)}
        </SegmentedControl>
        {/* native: tombol ikon kecil di baris segmen; chip bilah alat (btn) di bawah juga tetap native */}
        <button
          type="button"
          aria-label="Tutup kontrol 3D"
          title="Sembunyikan kontrol 3D"
          onClick={close}
          className="inline-flex h-ctl-sm w-7 coarse:w-11 shrink-0 cursor-pointer items-center justify-center rounded-pill text-fg-muted hover:bg-surface-subtle hover:text-fg focus-visible:outline-2 focus-visible:outline-interactive"
        >
          <X aria-hidden="true" size={16} />
        </button>
      </div>
      <label className="text-caption flex items-center gap-2 text-fg-muted">
        <span className="shrink-0">Jarak lantai</span>
        <input type="range" min={0} max={EXPLODE_MAX} step={0.05} value={explode} onChange={(e) => onExplode(Number(e.target.value))} aria-label="Jarak antar lantai (E untuk ganti preset)" title="Jarak antar lantai (tombol E ganti preset)" className="cursor-pointer accent-accent w-28 phone:w-auto phone:min-w-0 phone:flex-1" />
      </label>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          className={btn(orbiting)}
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
            className={btn(tourActive)}
            onClick={() => {
              onTour()
              if (mobile && !tourActive) setOpen(false)
            }}
            aria-pressed={tourActive}
            title="Tur otomatis kamera ke tiap perangkat bermasalah"
          >
            {tourActive ? 'Hentikan tur' : incidentCount ? `Tur insiden, ${incidentCount} perangkat` : 'Tur insiden'}
          </button>
        )}
        {onSection && (
          <button type="button" className={btn(section.active)} onClick={() => upd({ active: !section.active })} aria-pressed={section.active} aria-label="Bidang potong" title="Aktifkan bidang potong X/Y/Z (Esc untuk matikan)">Bidang potong</button>
        )}
        {onRuler && (
          <button
            type="button"
            className={btn(rulerActive)}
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
        <button type="button" className={btn()} onClick={onSave} disabled={bookmarks.length >= BOOKMARK_MAX} title={bookmarks.length >= BOOKMARK_MAX ? `Maksimal ${BOOKMARK_MAX} sudut` : 'Simpan sudut kamera sekarang'}>+ Sudut</button>
        {bookmarks.map((b) => (
          <span key={b.id} className="inline-flex items-center overflow-hidden rounded-pill bg-surface-subtle">
            <button type="button" className={btn()} onClick={() => handleGo(b)} title="Pulihkan sudut kamera">{b.name}</button>
            <button type="button" className="h-ctl-sm coarse:min-w-11 px-1 coarse:px-2 text-caption text-fg-muted hover:text-status-danger" onClick={() => onRemove(b.id)} aria-label={`Hapus ${b.name}`}>×</button>
          </span>
        ))}
      </div>
      {section.active && onSection && (
        <div className="flex flex-col gap-1 border-t border-line pt-2" role="group" aria-label="Bidang potong 3D">
          <div className="flex items-center justify-between gap-1">
            <button type="button" className={btn(section.box)} onClick={toggleBox} aria-pressed={section.box} title="Mode kotak potong (rentang min–maks)">Kotak</button>
            <button type="button" className={btn()} onClick={onResetSection ?? (() => upd({ active: false }))} title="Matikan bidang potong (Esc)">Reset</button>
          </div>
          {AXES.map(({ key, label, title }) => {
            const r = section[key]
            return (
              <div key={key} className="flex items-center gap-2 text-caption">
                <button type="button" className={cn(btn(r.on), 'text-center')} style={{ minWidth: 'var(--size-element-sm)' }} onClick={() => updAxis(key, { on: !r.on })} aria-pressed={r.on} aria-label={`Potong sumbu ${label}`} title={title}>{label}</button>
                {section.box && (
                  <input type="range" min={0} max={1} step={0.01} disabled={!r.on} value={r.min} onChange={(e) => updAxis(key, { min: Math.min(Number(e.target.value), r.max - 0.02) })} aria-label={`Batas bawah sumbu ${label}`} className="cursor-pointer accent-accent phone:min-w-0 phone:flex-1 w-16 phone:w-auto disabled:opacity-40" />
                )}
                <input type="range" min={0} max={1} step={0.01} disabled={!r.on} value={r.max} onChange={(e) => updAxis(key, { max: Math.max(Number(e.target.value), section.box ? r.min + 0.02 : 0) })} aria-label={`Batas potong sumbu ${label}`} className={cn('cursor-pointer accent-accent phone:min-w-0 phone:flex-1 disabled:opacity-40', !section.box && 'w-28 phone:w-auto', section.box && 'w-16 phone:w-auto')} />
              </div>
            )
          })}
        </div>
      )}
      <div className="border-t border-line pt-2">
        <TelemetryControls compact />
      </div>
      {onCapture && <TwinViewBar onCapture={onCapture} onGo={handleGo} />}
    </div>
  )
}

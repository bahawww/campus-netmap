import { useEffect, useRef, useState } from 'react'
import { useMapStore } from '../store'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { SlidersHorizontal, X } from '../icons'
import { TelemetryControls } from './TelemetryControls'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { t, fw, u, withClass } from '../styles/ui'
import { mf } from './mapFloat'
import { refocus } from './refocus'
import { BOOKMARK_MAX, VIEW_MODES, type CamBookmark, type TwinViewState, type ViewMode } from './twin3d'
import { DEFAULT_SECTION, type SectionAxis, type SectionState } from './twin3dSection'
import { TwinViewBar } from './TwinViewBar'
import { EXPLODE_MAX } from '../links'

const MOBILE_MQ = '(max-width: 700px)'
const isMobileViewport = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(MOBILE_MQ).matches

const MOBILE = '@media (width < 700px)'
const outline = {
  outlineStyle: { default: null, ':focus-visible': 'solid' },
  outlineWidth: { default: null, ':focus-visible': 2 },
  outlineColor: { default: null, ':focus-visible': c.accent },
} as const
// Satu objek per properti: bg/warna tombol aktif (onBtn) dan hover-nya digabung di sini
const styles = stylex.create({
  btn: {
    height: r.ctlSmH,
    borderRadius: r.ctl,
    paddingInline: { default: '0.5rem', [bp.coarse]: '0.75rem' },
    color: c.fg,
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface2 } },
    ...outline,
    opacity: { default: null, ':disabled': 0.4 },
  },
  // Meniru urutan CSS Tailwind lama: warna teks tetap c.fg (text-bg kalah) dan hover tetap surface2; w-6 menang, px-0 kalah dari px-2
  onBtn: { backgroundColor: { default: c.accent, ':hover': { default: c.accent, [bp.hover]: c.surface2 } } },
  axisBtn: { minWidth: r.ctlSmH, textAlign: 'center' },
  open: {
    display: 'inline-flex',
    height: '2.5rem',
    minHeight: { default: null, [bp.coarse]: '2.75rem' },
    cursor: 'pointer',
    alignItems: 'center',
    gap: '0.375rem',
    paddingInline: '0.75rem',
    color: c.fg,
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    ...outline,
  },
  openActive: { borderColor: c.accent },
  openMobile: { position: 'absolute', zIndex: 6, top: '0.75rem', left: '0.75rem' },
  openMobileTop: { top: '11.25rem', left: '9.75rem' },
  openDesktop: { position: 'absolute', zIndex: 2 },
  icon: { width: 16, height: 16, flexShrink: 0 },
  dot: { width: 8, height: 8, flexShrink: 0, borderRadius: r.pill, backgroundColor: c.accent },
  sheet: {
    position: 'absolute',
    insetInline: '0.5rem',
    bottom: '0.5rem',
    zIndex: 10,
    display: 'flex',
    maxHeight: 'min(65dvh,100% - 1rem)',
    flexDirection: 'column',
    gap: '0.5rem',
    overflowY: 'auto',
    padding: '0.75rem',
    color: c.fg,
  },
  panel: {
    position: 'absolute',
    zIndex: 2,
    display: 'flex',
    maxHeight: 'calc(100% - 7.5rem)',
    maxWidth: 'calc(100% - 5rem)',
    flexDirection: 'column',
    gap: '0.5rem',
    overflowY: 'auto',
    padding: '0.75rem',
    color: c.fg,
  },
  head: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
  close: {
    display: 'inline-flex',
    width: r.ctlSmH,
    height: r.ctlSmH,
    flexShrink: 0,
    cursor: 'pointer',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: r.ctl,
    color: { default: c.muted, ':hover': { default: c.muted, [bp.hover]: c.fg } },
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface2 } },
    ...outline,
  },
  closeIcon: { width: 16, height: 16 },
  explode: { display: 'flex', alignItems: 'center', gap: '0.5rem', color: c.muted },
  noShrink: { flexShrink: 0 },
  range: {
    cursor: 'pointer',
    accentColor: c.accent,
    width: { default: '7rem', [MOBILE]: 'auto' },
    minWidth: { default: null, [MOBILE]: 0 },
    flex: { default: null, [MOBILE]: 1 },
  },
  rangeBox: { width: { default: '4rem', [MOBILE]: 'auto' } },
  rangeOff: { opacity: { default: null, ':disabled': 0.4 } },
  kbd: {
    borderRadius: r.chip,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: c.border,
    paddingInline: '0.25rem',
    fontFamily: 'var(--font-mono)',
    display: { default: null, [MOBILE]: 'none' },
  },
  wrap: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.25rem' },
  chip: { display: 'inline-flex', alignItems: 'center', overflow: 'hidden', borderRadius: r.ctl, backgroundColor: c.surface2 },
  del: {
    height: r.ctlSmH,
    minWidth: { default: null, [bp.coarse]: r.ctlSmH },
    paddingInline: { default: '0.25rem', [bp.coarse]: '0.5rem' },
    color: { default: c.muted, ':hover': { default: c.muted, [bp.hover]: c.error } },
  },
  section: { display: 'flex', flexDirection: 'column', gap: '0.25rem', borderTopWidth: 1, borderTopStyle: 'solid', borderColor: c.border, paddingTop: '0.375rem' },
  sectionHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.25rem' },
  axis: { display: 'flex', alignItems: 'center', gap: '0.375rem' },
  tele: { borderTopWidth: 1, borderTopStyle: 'solid', borderColor: c.border, paddingTop: '0.375rem' },
})
const AXES: { key: SectionAxis; label: string; title: string }[] = [
  { key: 'x', label: 'X', title: 'Bidang potong sumbu X (timur–barat)' },
  { key: 'y', label: 'Y', title: 'Bidang potong sumbu Y (utara–selatan)' },
  { key: 'z', label: 'Z', title: 'Bidang potong sumbu Z (elevasi)' },
]

// Kontrol Digital Twin 3D: mode tampilan lantai, slider terurai, bidang potong X/Y/Z, penggaris 3D, bookmark kamera, putar 360.
// Di desktop melayang di samping tombol 2D/3D; di mobile (<= 700px) terlipat menjadi pil ringkas dan membuka bottom sheet agar kanvas 3D lega.
export function Twin3dControls({ mode, onMode, explode, onExplode, bookmarks, onSave, onGo, onRemove, onCapture, orbiting, onOrbit, section = DEFAULT_SECTION, onSection, onResetSection, rulerActive, onRuler, tourActive = false, incidentCount = 0, onTour, mobileOffsetTop = false, defaultOpen, className, xstyle, style }: {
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
  xstyle?: stylex.StyleXStyles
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
      if (section.active || rulerActive || useMapStore.getState().selectedId) return
      e.preventDefault()
      closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, section.active, rulerActive])

  const upd = (patch: Partial<SectionState>) => onSection?.({ ...section, ...patch })
  const updAxis = (ax: SectionAxis, patch: Partial<SectionState['x']>) => onSection?.({ ...section, [ax]: { ...section[ax], ...patch } })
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
        {...withClass(['nm-material nm-float-hover', !mobile && className].filter(Boolean).join(' '), stylex.props(
          t.caption, fw.title, mf.float, mf.press, mf.pill, styles.open,
          hasActive && styles.openActive,
          mobile ? [styles.openMobile, mobileOffsetTop && styles.openMobileTop] : [styles.openDesktop, xstyle],
        ))}
        style={mobile ? undefined : style}
      >
        <SlidersHorizontal aria-hidden="true" {...stylex.props(styles.icon)} />
        <span>Kontrol 3D</span>
        {hasActive && <span aria-hidden="true" {...stylex.props(styles.dot)} />}
      </button>
    )
  }

  return (
    <div
      {...(mobile
        ? withClass('nm-material', stylex.props(u.enter, t.caption, mf.float, styles.sheet))
        : withClass(className ? `nm-material ${className}` : 'nm-material', stylex.props(t.caption, mf.float, styles.panel, xstyle)))}
      style={mobile ? undefined : style}
      role="group"
      aria-label="Kontrol 3D"
    >
      <div {...stylex.props(styles.head)}>
        <SegmentedControl size="sm" label="Mode tampilan lantai" value={mode} onChange={(v) => onMode(v as ViewMode)}>
          {VIEW_MODES.map((m) => <SegmentedControlItem key={m.value} value={m.value} label={m.label} />)}
        </SegmentedControl>
        {/* native: tombol ikon kecil di baris segmen; chip bilah alat (btn) di bawah juga tetap native */}
        <button
          type="button"
          aria-label="Tutup kontrol 3D"
          title="Sembunyikan kontrol 3D"
          onClick={close}
          {...stylex.props(styles.close)}
        >
          <X aria-hidden="true" size={16} />
        </button>
      </div>
      <label {...stylex.props(t.micro, styles.explode)}>
        <span {...stylex.props(styles.noShrink)}>Terurai</span>
        <input type="range" min={0} max={EXPLODE_MAX} step={0.05} value={explode} onChange={(e) => onExplode(Number(e.target.value))} aria-label="Jarak antar lantai (E untuk ganti preset)" title="Jarak antar lantai (tombol E ganti preset)" {...stylex.props(styles.range)} />
        <kbd {...stylex.props(styles.kbd)}>E</kbd>
      </label>
      <div {...stylex.props(styles.wrap)}>
        <button
          type="button"
          {...stylex.props(styles.btn, t.micro, fw.title)}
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
            {...stylex.props(styles.btn, t.micro, fw.title, tourActive && styles.onBtn)}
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
          <button type="button" {...stylex.props(styles.btn, t.micro, fw.title, section.active && styles.onBtn)} onClick={() => upd({ active: !section.active })} aria-pressed={section.active} aria-label="Bidang potong" title="Aktifkan bidang potong X/Y/Z (Esc untuk matikan)">Bidang potong</button>
        )}
        {onRuler && (
          <button
            type="button"
            {...stylex.props(styles.btn, t.micro, fw.title, rulerActive && styles.onBtn)}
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
        <button type="button" {...stylex.props(styles.btn, t.micro, fw.title)} onClick={onSave} disabled={bookmarks.length >= BOOKMARK_MAX} title={bookmarks.length >= BOOKMARK_MAX ? `Maksimal ${BOOKMARK_MAX} sudut` : 'Simpan sudut kamera sekarang'}>+ Sudut</button>
        {bookmarks.map((b) => (
          <span key={b.id} {...stylex.props(styles.chip)}>
            <button type="button" {...stylex.props(styles.btn, t.micro, fw.title)} onClick={() => handleGo(b)} title="Pulihkan sudut kamera">{b.name}</button>
            <button type="button" {...stylex.props(styles.del, t.micro)} onClick={() => onRemove(b.id)} aria-label={`Hapus ${b.name}`}>×</button>
          </span>
        ))}
      </div>
      {section.active && onSection && (
        <div {...stylex.props(styles.section)} role="group" aria-label="Bidang potong 3D">
          <div {...stylex.props(styles.sectionHead)}>
            <button type="button" {...stylex.props(styles.btn, t.micro, fw.title, section.box && styles.onBtn)} onClick={() => upd({ box: !section.box })} aria-pressed={section.box} title="Mode kotak potong (rentang min–maks)">Kotak</button>
            <button type="button" {...stylex.props(styles.btn, t.micro, fw.title)} onClick={onResetSection ?? (() => upd({ active: false }))} title="Matikan bidang potong (Esc)">Reset</button>
          </div>
          {AXES.map(({ key, label, title }) => {
            const r = section[key]
            return (
              <div key={key} {...stylex.props(styles.axis, t.micro)}>
                <button type="button" {...stylex.props(styles.btn, t.micro, fw.title, styles.axisBtn, r.on && styles.onBtn)} onClick={() => updAxis(key, { on: !r.on })} aria-pressed={r.on} aria-label={`Potong sumbu ${label}`} title={title}>{label}</button>
                {section.box && (
                  <input type="range" min={0} max={1} step={0.01} disabled={!r.on} value={r.min} onChange={(e) => updAxis(key, { min: Math.min(Number(e.target.value), r.max - 0.02) })} aria-label={`Batas bawah sumbu ${label}`} {...stylex.props(styles.range, styles.rangeBox, styles.rangeOff)} />
                )}
                <input type="range" min={0} max={1} step={0.01} disabled={!r.on} value={r.max} onChange={(e) => updAxis(key, { max: Math.max(Number(e.target.value), section.box ? r.min + 0.02 : 0) })} aria-label={`Batas potong sumbu ${label}`} {...stylex.props(styles.range, section.box && styles.rangeBox, styles.rangeOff)} />
              </div>
            )
          })}
        </div>
      )}
      <div {...stylex.props(styles.tele)}>
        <TelemetryControls compact />
      </div>
      {onCapture && <TwinViewBar onCapture={onCapture} onGo={handleGo} />}
    </div>
  )
}

import { Segmented } from './ui/Segmented'
import { cx } from '../ui'
import { BOOKMARK_MAX, VIEW_MODES, type CamBookmark, type ViewMode } from './twin3d'
import { EXPLODE_MAX } from '../links'

const btn = 'h-7 rounded-ctl px-2 text-micro font-title text-(--color-fg) hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) disabled:opacity-40'

// Kontrol Digital Twin 3D: mode tampilan lantai, slider terurai, bookmark kamera, putar 360. Berada di samping tombol 2D/3D peta.
export function Twin3dControls({ mode, onMode, explode, onExplode, bookmarks, onSave, onGo, onRemove, orbiting, onOrbit, rulerActive, onRuler, className }: {
  mode: ViewMode; onMode: (m: ViewMode) => void
  explode: number; onExplode: (k: number) => void
  bookmarks: CamBookmark[]; onSave: () => void; onGo: (b: CamBookmark) => void; onRemove: (id: string) => void
  orbiting: boolean; onOrbit: () => void
  rulerActive?: boolean; onRuler?: () => void
  className?: string
}) {
  return (
    <div className={cx('map-float absolute z-2 flex max-w-[calc(100%-5rem)] flex-col gap-1.5 p-2 text-caption text-(--color-fg)', className)} role="group" aria-label="Kontrol 3D">
      <Segmented size="sm" label="Mode tampilan lantai" value={mode} onChange={onMode} options={VIEW_MODES.map((m) => ({ value: m.value, label: m.label, title: m.title }))} />
      <label className="flex items-center gap-2 text-micro text-(--color-muted)">
        <span className="shrink-0">Terurai</span>
        <input type="range" min={0} max={EXPLODE_MAX} step={0.05} value={explode} onChange={(e) => onExplode(Number(e.target.value))} aria-label="Jarak antar lantai (E untuk ganti preset)" title="Jarak antar lantai (tombol E ganti preset)" className="w-28 cursor-pointer accent-(--color-accent)" />
        <kbd className="rounded-ctl border border-(--color-border) px-1 font-mono">E</kbd>
      </label>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" className={btn} onClick={onOrbit} aria-pressed={orbiting} title="Putar kamera 360° (berhenti saat peta disentuh)">{orbiting ? 'Berhenti' : 'Putar 360'}</button>
        {onRuler && <button type="button" className={cx(btn, rulerActive && 'bg-(--color-accent) text-(--color-on-fill)')} onClick={onRuler} aria-pressed={!!rulerActive} title="Ukur jarak 3D titik ke titik (Esc untuk batal)">Ukur 3D</button>}
        <button type="button" className={btn} onClick={onSave} disabled={bookmarks.length >= BOOKMARK_MAX} title={bookmarks.length >= BOOKMARK_MAX ? `Maksimal ${BOOKMARK_MAX} sudut` : 'Simpan sudut kamera sekarang'}>+ Sudut</button>
        {bookmarks.map((b) => (
          <span key={b.id} className="inline-flex items-center overflow-hidden rounded-ctl bg-(--color-surface-2)">
            <button type="button" className={btn} onClick={() => onGo(b)} title="Pulihkan sudut kamera">{b.name}</button>
            <button type="button" className="h-7 px-1 text-micro text-(--color-muted) hover:text-(--color-error)" onClick={() => onRemove(b.id)} aria-label={`Hapus ${b.name}`}>×</button>
          </span>
        ))}
      </div>
    </div>
  )
}

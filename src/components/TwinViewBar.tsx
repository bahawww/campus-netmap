import { useEffect, useRef, useState } from 'react'
import { canEdit, useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { replaceSearch } from '../router'
import { VIEW_NAME_MAX, mergeTwinViewQuery, type TwinView, type TwinViewState } from '../twinView'
import { toast } from '../toast'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../styles/app.stylex'
import { t, fw } from '../styles/ui'

// Tombol kecil bersama (dipakai juga twin3dControls.tsx lewat salinan lokalnya)
const styles = stylex.create({
  // Pil sekunder, sama dengan aksi Kontrol 3D di atasnya
  btn: {
    height: r.ctlSmH,
    borderRadius: r.pill,
    paddingInline: { default: '0.75rem', [bp.coarse]: '1rem' },
    color: c.fg,
    backgroundColor: { default: c.surface2, ':hover': { default: c.surface2, [bp.hover]: 'var(--fill-tertiary)' } },
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
    opacity: { default: null, ':disabled': 0.4 },
  },
  root: { display: 'flex', flexDirection: 'column', gap: '0.25rem', borderTopWidth: 1, borderTopStyle: 'solid', borderColor: c.border, paddingTop: '0.5rem' },
  wrap: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.25rem' },
  form: { display: 'flex', alignItems: 'center', gap: '0.25rem' },
  input: {
    height: r.ctlSmH,
    minWidth: 0,
    flex: 1,
    borderRadius: r.pill,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: c.border,
    backgroundColor: c.bg,
    paddingInline: '0.5rem',
    color: c.fg,
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  muted: { color: c.muted },
  chip: { display: 'inline-flex', alignItems: 'center', overflow: 'hidden', borderRadius: r.pill, backgroundColor: c.surface2 },
  del: {
    height: r.ctlSmH,
    paddingInline: { default: '0.25rem', [bp.coarse]: '0.5rem' },
    color: { default: c.muted, ':hover': { default: c.muted, [bp.hover]: c.error } },
  },
})

function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).then(() => true, () => false)
  }
  return Promise.resolve(false)
}

// Tombol "Salin tautan tampilan" + daftar & simpan preset tim (Y.Map views). Menyatu di panel kontrol 3D yang ada.
export function TwinViewBar({ onCapture, onGo }: {
  onCapture: () => TwinViewState | null
  onGo: (v: TwinView) => void
}) {
  const views = useDataStore((s) => s.data?.views) ?? []
  const saveView = useDataStore((s) => s.saveView)
  const removeView = useDataStore((s) => s.removeView)
  const role = useMe((s) => s.role)
  const editable = canEdit(role)
  const [copied, setCopied] = useState(false)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const onCopyLink = () => {
    const snap = onCapture()
    if (!snap) return
    const nextSearch = mergeTwinViewQuery(typeof location === 'undefined' ? '' : location.search, snap)
    replaceSearch(nextSearch)
    const fullUrl = typeof location === 'undefined' ? nextSearch : `${location.origin}${location.pathname}${nextSearch}${location.hash}`
    void copyText(fullUrl).then(() => {
      setCopied(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2000)
      toast.success('Tautan tampilan disalin')
    })
  }

  const onSaveTeam = (e: React.FormEvent) => {
    e.preventDefault()
    const snap = onCapture()
    if (!snap) return
    saveView(name.trim() || `Preset ${views.length + 1}`, snap)
    setName('')
    setAdding(false)
    toast.success('Preset tim disimpan')
  }

    // native: tombol-chip bilah alat 3D (ukuran 28px, grup preset) dan isian nama preset per-ketik; Astryx sm lebih tinggi
  return (
    <div {...stylex.props(styles.root)}>
      <div {...stylex.props(styles.wrap)}>
        <button
          type="button"
          {...stylex.props(styles.btn, t.caption, fw.title)}
          onClick={onCopyLink}
          title="Salin URL lengkap tampilan 3D sekarang (gedung, lantai, mode, terurai, overlay, kamera)"
        >
          {copied ? 'Tautan tersalin' : 'Salin tautan tampilan'}
        </button>
        {editable && !adding && (
          <button
            type="button"
            {...stylex.props(styles.btn, t.caption, fw.title)}
            onClick={() => { setName(''); setAdding(true) }}
            title="Simpan tampilan sekarang sebagai preset bersama tim"
          >
            + Preset tim
          </button>
        )}
      </div>
      {editable && adding && (
        <form {...stylex.props(styles.form)} onSubmit={onSaveTeam}>
          <input
            type="text"
            value={name}
            maxLength={VIEW_NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setAdding(false) } }}
            placeholder={`Preset ${views.length + 1}`}
            aria-label="Nama preset tim"
            autoFocus
            {...stylex.props(styles.input, t.caption)}
          />
          <button type="submit" {...stylex.props(styles.btn, t.caption, fw.title)}>Simpan</button>
          <button type="button" {...stylex.props(styles.btn, t.caption, fw.title)} onClick={() => setAdding(false)} aria-label="Batal simpan preset">×</button>
        </form>
      )}
      {views.length > 0 && (
        <div {...stylex.props(styles.wrap)} role="group" aria-label="Preset tim">
          <span {...stylex.props(t.caption, styles.muted)}>Tim:</span>
          {views.map((v) => (
            <span key={v.id} {...stylex.props(styles.chip)}>
              <button type="button" {...stylex.props(styles.btn, t.caption, fw.title)} onClick={() => onGo(v)} title={`Terapkan preset tim "${v.name}"`}>{v.name}</button>
              {editable && (
                <button type="button" {...stylex.props(styles.del, t.caption)} onClick={() => removeView(v.id)} aria-label={`Hapus preset ${v.name}`}>×</button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

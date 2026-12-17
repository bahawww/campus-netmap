import { useEffect, useRef, useState } from 'react'
import { canEdit, useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { replaceSearch } from '../router'
import { VIEW_NAME_MAX, mergeTwinViewQuery, type TwinView, type TwinViewState } from '../twinView'
import { toast } from '../toast'
import * as stylex from '@stylexjs/stylex'
import { c } from '../styles/app.stylex'

// Tombol kecil bersama (dipakai juga twin3dControls.tsx lewat salinan lokalnya)
const styles = stylex.create({
  // Pil sekunder, sama dengan aksi Kontrol 3D di atasnya
  // TODO(tw): property:borderTopStyle
  root: { display: 'flex', flexDirection: 'column', gap: '0.25rem', borderTopWidth: 1, borderTopStyle: 'solid', borderColor: c.border, paddingTop: '0.5rem' },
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
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          className="h-ctl-sm rounded-pill px-3 text-fg bg-surface-2 coarse:px-4 hover:bg-surface-2 hover:bg-fill-tertiary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 text-caption font-title"
          onClick={onCopyLink}
          title="Salin URL lengkap tampilan 3D sekarang (gedung, lantai, mode, terurai, overlay, kamera)"
        >
          {copied ? 'Tautan tersalin' : 'Salin tautan tampilan'}
        </button>
        {editable && !adding && (
          <button
            type="button"
            className="h-ctl-sm rounded-pill px-3 text-fg bg-surface-2 coarse:px-4 hover:bg-surface-2 hover:bg-fill-tertiary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 text-caption font-title"
            onClick={() => { setName(''); setAdding(true) }}
            title="Simpan tampilan sekarang sebagai preset bersama tim"
          >
            + Preset tim
          </button>
        )}
      </div>
      {editable && adding && (
        <form className="flex items-center gap-1" onSubmit={onSaveTeam}>
          <input
            type="text"
            value={name}
            maxLength={VIEW_NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setAdding(false) } }}
            placeholder={`Preset ${views.length + 1}`}
            aria-label="Nama preset tim"
            autoFocus
            className="h-ctl-sm min-w-0 flex-1 rounded-pill border border-border bg-bg px-2 text-fg focus-visible:outline-2 focus-visible:outline-accent text-caption"
          />
          <button type="submit" className="h-ctl-sm rounded-pill px-3 text-fg bg-surface-2 coarse:px-4 hover:bg-surface-2 hover:bg-fill-tertiary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 text-caption font-title">Simpan</button>
          <button type="button" className="h-ctl-sm rounded-pill px-3 text-fg bg-surface-2 coarse:px-4 hover:bg-surface-2 hover:bg-fill-tertiary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 text-caption font-title" onClick={() => setAdding(false)} aria-label="Batal simpan preset">×</button>
        </form>
      )}
      {views.length > 0 && (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Preset tim">
          <span className="text-caption text-muted">Tim:</span>
          {views.map((v) => (
            <span key={v.id} className="inline-flex items-center overflow-hidden rounded-pill bg-surface-2">
              <button type="button" className="h-ctl-sm rounded-pill px-3 text-fg bg-surface-2 coarse:px-4 hover:bg-surface-2 hover:bg-fill-tertiary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 text-caption font-title" onClick={() => onGo(v)} title={`Terapkan preset tim "${v.name}"`}>{v.name}</button>
              {editable && (
                <button type="button" className="h-ctl-sm px-1 text-muted coarse:px-2 hover:text-muted hover:text-error text-caption" onClick={() => removeView(v.id)} aria-label={`Hapus preset ${v.name}`}>×</button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

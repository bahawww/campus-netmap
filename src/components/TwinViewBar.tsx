import { useEffect, useRef, useState } from 'react'
import { canEdit, useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { replaceSearch } from '../router'
import { VIEW_NAME_MAX, mergeTwinViewQuery, type TwinView, type TwinViewState } from '../twinView'
import { toast } from '../toast'

const btn = 'h-7 rounded-ctl px-2 text-micro font-title text-(--color-fg) hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) disabled:opacity-40 pointer-coarse:h-9 pointer-coarse:px-2.5'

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

  return (
    <div className="flex flex-col gap-1 border-t border-(--color-border) pt-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          className={btn}
          onClick={onCopyLink}
          title="Salin URL lengkap tampilan 3D sekarang (gedung, lantai, mode, terurai, overlay, kamera)"
        >
          {copied ? 'Tautan tersalin' : 'Salin tautan tampilan'}
        </button>
        {editable && !adding && (
          <button
            type="button"
            className={btn}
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
            className="h-7 min-w-0 flex-1 rounded-ctl border border-(--color-border) bg-(--color-bg) px-2 text-micro text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent)"
          />
          <button type="submit" className={btn}>Simpan</button>
          <button type="button" className={btn} onClick={() => setAdding(false)} aria-label="Batal simpan preset">×</button>
        </form>
      )}
      {views.length > 0 && (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Preset tim">
          <span className="text-micro text-(--color-muted)">Tim:</span>
          {views.map((v) => (
            <span key={v.id} className="inline-flex items-center overflow-hidden rounded-ctl bg-(--color-surface-2)">
              <button type="button" className={btn} onClick={() => onGo(v)} title={`Terapkan preset tim "${v.name}"`}>{v.name}</button>
              {editable && (
                <button type="button" className="h-7 px-1 text-micro text-(--color-muted) hover:text-(--color-error) pointer-coarse:h-9 pointer-coarse:px-2" onClick={() => removeView(v.id)} aria-label={`Hapus preset ${v.name}`}>×</button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

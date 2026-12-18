import { useState } from 'react'
import { useDataStore } from '../dataStore'
import { PIN_NOTE_MAX, PIN_TITLE_MAX, clampPinNote, clampPinTitle, type SpatialPin } from '../pins'
import { Button } from '../ui'

/** Form edit judul dan catatan untuk pin isu yang sudah ada (khusus editor/admin). */
export default function PinEditForm({ pin, onDone }: { pin: SpatialPin; onDone: () => void }) {
  const [title, setTitle] = useState(pin.title)
  const [note, setNote] = useState(pin.note)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    useDataStore.getState().updatePin(pin.id, {
      title: clampPinTitle(title, pin.title),
      note: clampPinNote(note),
    })
    onDone()
  }

  return (
    <form onSubmit={submit}>
      <input
        type="text"
        className="min-w-0 w-full rounded-pill border border-border-strong bg-bg text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:border-border disabled:bg-surface disabled:text-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-error aria-invalid:bg-surface-error/30 placeholder:text-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-error coarse:min-h-11 h-ctl px-3 py-1 text-caption mb-2 last:mb-0"
        placeholder="Judul isu (wajib)…"
        aria-label="Edit judul pin isu"
        maxLength={PIN_TITLE_MAX}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        autoFocus
      />
      <textarea
        className="min-w-0 w-full rounded-pill border border-border-strong bg-bg text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:border-border disabled:bg-surface disabled:text-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-error aria-invalid:bg-surface-error/30 placeholder:text-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-error coarse:min-h-11 h-ctl px-3 py-1 text-caption resize-none mb-2 last:mb-0"
        rows={2}
        placeholder="Catatan tambahan (opsional)…"
        aria-label="Edit catatan pin isu"
        maxLength={PIN_NOTE_MAX}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="mb-2 last:mb-0 flex items-center gap-2" style={{ paddingTop: 2 }}>
        <Button label="Simpan" type="submit" variant="primary" size="sm" isDisabled={!title.trim()} />
        <Button label="Batal" variant="secondary" size="sm" onClick={onDone} />
      </div>
    </form>
  )
}

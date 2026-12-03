import { useState } from 'react'
import { useDataStore } from '../dataStore'
import { PIN_NOTE_MAX, PIN_TITLE_MAX, clampPinNote, clampPinTitle, type SpatialPin } from '../pins'
import { cx, input } from '../ui'
import { Button } from './editor/controls'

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
    <form className="space-y-1.5" onSubmit={submit}>
      <input
        type="text"
        className={cx(input, 'py-1 text-caption')}
        placeholder="Judul isu (wajib)…"
        aria-label="Edit judul pin isu"
        maxLength={PIN_TITLE_MAX}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        autoFocus
      />
      <textarea
        className={cx(input, 'resize-none py-1 text-caption')}
        rows={2}
        placeholder="Catatan tambahan (opsional)…"
        aria-label="Edit catatan pin isu"
        maxLength={PIN_NOTE_MAX}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="flex items-center gap-1.5 pt-0.5">
        <Button type="submit" variant="primary" size="sm" disabled={!title.trim()}>Simpan</Button>
        <Button type="button" variant="secondary" size="sm" onClick={onDone}>Batal</Button>
      </div>
    </form>
  )
}

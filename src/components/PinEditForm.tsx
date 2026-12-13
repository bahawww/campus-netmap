import { useState } from 'react'
import { useDataStore } from '../dataStore'
import { PIN_NOTE_MAX, PIN_TITLE_MAX, clampPinNote, clampPinTitle, type SpatialPin } from '../pins'
import { Button } from '@astryxdesign/core/Button'
import * as stylex from '@stylexjs/stylex'
import { kit } from '../styles/kit'
import { t } from '../styles/ui'

const styles = stylex.create({
  // Bekas space-y-1.5: margin bawah semua anak kecuali yang terakhir (':nth-last-child(1)', bukan ':last-child')
  gap: { marginBlockEnd: { default: '0.375rem', ':nth-last-child(1)': 0 } },
  field: { paddingBlock: '0.25rem' },
  area: { resize: 'none' },
  actions: { display: 'flex', alignItems: 'center', gap: '0.375rem', paddingTop: '0.125rem' },
})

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
        {...stylex.props(kit.field, kit.input, styles.field, t.caption, styles.gap)}
        placeholder="Judul isu (wajib)…"
        aria-label="Edit judul pin isu"
        maxLength={PIN_TITLE_MAX}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        autoFocus
      />
      <textarea
        {...stylex.props(kit.field, kit.input, styles.field, t.caption, styles.area, styles.gap)}
        rows={2}
        placeholder="Catatan tambahan (opsional)…"
        aria-label="Edit catatan pin isu"
        maxLength={PIN_NOTE_MAX}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div {...stylex.props(styles.actions, styles.gap)}>
        <Button label="Simpan" type="submit" variant="primary" size="sm" isDisabled={!title.trim()} />
        <Button label="Batal" variant="secondary" size="sm" onClick={onDone} />
      </div>
    </form>
  )
}

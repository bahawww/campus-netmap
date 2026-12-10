import { useState } from 'react'
import { Trash } from '../../../icons'
import { ConfirmAction } from '../../ConfirmAction'
import { ActionRow } from '../kit'

// Baris aksi merah yang membuka konfirmasi sebaris di tempat (bukan modal)
export function DangerRow({ label, question, body, confirmText, disabled, onConfirm }: { label: string; question: string; body?: string; confirmText: string; disabled?: boolean; onConfirm: () => void }) {
  const [open, setOpen] = useState(false)
  return open
    ? <ConfirmAction open onOpenChange={setOpen} question={question} body={body} confirmText={confirmText} danger size="sm" onConfirm={() => { setOpen(false); onConfirm() }} />
    : <ActionRow icon={Trash} label={label} danger disabled={disabled} onClick={() => setOpen(true)} />
}

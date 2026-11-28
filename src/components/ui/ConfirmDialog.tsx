import { create } from 'zustand'
import { btn } from '../../ui'

export interface ConfirmOptions { title: string; body?: string; danger?: boolean; confirmText?: string; cancelText?: string }
interface Req extends ConfirmOptions { id: number; resolve: (ok: boolean) => void }
const useConfirm = create<{ req: Req | null }>(() => ({ req: null }))
let nextId = 0

// Pengganti confirm(): `if (!(await confirmDialog({ title, body, danger }))) return`. Pasang <ConfirmHost /> sekali di App.
export const confirmDialog = (o: ConfirmOptions) => new Promise<boolean>((resolve) => {
  useConfirm.getState().req?.resolve(false) // dialog lama yang masih terbuka dianggap batal
  useConfirm.setState({ req: { ...o, id: ++nextId, resolve } })
})

export function ConfirmHost() {
  const req = useConfirm((s) => s.req)
  if (!req) return null
  // <dialog> modal: fokus terkunci di dalam, Esc menutup (returnValue kosong = batal), fokus kembali ke pemicu
  return (
    <dialog
      key={req.id}
      ref={(d) => { if (d && !d.open) d.showModal() }}
      aria-labelledby="confirm-title"
      className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-card border border-(--color-border) bg-(--color-bg) p-5 text-(--color-fg) shadow-modal backdrop:bg-(--color-ink)/40"
      onClose={(e) => { useConfirm.setState({ req: null }); req.resolve(e.currentTarget.returnValue === 'ok') }}
      onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}
    >
      <form method="dialog">
        <h3 id="confirm-title" className="text-base font-semibold text-(--color-fg)">{req.title}</h3>
        {req.body && <p className="mt-2 text-sm whitespace-pre-line text-(--color-muted)">{req.body}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="submit" value="cancel" autoFocus={!!req.danger} className={btn('default')}>{req.cancelText ?? 'Batal'}</button>
          <button type="submit" value="ok" autoFocus={!req.danger} className={req.danger ? btn('danger') : btn('primary')}>{req.confirmText ?? 'Ya'}</button>
        </div>
      </form>
    </dialog>
  )
}

import { create } from 'zustand'
import { Button } from './Button'
import { Dialog } from './Dialog'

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
  const finish = (ok: boolean) => {
    const cur = useConfirm.getState().req
    if (!cur) return
    useConfirm.setState({ req: null })
    cur.resolve(ok)
  }

  return (
    <Dialog
      open={!!req}
      onClose={() => finish(false)}
      title={req?.title ?? ''}
      description={req?.body}
      size="sm"
      showClose={false}
      footer={
        <>
          <Button variant="secondary" autoFocus={!!req?.danger} onClick={() => finish(false)}>
            {req?.cancelText ?? 'Batal'}
          </Button>
          <Button variant={req?.danger ? 'danger-solid' : 'primary'} autoFocus={!req?.danger} onClick={() => finish(true)}>
            {req?.confirmText ?? 'Ya'}
          </Button>
        </>
      }
    />
  )
}

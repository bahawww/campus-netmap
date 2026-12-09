import { type EditorCtx } from './ctx'
import ListTab from './ListTab'
import CheckTab from './CheckTab'

// Panel kiri "Lapisan" (sementara: isi lama). Dirombak di gelombang P4.
export default function Lapisan({ ctx }: { ctx: EditorCtx }) {
  return <><ListTab ctx={ctx} /><CheckTab ctx={ctx} /></>
}

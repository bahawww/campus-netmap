import { type EditorCtx } from './ctx'
import SelectionInspector from './SelectionInspector'
import StructureTab from './StructureTab'

// Panel kanan "Properti" (sementara: isi lama). Dirombak di gelombang P3.
export default function Properti({ ctx }: { ctx: EditorCtx }) {
  return ctx.hasSelection ? <SelectionInspector ctx={ctx} /> : <StructureTab ctx={ctx} />
}

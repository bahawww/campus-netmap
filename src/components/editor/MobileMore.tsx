import { useEditor } from '../../editorStore'
import { CircleHelp, Database, Frame } from '../../icons'
import type { EditorCtx } from './ctx'
import { ActionRow, OptionSegment, PropSection, SwitchRow } from './kit'

const GRIDS = ['0', '0.5', '1', '2', '5']

// Tab "Lainnya" di ponsel: sakelar bantu gambar (di desktop ada di bilah status) + pintu ke Data & riwayat dan Bantuan
export default function MobileMore({ ctx }: { ctx: EditorCtx }) {
  const ed = useEditor()
  return (
    <div className="flex flex-col gap-4">
      <PropSection title="Bantu gambar">
        <SwitchRow label="Snap" value={ed.snapOn} onChange={ed.toggleSnap} />
        <SwitchRow label="Ortho 45°" value={ed.ortho} onChange={ed.toggleOrtho} />
        <SwitchRow label="Magnet" value={ed.wallMagnet} onChange={ed.toggleWallMagnet} />
        <div className="flex flex-col gap-1.5 py-1">
          <span className="text-caption text-(--color-muted)">Grid snap</span>
          <OptionSegment label="Grid snap" mobile value={String(ed.grid)} onChange={(v) => ed.setGrid(Number(v))} options={GRIDS.map((g) => ({ value: g, label: g === '0' ? 'Mati' : `${g.replace('.', ',')} m` }))} />
        </div>
      </PropSection>
      <div className="flex flex-col gap-0.5">
        <ActionRow icon={Frame} label={ed.focus ? 'Keluar mode fokus' : 'Mode fokus (kanvas grid)'} onClick={ed.toggleFocus} />
        <ActionRow icon={Database} label="Data & riwayat" onClick={() => { ed.setHelp(false); ctx.setShowData(true) }} />
        <ActionRow icon={CircleHelp} label="Bantuan & gerakan sentuh" onClick={() => { ctx.setShowData(false); ed.setHelp(true) }} />
      </div>
    </div>
  )
}

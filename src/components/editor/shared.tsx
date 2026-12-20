import { useEditorStable } from '../../editorStore'
import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw, UndoLeftRound, UndoRightRound, type Icon } from '../../icons'

// Satu baris ikon putar & balik untuk pilihan aktif (ruangan terpilih, atau denah gedung di mode gedung); ikon tiap arah beda
export function RotateFlip({ title }: { title?: string }) {
  const ed = useEditorStable()
  const items: [Icon, string, () => void][] = [
    [UndoLeftRound, 'Putar −90° (Shift+R)', () => ed.rotate(-90)],
    [UndoRightRound, 'Putar +90° (R)', () => ed.rotate(90)],
    [RotateCcw, 'Putar −15° ( , )', () => ed.rotate(-15)],
    [RotateCw, 'Putar +15° ( . )', () => ed.rotate(15)],
    [FlipHorizontal2, 'Balik horizontal', () => ed.flip('h')],
    [FlipVertical2, 'Balik vertikal', () => ed.flip('v')],
  ]
  return (
    <div role="group" aria-label="Putar & balik" title={title} className="flex flex-nowrap items-center gap-1">
      {items.map(([Ic, t, run]) => (
        <button key={t} type="button" aria-label={t} title={t} onClick={run} className="grid h-7.5 w-7.5 coarse:h-11 coarse:w-11 shrink-0 cursor-pointer place-items-center rounded-pill text-fg hover:bg-surface-subtle transition-colors duration-fast motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-interactive"><Ic aria-hidden className="w-4 h-4" /></button>
      ))}
    </div>
  )
}

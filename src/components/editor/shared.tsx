import * as stylex from '@stylexjs/stylex'
import { useEditorStable } from '../../editorStore'
import { bp, c, r } from '../../styles/app.stylex'
import { k } from './kit/base'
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
    <div role="group" aria-label="Putar & balik" title={title} {...stylex.props(s.row)}>
      {items.map(([Ic, t, run]) => (
        <button key={t} type="button" aria-label={t} title={t} onClick={run} {...stylex.props(s.btn, k.colorsFast, k.ring0)}><Ic aria-hidden {...stylex.props(k.i16)} /></button>
      ))}
    </div>
  )
}

const s = stylex.create({
  row: { display: 'flex', flexWrap: 'nowrap', alignItems: 'center', gap: '0.125rem' },
  btn: {
    display: 'grid', width: { default: 30, [bp.coarse]: '2.75rem' }, height: { default: 30, [bp.coarse]: '2.75rem' }, flexShrink: 0, cursor: 'pointer', placeItems: 'center',
    borderRadius: r.pill, color: c.fg,
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
  },
})

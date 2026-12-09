import { useEditorStable } from '../../editorStore'
import { tools } from '../../ui'
import { Button, IconButton } from './controls'
import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw, UndoLeftRound, UndoRightRound } from '../../icons'

// Tombol putar & balik untuk pilihan aktif (ruangan terpilih, atau denah gedung di mode gedung)
export function RotateFlip({ title }: { title?: string }) {
  const ed = useEditorStable()
  return (
    <div className={tools} title={title}>
      <Button variant="secondary" size="md" title="Putar −90° (Shift+R)" icon={<UndoLeftRound aria-hidden="true" className="size-4 shrink-0" />} onClick={() => ed.rotate(-90)}>90°</Button>
      <Button variant="secondary" size="md" title="Putar +90° (R)" icon={<UndoRightRound aria-hidden="true" className="size-4 shrink-0" />} onClick={() => ed.rotate(90)}>90°</Button>
      <Button variant="secondary" size="md" title="Putar −15° ( , )" icon={<RotateCcw aria-hidden="true" className="size-4 shrink-0" />} onClick={() => ed.rotate(-15)}>15°</Button>
      <Button variant="secondary" size="md" title="Putar +15° ( . )" icon={<RotateCw aria-hidden="true" className="size-4 shrink-0" />} onClick={() => ed.rotate(15)}>15°</Button>
      <IconButton label="Balik horizontal" variant="secondary" size="md" icon={<FlipHorizontal2 aria-hidden="true" className="size-4 shrink-0" />} onClick={() => ed.flip('h')} />
      <IconButton label="Balik vertikal" variant="secondary" size="md" icon={<FlipVertical2 aria-hidden="true" className="size-4 shrink-0" />} onClick={() => ed.flip('v')} />
    </div>
  )
}

// Pemilih warna dengan tombol reset ke warna bawaan
export function ColorPick({ value, fallback, onChange }: { value?: string; fallback: string; onChange: (c: string | undefined) => void }) {
  return (
    <span className="inline-flex flex-none items-center gap-0.5">
      <input
        type="color"
        aria-label="Ganti warna"
        className="size-7 cursor-pointer rounded-chip border border-(--color-border-strong) bg-(--color-bg) p-0.5 [&::-webkit-color-swatch]:rounded-chip [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
        title={value ? 'Ganti warna' : 'Warna bawaan dipakai: klik untuk mengganti'}
        value={value ?? fallback}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => onChange(e.target.value)}
      />
      {!value && <span className="text-micro whitespace-nowrap text-(--color-muted)">Bawaan</span>}
      {value && (
        <IconButton
          label="Kembalikan ke warna bawaan"
          variant="ghost"
          size="sm"
          icon={<RotateCcw aria-hidden="true" className="size-4 shrink-0" />}
          onClick={(e) => { e.stopPropagation(); onChange(undefined) }}
        />
      )}
    </span>
  )
}

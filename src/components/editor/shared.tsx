import { useEditorStable } from '../../editorStore'
import { btn, cx, tools } from '../../ui'
import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from 'lucide-react'


// Tombol putar & balik untuk pilihan aktif (ruangan terpilih, atau denah gedung di mode gedung)
export function RotateFlip({ title }: { title?: string }) {
  const ed = useEditorStable()
  return (
    <div className={tools} title={title}>
      <button className={btn()} title="Putar −90° (Shift+R)" onClick={() => ed.rotate(-90)}><RotateCcw className="size-3.5" />90°</button>
      <button className={btn()} title="Putar +90° (R)" onClick={() => ed.rotate(90)}><RotateCw className="size-3.5" />90°</button>
      <button className={btn()} title="Putar −15° ( , )" onClick={() => ed.rotate(-15)}><RotateCcw className="size-3.5" />15°</button>
      <button className={btn()} title="Putar +15° ( . )" onClick={() => ed.rotate(15)}><RotateCw className="size-3.5" />15°</button>
      <button className={btn()} title="Balik horizontal" onClick={() => ed.flip('h')}><FlipHorizontal2 className="size-4" /></button>
      <button className={btn()} title="Balik vertikal" onClick={() => ed.flip('v')}><FlipVertical2 className="size-4" /></button>
    </div>
  )
}

// Pemilih warna dengan tombol reset ke warna bawaan
export function ColorPick({ value, fallback, onChange }: { value?: string; fallback: string; onChange: (c: string | undefined) => void }) {
  return (
    <span className="inline-flex flex-none items-center gap-0.5">
      <input type="color" className="size-7 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5 [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0" title="Ganti warna" value={value ?? fallback} onClick={(e) => e.stopPropagation()} onChange={(e) => onChange(e.target.value)} />
      {value && <button type="button" className={cx(btn('ghost', 'sm'), 'size-7 px-0')} title="Kembalikan ke warna bawaan" onClick={(e) => { e.stopPropagation(); onChange(undefined) }}><RotateCcw className="size-3.5" /></button>}
    </span>
  )
}

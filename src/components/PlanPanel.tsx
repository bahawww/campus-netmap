import { useEffect, useRef, useState } from 'react'
import { Check, Move, Upload } from '../icons'
import { useDataStore } from '../dataStore'
import { Button, ToggleButton } from '../ui'
import { ConfirmAction } from './ConfirmAction'
import { NumScrub, PropRow, SwitchRow } from './editor/kit'
import { fitPlan, unpin, usePlan, usePlanUpload } from '../plan'
import { importPlan } from '../planActions'
import type { Pt } from '../geo'
import type { Building, FloorPlan } from '../types'
import { num } from '../format'

const IMG = /^image\/(png|jpeg|webp)$/
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
const PDF_HINT = 'File PDF belum didukung langsung. Ekspor halaman PDF ke PNG, JPG, atau WebP lalu impor kembali.'

// Isi bagian "Denah latar" (lipatan + lazy-load di Properti lantai). Denah latar per lantai: impor gambar denah, atur posisi/skala/putaran/transparansi, lalu jiplak ruangan di atasnya
export default function PlanPanel({ building, level }: { building: Building; level: number }) {
  const updateFloor = useDataStore((s) => s.updateFloor)
  const { adjust, setAdjust } = usePlan()
  const input = useRef<HTMLInputElement>(null)
  // Alasan gagal dan status unggah datang dari pratinjau (plan.ts), jadi panel tidak menunggu server
  const err = usePlanUpload((s) => (s.bid === building.id && s.level === level ? s.error : undefined))
  const uploading = usePlanUpload((s) => s.bid === building.id && s.level === level && !!s.plan)
  const [m, setMeasured] = useState(0), [r, setReal] = useState(0)
  const [pdfNote, setPdfNote] = useState('')
  const scopeKey = `${building.id}|${level}`
  const [seenScope, setSeenScope] = useState(scopeKey)
  if (scopeKey !== seenScope) {
    setSeenScope(scopeKey)
    setPdfNote('')
  }
  const floor = building.floors.find((f) => f.level === level)
  const plan = floor?.plan
  useEffect(() => { if (!plan || plan.hidden) setAdjust(false) }, [plan, setAdjust])
  useEffect(() => () => setAdjust(false), [setAdjust]) // keluar dari panel = mode geser selesai
  const set = (patch: Partial<FloorPlan>) => plan && updateFloor(building.id, level, { plan: { ...plan, ...patch } })
  const setRect = (patch: Partial<FloorPlan>) => plan && updateFloor(building.id, level, { plan: unpin(plan, patch) }) // angka lebar/putar: pin sudut dilepas

  const pick = (file: File | undefined) => {
    if (!file) return
    if (isPdf(file)) { setPdfNote(PDF_HINT); return }
    setPdfNote('')
    importPlan(building, level, file).catch(() => {}) // ganti gambar: posisi lama dipertahankan; alasan gagal tampil inline dari store
  }
  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const files = [...(e.dataTransfer?.files ?? [])]
    if (!files.length) return
    e.preventDefault()
    e.stopPropagation()
    const img = files.find((f) => IMG.test(f.type))
    if (img) { pick(img); return }
    if (files.some(isPdf)) setPdfNote(PDF_HINT)
    else setPdfNote('Format file tidak didukung. Gunakan gambar PNG, JPG, atau WebP.')
  }
  const fileBtn = (text: string, withIcon = false) => (
    <Button label={text} variant="secondary" size="sm" className="flex-1" icon={withIcon ? <Upload aria-hidden="true" className="w-4 h-4 shrink-0" /> : undefined} onClick={() => input.current?.click()} />
  )

  const scaleOk = m > 0 && r > 0 && Number.isFinite(m / r)

  return (
    <div
      className="flex flex-col gap-2"
      data-pending={uploading ? 'pending' : undefined}
      onDragOver={(e) => { if ([...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file')) e.preventDefault() }}
      onDrop={onDrop}
    >
      {!plan ? <>
        <p className="text-caption leading-relaxed text-fg-muted">Impor gambar denah (PNG, JPG, WebP) lalu jiplak ruangan di atasnya. Gambar hanya tampil di mode edit. PDF: ekspor dulu halamannya ke PNG.</p>
        <div className="my-2 flex flex-wrap gap-2">{fileBtn('Impor denah…', true)}</div>
      </> : <>
        <SwitchRow label="Tampilkan" kbd="U" value={!plan.hidden} onChange={(v) => set({ hidden: !v })} />
        <SwitchRow label="Kunci sudut" value={!!plan.locked} onChange={(v) => set({ locked: v })} />
        {/* native: slider isian editor yang berubah tiap geser */}
        <label className="text-caption mt-2 block text-fg-muted">Transparansi: {Math.round(plan.opacity * 100)}% <input type="range" className="w-full cursor-pointer accent-accent mt-1" min={10} max={100} value={Math.round(plan.opacity * 100)} onChange={(e) => set({ opacity: Number(e.target.value) / 100 })} /></label>
        <div className="my-2 flex flex-wrap gap-2">
          <ToggleButton className="flex-1" label={adjust ? 'Selesai geser' : 'Geser denah'} isPressed={adjust} size="sm" isDisabled={plan.hidden || plan.locked} icon={adjust ? <Check aria-hidden="true" className="w-4 h-4 shrink-0" /> : <Move aria-hidden="true" size={16} />} onPressedChange={() => setAdjust(!adjust)} />
          <Button className="flex-1" label="Pas ke gedung" variant="secondary" size="sm" isDisabled={plan.locked} onClick={() => setRect(fitPlan(building.outline as Pt[], plan.ratio))} />
        </div>
        {plan.corners && <div className="my-2 flex flex-wrap gap-2"><Button className="flex-1" label="Lepas pin sudut" variant="secondary" size="sm" isDisabled={plan.locked} onClick={() => setRect({})} /></div>}
        <p className="text-caption leading-relaxed text-fg-muted">Seret empat titik sudut di peta untuk menyelaraskan gambar (pin sudut). Atau seret berkas gambar ke peta.</p>
        {adjust && <p className="text-caption leading-relaxed text-fg-muted">Seret di peta untuk menggeser gambar. Objek lain tidak bisa dipilih selama mode ini.</p>}
        <PropRow label="Lebar"><NumScrub label="" ariaLabel="Lebar denah (m)" value={plan.width} digits={2} step={0.1} unit="m" disabled={plan.locked} onCommit={(v) => { if (v > 0.5 && v < 5000) setRect({ width: v }) }} /></PropRow>
        <PropRow label="Putar"><NumScrub label="" ariaLabel="Putar denah (°)" value={plan.rot} digits={1} step={0.5} unit="°" disabled={plan.locked} onCommit={(v) => setRect({ rot: ((v % 360) + 540) % 360 - 180 })} /></PropRow>
        <p className="text-caption leading-relaxed text-fg-muted">Kalibrasi skala: ukur satu dinding di gambar dengan penggaris, lalu isi panjang sebenarnya.</p>
        <PropRow label="Terukur"><NumScrub label="" ariaLabel="Panjang terukur (m)" value={m} digits={2} step={0.01} min={0} unit="m" disabled={plan.locked} onCommit={setMeasured} /></PropRow>
        <PropRow label="Sebenarnya"><NumScrub label="" ariaLabel="Panjang sebenarnya (m)" value={r} digits={2} step={0.01} min={0} unit="m" disabled={plan.locked} onCommit={setReal} /></PropRow>
        <div className="my-2 flex flex-wrap gap-2">
          <Button className="flex-1" label={`Terapkan skala${scaleOk ? ` (×${num((r / m), 3)})` : ''}`} variant="secondary" size="sm" isDisabled={!scaleOk || plan.locked} onClick={() => { setRect({ width: plan.width * (r / m) }); setMeasured(0); setReal(0) }} />
        </div>
        <div className="my-2 flex flex-wrap gap-2">
          {fileBtn('Ganti gambar…')}
          <ConfirmAction
            variant="danger"
            size="sm"
            label="Hapus denah"
            question={`Hapus denah latar ${floor?.name ?? ''}?`}
            body="Ruangan yang sudah digambar tidak terhapus."
            confirmText="Hapus"
            danger
            onConfirm={() => updateFloor(building.id, level, { plan: undefined })}
          />
        </div>
      </>}
      {/* native: input berkas tersembunyi, dipicu tombol aplikasi */}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
      {pdfNote && <p role="alert" className="text-caption font-emphasis text-status-warn">{pdfNote}</p>}
      {err && <p className="text-caption font-emphasis text-status-danger">{err}</p>}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Check, Move, Upload } from '../icons'
import { useDataStore } from '../dataStore'
import { Button } from './ui/Button'
import { InlineConfirm } from './ui/InlineConfirm'
import { NumField } from './inspectors'
import { fitPlan, unpin, usePlan, usePlanUpload } from '../plan'
import { importPlan } from '../planActions'
import type { Pt } from '../geo'
import type { Building, FloorPlan } from '../types'
import { check, chk, cx, err as errCls, grid2, hint, input as inputCls, label, range, section, summary, tools } from '../ui'
import { num } from '../format'

// Denah latar per lantai: impor gambar denah, atur posisi/skala/putaran/transparansi, lalu jiplak ruangan di atasnya
export default function PlanPanel({ building, level }: { building: Building; level: number }) {
  const updateFloor = useDataStore((s) => s.updateFloor)
  const { adjust, setAdjust } = usePlan()
  const input = useRef<HTMLInputElement>(null)
  // Alasan gagal dan status unggah datang dari pratinjau (plan.ts), jadi panel tidak menunggu server
  const err = usePlanUpload((s) => (s.bid === building.id && s.level === level ? s.error : undefined))
  const uploading = usePlanUpload((s) => s.bid === building.id && s.level === level && !!s.plan)
  const [measured, setMeasured] = useState(''), [real, setReal] = useState('')
  const floor = building.floors.find((f) => f.level === level)
  const plan = floor?.plan
  useEffect(() => { if (!plan || plan.hidden) setAdjust(false) }, [plan, setAdjust])
  useEffect(() => () => setAdjust(false), [setAdjust]) // keluar dari panel = mode geser selesai
  const set = (patch: Partial<FloorPlan>) => plan && updateFloor(building.id, level, { plan: { ...plan, ...patch } })
  const setRect = (patch: Partial<FloorPlan>) => plan && updateFloor(building.id, level, { plan: unpin(plan, patch) }) // angka lebar/putar: pin sudut dilepas

  const pick = (file: File | undefined) => {
    if (file) importPlan(building, level, file).catch(() => {}) // ganti gambar: posisi lama dipertahankan; alasan gagal tampil inline dari store
  }
  const fileBtn = (text: string, withIcon = false) => (
    <Button
      variant="secondary"
      size="md"
      icon={withIcon ? <Upload aria-hidden="true" className="size-4 shrink-0" /> : undefined}
      onClick={() => input.current?.click()}
    >
      {text}
    </Button>
  )

  const m = Number(measured), r = Number(real)
  const scaleOk = m > 0 && r > 0 && Number.isFinite(m / r)

  return (
    <details className={section} open={!!plan} data-pending={uploading ? 'pending' : undefined}>
      <summary className={summary}>Denah latar {floor?.name ?? ''}{plan ? '' : ' (impor gambar)'}</summary>
      {!plan ? <>
        <p className={cx(hint, 'my-2')}>Impor gambar denah (PNG, JPG, WebP) lalu jiplak ruangan di atasnya. Gambar hanya tampil di mode edit. PDF: ekspor dulu halamannya ke PNG.</p>
        <div className={tools}>{fileBtn('Impor denah…', true)}</div>
      </> : <>
        <label className={chk}><input type="checkbox" className={check} checked={!plan.hidden} onChange={(e) => set({ hidden: !e.target.checked })} /> Tampilkan (U)</label>
        <label className={chk}><input type="checkbox" className={check} checked={!!plan.locked} onChange={(e) => set({ locked: e.target.checked })} /> Kunci (tanpa handle sudut)</label>
        <label className={label}>Transparansi: {Math.round(plan.opacity * 100)}% <input type="range" className={range} min={10} max={100} value={Math.round(plan.opacity * 100)} onChange={(e) => set({ opacity: Number(e.target.value) / 100 })} /></label>
        <div className={tools}>
          <Button
            variant={adjust ? 'primary' : 'secondary'}
            size="md"
            disabled={plan.hidden || plan.locked}
            icon={adjust ? <Check aria-hidden="true" className="size-4 shrink-0" /> : <Move aria-hidden="true" className="size-4" />}
            onClick={() => setAdjust(!adjust)}
          >
            {adjust ? 'Selesai geser' : 'Geser denah'}
          </Button>
          <Button variant="secondary" size="md" disabled={plan.locked} onClick={() => setRect(fitPlan(building.outline as Pt[], plan.ratio))}>Pas ke gedung</Button>
        </div>
        {plan.corners && <div className={tools}><Button variant="secondary" size="md" disabled={plan.locked} onClick={() => setRect({})}>Lepas pin sudut</Button></div>}
        <p className={cx(hint, 'my-2')}>Seret empat titik sudut di peta untuk menyelaraskan gambar (pin sudut). Atau seret berkas gambar ke peta.</p>
        {adjust && <p className={cx(hint, 'my-2')}>Seret di peta untuk menggeser gambar. Objek lain tidak bisa dipilih selama mode ini.</p>}
        <div className={grid2}>
          <NumField label="Lebar (m)" value={plan.width} digits={2} step="0.1" disabled={plan.locked} onCommit={(v) => { if (v > 0.5 && v < 5000) setRect({ width: v }) }} />
          <NumField label="Putar (°)" value={plan.rot} digits={1} step="0.5" disabled={plan.locked} onCommit={(v) => setRect({ rot: ((v % 360) + 540) % 360 - 180 })} />
        </div>
        <p className={cx(hint, 'my-2')}>Kalibrasi skala: ukur satu dinding di gambar dengan penggaris, lalu isi panjang sebenarnya.</p>
        <div className={grid2}>
          <label className={label}>Terukur (m) <input className={inputCls} type="number" step="0.01" disabled={plan.locked} value={measured} onChange={(e) => setMeasured(e.target.value)} /></label>
          <label className={label}>Sebenarnya (m) <input className={inputCls} type="number" step="0.01" disabled={plan.locked} value={real} onChange={(e) => setReal(e.target.value)} /></label>
        </div>
        <div className={tools}>
          <Button variant="secondary" size="md" disabled={!scaleOk || plan.locked} onClick={() => { setRect({ width: plan.width * (r / m) }); setMeasured(''); setReal('') }}>Terapkan skala{scaleOk ? ` (×${num((r / m), 3)})` : ''}</Button>
        </div>
        <div className={tools}>
          {fileBtn('Ganti gambar…')}
          <InlineConfirm
            variant="danger"
            size="md"
            label="Hapus denah"
            question={`Hapus denah latar ${floor?.name ?? ''}?`}
            body="Ruangan yang sudah digambar tidak terhapus."
            confirmText="Hapus"
            danger
            onConfirm={() => updateFloor(building.id, level, { plan: undefined })}
          />
        </div>
      </>}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
      {err && <p className={cx(errCls, 'my-2')}>{err}</p>}
    </details>
  )
}

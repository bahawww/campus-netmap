import { useEffect, useRef, useState } from 'react'
import { useDataStore } from '../dataStore'
import { confirmDialog } from './ui/ConfirmDialog'
import { fitPlan, uploadPlan, usePlan } from '../plan'
import type { Pt } from '../geo'
import type { Building, FloorPlan } from '../types'
import { btn, check, chk, cx, err as errCls, grid2, hint, input as inputCls, label, range, section, summary, tools } from '../ui'

// Angka yang disimpan saat Enter / pindah fokus (seperti NumField di EditorPanel)
function Num({ label: text, value, digits, step, onCommit }: { label: string; value: number; digits: number; step: string; onCommit: (v: number) => void }) {
  const txt = value.toFixed(digits)
  return (
    <label className={label}>{text} <input className={inputCls} type="number" step={step} key={txt} defaultValue={txt}
      onBlur={(e) => { const v = Number(e.target.value); if (e.target.value.trim() !== '' && Number.isFinite(v) && v.toFixed(digits) !== txt) onCommit(v); else e.target.value = txt }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = txt; e.currentTarget.blur() } }} /></label>
  )
}

// Denah latar per lantai: impor gambar denah, atur posisi/skala/putaran/transparansi, lalu jiplak ruangan di atasnya
export default function PlanPanel({ building, level }: { building: Building; level: number }) {
  const updateFloor = useDataStore((s) => s.updateFloor)
  const { adjust, setAdjust } = usePlan()
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState('')
  const [measured, setMeasured] = useState(''), [real, setReal] = useState('')
  const floor = building.floors.find((f) => f.level === level)
  const plan = floor?.plan
  useEffect(() => { if (!plan || plan.hidden) setAdjust(false) }, [plan, setAdjust])
  useEffect(() => () => setAdjust(false), [setAdjust]) // keluar dari panel = mode geser selesai
  const set = (patch: Partial<FloorPlan>) => plan && updateFloor(building.id, level, { plan: { ...plan, ...patch } })

  const pick = async (file: File | undefined) => {
    if (!file) return
    setBusy(true); setErr('')
    try {
      const up = await uploadPlan(file)
      // Ganti gambar: posisi lama dipertahankan, tinggi ikut rasio gambar baru
      const pos = plan ? { center: plan.center, width: plan.width, rot: plan.rot } : fitPlan(building.outline as Pt[], up.ratio)
      updateFloor(building.id, level, { plan: { ...up, ...pos, opacity: plan?.opacity ?? 0.6 } })
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const fileBtn = (text: string) => <button className={btn()} disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Mengunggah…' : text}</button>

  const m = Number(measured), r = Number(real)
  const scaleOk = m > 0 && r > 0 && Number.isFinite(m / r)

  return (
    <details className={section} open={!!plan}>
      <summary className={summary}>Denah latar {floor?.name ?? ''}{plan ? '' : ' (impor gambar)'}</summary>
      {!plan ? <>
        <p className={cx(hint, 'my-1.5')}>Impor gambar denah (PNG, JPG, WebP) lalu jiplak ruangan di atasnya. Gambar hanya tampil di mode edit. PDF: ekspor dulu halamannya ke PNG.</p>
        <div className={tools}>{fileBtn('⇪ Impor denah…')}</div>
      </> : <>
        <label className={chk}><input type="checkbox" className={check} checked={!plan.hidden} onChange={(e) => set({ hidden: !e.target.checked })} /> Tampilkan</label>
        <label className={label}>Transparansi: {Math.round(plan.opacity * 100)}% <input type="range" className={range} min={10} max={100} value={Math.round(plan.opacity * 100)} onChange={(e) => set({ opacity: Number(e.target.value) / 100 })} /></label>
        <div className={tools}>
          <button className={btn(adjust ? 'primary' : 'default')} disabled={plan.hidden} onClick={() => setAdjust(!adjust)}>{adjust ? '✓ Selesai geser' : '✥ Geser denah'}</button>
          <button className={btn()} onClick={() => set(fitPlan(building.outline as Pt[], plan.ratio))}>Pas ke gedung</button>
        </div>
        {adjust && <p className={cx(hint, 'my-1.5')}>Seret di peta untuk menggeser gambar. Objek lain tidak bisa dipilih selama mode ini.</p>}
        <div className={grid2}>
          <Num label="Lebar (m)" value={plan.width} digits={2} step="0.1" onCommit={(v) => { if (v > 0.5 && v < 5000) set({ width: v }) }} />
          <Num label="Putar (°)" value={plan.rot} digits={1} step="0.5" onCommit={(v) => set({ rot: ((v % 360) + 540) % 360 - 180 })} />
        </div>
        <p className={cx(hint, 'my-1.5')}>Kalibrasi skala: ukur satu dinding di gambar dengan penggaris, lalu isi panjang sebenarnya.</p>
        <div className={grid2}>
          <label className={label}>Terukur (m) <input className={inputCls} type="number" step="0.01" value={measured} onChange={(e) => setMeasured(e.target.value)} /></label>
          <label className={label}>Sebenarnya (m) <input className={inputCls} type="number" step="0.01" value={real} onChange={(e) => setReal(e.target.value)} /></label>
        </div>
        <div className={tools}>
          <button className={btn()} disabled={!scaleOk} onClick={() => { set({ width: plan.width * (r / m) }); setMeasured(''); setReal('') }}>Terapkan skala{scaleOk ? ` (×${(r / m).toFixed(3)})` : ''}</button>
        </div>
        <div className={tools}>
          {fileBtn('Ganti gambar…')}
          <button className={btn('danger')} onClick={async () => { if (await confirmDialog({ title: `Hapus denah latar ${floor?.name ?? ''}?`, body: 'Ruangan yang sudah digambar tidak terhapus.', danger: true, confirmText: 'Hapus' })) updateFloor(building.id, level, { plan: undefined }) }}>Hapus denah</button>
        </div>
      </>}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
      {err && <p className={cx(errCls, 'my-1.5')}>{err}</p>}
    </details>
  )
}

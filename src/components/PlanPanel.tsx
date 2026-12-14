import { useEffect, useRef, useState } from 'react'
import * as stylex from '@stylexjs/stylex'
import { Check, Move, Upload } from '../icons'
import { useDataStore } from '../dataStore'
import { Button } from '@astryxdesign/core/Button'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { ConfirmAction } from './ConfirmAction'
import { NumScrub, PropRow, SwitchRow } from './editor/kit'
import { fitPlan, unpin, usePlan, usePlanUpload } from '../plan'
import { importPlan } from '../planActions'
import type { Pt } from '../geo'
import type { Building, FloorPlan } from '../types'
import { kit } from '../styles/kit'
import { num } from '../format'

const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: '0.375rem' },
  icon: { width: '1rem', height: '1rem', flexShrink: 0 },
})

// Isi bagian "Denah latar" (lipatan + lazy-load di Properti lantai). Denah latar per lantai: impor gambar denah, atur posisi/skala/putaran/transparansi, lalu jiplak ruangan di atasnya
export default function PlanPanel({ building, level }: { building: Building; level: number }) {
  const updateFloor = useDataStore((s) => s.updateFloor)
  const { adjust, setAdjust } = usePlan()
  const input = useRef<HTMLInputElement>(null)
  // Alasan gagal dan status unggah datang dari pratinjau (plan.ts), jadi panel tidak menunggu server
  const err = usePlanUpload((s) => (s.bid === building.id && s.level === level ? s.error : undefined))
  const uploading = usePlanUpload((s) => s.bid === building.id && s.level === level && !!s.plan)
  const [m, setMeasured] = useState(0), [r, setReal] = useState(0)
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
    <Button label={text} variant="secondary" size="md" xstyle={kit.toolsItem} icon={withIcon ? <Upload aria-hidden="true" {...stylex.props(styles.icon)} /> : undefined} onClick={() => input.current?.click()} />
  )

  const scaleOk = m > 0 && r > 0 && Number.isFinite(m / r)

  return (
    <div {...stylex.props(styles.root)} data-pending={uploading ? 'pending' : undefined}>
      {!plan ? <>
        <p {...stylex.props(kit.hint)}>Impor gambar denah (PNG, JPG, WebP) lalu jiplak ruangan di atasnya. Gambar hanya tampil di mode edit. PDF: ekspor dulu halamannya ke PNG.</p>
        <div {...stylex.props(kit.tools)}>{fileBtn('Impor denah…', true)}</div>
      </> : <>
        <SwitchRow label="Tampilkan" kbd="U" value={!plan.hidden} onChange={(v) => set({ hidden: !v })} />
        <SwitchRow label="Kunci sudut" value={!!plan.locked} onChange={(v) => set({ locked: v })} />
        {/* native: slider isian editor yang berubah tiap geser */}
        <label {...stylex.props(kit.label)}>Transparansi: {Math.round(plan.opacity * 100)}% <input type="range" {...stylex.props(kit.range, kit.labelField)} min={10} max={100} value={Math.round(plan.opacity * 100)} onChange={(e) => set({ opacity: Number(e.target.value) / 100 })} /></label>
        <div {...stylex.props(kit.tools)}>
          <ToggleButton xstyle={kit.toolsItem} label={adjust ? 'Selesai geser' : 'Geser denah'} isPressed={adjust} size="md" isDisabled={plan.hidden || plan.locked} icon={adjust ? <Check aria-hidden="true" {...stylex.props(styles.icon)} /> : <Move aria-hidden="true" size={16} />} onPressedChange={() => setAdjust(!adjust)} />
          <Button xstyle={kit.toolsItem} label="Pas ke gedung" variant="secondary" size="md" isDisabled={plan.locked} onClick={() => setRect(fitPlan(building.outline as Pt[], plan.ratio))} />
        </div>
        {plan.corners && <div {...stylex.props(kit.tools)}><Button xstyle={kit.toolsItem} label="Lepas pin sudut" variant="secondary" size="md" isDisabled={plan.locked} onClick={() => setRect({})} /></div>}
        <p {...stylex.props(kit.hint)}>Seret empat titik sudut di peta untuk menyelaraskan gambar (pin sudut). Atau seret berkas gambar ke peta.</p>
        {adjust && <p {...stylex.props(kit.hint)}>Seret di peta untuk menggeser gambar. Objek lain tidak bisa dipilih selama mode ini.</p>}
        <PropRow label="Lebar"><NumScrub label="" ariaLabel="Lebar denah (m)" value={plan.width} digits={2} step={0.1} unit="m" disabled={plan.locked} onCommit={(v) => { if (v > 0.5 && v < 5000) setRect({ width: v }) }} /></PropRow>
        <PropRow label="Putar"><NumScrub label="" ariaLabel="Putar denah (°)" value={plan.rot} digits={1} step={0.5} unit="°" disabled={plan.locked} onCommit={(v) => setRect({ rot: ((v % 360) + 540) % 360 - 180 })} /></PropRow>
        <p {...stylex.props(kit.hint)}>Kalibrasi skala: ukur satu dinding di gambar dengan penggaris, lalu isi panjang sebenarnya.</p>
        <PropRow label="Terukur"><NumScrub label="" ariaLabel="Panjang terukur (m)" value={m} digits={2} step={0.01} min={0} unit="m" disabled={plan.locked} onCommit={setMeasured} /></PropRow>
        <PropRow label="Sebenarnya"><NumScrub label="" ariaLabel="Panjang sebenarnya (m)" value={r} digits={2} step={0.01} min={0} unit="m" disabled={plan.locked} onCommit={setReal} /></PropRow>
        <div {...stylex.props(kit.tools)}>
          <Button xstyle={kit.toolsItem} label={`Terapkan skala${scaleOk ? ` (×${num((r / m), 3)})` : ''}`} variant="secondary" size="md" isDisabled={!scaleOk || plan.locked} onClick={() => { setRect({ width: plan.width * (r / m) }); setMeasured(0); setReal(0) }} />
        </div>
        <div {...stylex.props(kit.tools)}>
          {fileBtn('Ganti gambar…')}
          <ConfirmAction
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
      {/* native: input berkas tersembunyi, dipicu tombol Astryx */}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
      {err && <p {...stylex.props(kit.err)}>{err}</p>}
    </div>
  )
}

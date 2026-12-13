import { useState } from 'react'
import { useDataStore } from '../../dataStore'
import type { DevicePatch } from '../../dataBulk'
import type { DeviceProps, DeviceType, WifiBand } from '../../types'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Selector } from '@astryxdesign/core/Selector'
import { Router } from '../../icons'
import * as stylex from '@stylexjs/stylex'
import { bp, c } from '../../styles/app.stylex'
import { fw, t } from '../../styles/ui'
import { kit } from '../../styles/kit'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { DEVICES } from '../editorConsts'
import { type EditorCtx } from './ctx'
import { Fold, PropRow } from './kit'

const MIX = '— campuran —'
const BANDS = [{ value: 'def', label: 'Bawaan' }, { value: '2.4', label: '2,4 GHz' }, { value: '5', label: '5 GHz' }, { value: '6', label: '6 GHz' }]
type Parsed = { v: string | number | undefined } | { err: string }

// Batas sama dengan server/validate.ts (properti perangkat); kosong = hapus nilai
const text = (max: number) => (s: string): Parsed => (s.length > max ? { err: `maksimal ${max} karakter` } : { v: s.trim() || undefined })
const numIn = (lo: number, hi: number, whole = false) => (s: string): Parsed => {
  if (!s.trim()) return { v: undefined }
  const n = Number(s)
  return Number.isFinite(n) && n >= lo && n <= hi && (!whole || Number.isInteger(n)) ? { v: n } : { err: `harus ${whole ? 'bilangan bulat ' : ''}${lo}–${hi}` }
}
const finite = (s: string): Parsed => (!s.trim() ? { v: undefined } : Number.isFinite(Number(s)) ? { v: Number(s) } : { err: 'harus angka' })

// Nilai bersama semua perangkat sebagai teks; null = berbeda-beda
function same(ps: DeviceProps[], get: (p: DeviceProps) => unknown): string | null {
  const vs = new Set(ps.map((p) => String(get(p) ?? '')))
  return vs.size === 1 ? [...vs][0] : null
}

// Isian teks/angka massal: simpan saat Enter atau keluar kotak, Esc = batal; nilai sama dengan tampilan tidak ditulis
function BulkField({ label, shown, type = 'text', parse, onCommit, onError }: { label: string; shown: string | null; type?: string; parse: (s: string) => Parsed; onCommit: (v: string | number | undefined) => void; onError: (m: string) => void }) {
  const txt = shown ?? ''
  return (
    <label {...stylex.props(kit.label)}>{label}
      <input {...stylex.props(kit.field, kit.input, kit.labelField)} type={type} key={txt} defaultValue={txt} placeholder={shown === null ? MIX : undefined}
        onBlur={(e) => {
          if (e.target.value === txt) return
          const r = parse(e.target.value)
          if ('err' in r) { onError(`${label} ${r.err}.`); e.target.value = txt; return }
          onError('')
          onCommit(r.v)
        }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = txt; e.currentTarget.blur() } }} />
    </label>
  )
}

// Ubah massal ≥2 perangkat terpilih; tiap simpan = satu updateDevices = satu langkah undo
export function BulkDevice({ ctx }: { ctx: EditorCtx }) {
  const [msg, setMsg] = useState('')
  const devs = ctx.devs.filter((f) => ctx.selectedIds.includes(f.properties.id)).map((f) => f.properties)
  if (devs.length < 2) return null
  const aps = devs.filter((p) => p.type === 'ap')
  const put = (patch: DevicePatch, to: DeviceProps[] = devs) => useDataStore.getState().updateDevices(to.map((p) => [p.id, patch]))
  const type = same(devs, (p) => p.type)
  const sim = same(devs, (p) => (p.sim ? p.status : 'ping')) as 'ping' | 'up' | 'down' | null
  const band = aps.length ? same(aps, (p) => p.band) : ''
  return (
    <Fold icon={Router} label={`Ubah ${devs.length} perangkat`}>
      {/* nilai berbeda-beda = tanpa nilai + placeholder "campuran" */}
      <PropRow label="Jenis"><Selector label="Jenis" isLabelHidden size="sm" width="100%" placeholder={MIX} value={type ?? undefined} onChange={(v) => put({ type: v as DeviceType })} options={DEVICES.map((d) => ({ value: d.id, label: d.label }))} /></PropRow>
      <BulkField label="Model" shown={same(devs, (p) => p.model)} parse={text(200)} onCommit={(v) => put({ model: v as string | undefined })} onError={setMsg} />
      <div {...stylex.props(t.caption, fw.title, s.muted)}>Status (simulasi){sim === null && <span {...stylex.props(s.mix)}>{MIX}</span>}
        <SegmentedControl label="Status semua perangkat terpilih (simulasi)" value={sim ?? ''} onChange={(m) => put(m === 'ping' ? { sim: undefined } : { sim: true, status: m as 'up' | 'down' })} size="sm" layout="hug" xstyle={s.seg}>
          <SegmentedControlItem value="ping" label="Ping" />
          <SegmentedControlItem value="up" label="Normal" icon={<StatusDot variant="success" label="Normal" />} />
          <SegmentedControlItem value="down" label="Mati" icon={<StatusDot variant="error" label="Mati" />} />
        </SegmentedControl>
      </div>
      <div {...stylex.props(kit.grid2)}>
        <BulkField label="Daya PoE (W)" type="number" shown={same(devs, (p) => p.poeDrawW)} parse={numIn(0, 100)} onCommit={(v) => put({ poeDrawW: v as number | undefined })} onError={setMsg} />
        <BulkField label="Rak" shown={same(devs, (p) => p.rack)} parse={text(40)} onCommit={(v) => put({ rack: v as string | undefined })} onError={setMsg} />
      </div>
      {aps.length > 0 && <>
        <p {...stylex.props(t.micro, s.muted)}>WiFi · hanya {aps.length} AP</p>
        <PropRow label="Pita"><Selector label="Pita frekuensi" isLabelHidden size="sm" width="100%" placeholder={MIX} value={band === null ? undefined : band || 'def'} onChange={(v) => put({ band: (v === 'def' ? undefined : v) as WifiBand | undefined }, aps)} options={BANDS} /></PropRow>
        <div {...stylex.props(kit.grid2)}>
          <BulkField label="Kanal" type="number" shown={same(aps, (p) => p.channel)} parse={numIn(1, 233, true)} onCommit={(v) => put({ channel: v as number | undefined }, aps)} onError={setMsg} />
          <BulkField label="Daya pancar (dBm)" type="number" shown={same(aps, (p) => p.txPower)} parse={finite} onCommit={(v) => put({ txPower: v as number | undefined }, aps)} onError={setMsg} />
        </div>
      </>}
      {msg && <p {...stylex.props(kit.err)} role="alert">{msg}</p>}
    </Fold>
  )
}

const s = stylex.create({
  muted: { color: c.muted },
  mix: { marginLeft: '0.25rem', fontWeight: 400 },
  seg: { marginBlock: '0.25rem', minHeight: { default: null, [bp.coarse]: '2.75rem' } },
})

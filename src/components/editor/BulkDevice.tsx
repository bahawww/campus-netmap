import { useState } from 'react'
import { useDataStore } from '../../dataStore'
import type { DevicePatch } from '../../dataBulk'
import { canPickMount, MOUNTS, mountOf } from '../../mount'
import type { DeviceProps, DeviceType, WifiBand } from '../../types'
import { StatusDot, Selector, SegmentedControl, SegmentedControlItem } from '../../ui'
import { Router } from '../../icons'
import { DEVICES } from '../editorConsts'
import { TX_POWER_MAX, TX_POWER_MIN } from '../../serverFit'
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

// Nilai bersama semua perangkat sebagai teks; null = berbeda-beda
function same(ps: DeviceProps[], get: (p: DeviceProps) => unknown): string | null {
  const vs = new Set(ps.map((p) => String(get(p) ?? '')))
  return vs.size === 1 ? [...vs][0] : null
}

// Isian teks/angka massal: simpan saat Enter atau keluar kotak, Esc = batal; nilai sama dengan tampilan tidak ditulis
function BulkField({ label, shown, type = 'text', parse, onCommit, onError }: { label: string; shown: string | null; type?: string; parse: (s: string) => Parsed; onCommit: (v: string | number | undefined) => void; onError: (m: string) => void }) {
  const txt = shown ?? ''
  return (
    <label className="text-caption mt-2 block text-fg-muted">{label}
      <input className="min-w-0 w-full rounded-pill border border-line-strong bg-surface text-fg transition-colors duration-fast ease-out enabled:hover:border-fg/70 focus-visible:border-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive disabled:border-line disabled:bg-surface disabled:text-fg-subtle disabled:cursor-not-allowed disabled:opacity-70 aria-invalid:border-status-danger aria-invalid:bg-status-danger-surface/30 placeholder:text-fg-subtle motion-reduce:transition-none aria-invalid:focus-visible:outline-status-danger coarse:min-h-11 text-body h-ctl px-3 mt-1" type={type} key={txt} defaultValue={txt} placeholder={shown === null ? MIX : undefined}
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
  const scopeKey = `${ctx.building.id}|${ctx.level}|${ctx.selectedIds.join(',')}`
  const [seenScope, setSeenScope] = useState(scopeKey)
  if (scopeKey !== seenScope) {
    setSeenScope(scopeKey)
    setMsg('')
  }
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
      {devs.every((d) => canPickMount(d)) && <PropRow label="Pemasangan (3D)"><Selector label="Pemasangan perangkat di 3D" isLabelHidden size="sm" width="100%" placeholder={MIX} value={same(devs, mountOf) ?? undefined} onChange={(v) => put({ mount: v as DeviceProps['mount'] })} options={MOUNTS} /></PropRow>}
      <BulkField label="Model" shown={same(devs, (p) => p.model)} parse={text(200)} onCommit={(v) => put({ model: v as string | undefined })} onError={setMsg} />
      <div className="text-caption font-emphasis text-fg-muted">Status (simulasi){sim === null && <span className="ml-1 font-body">{MIX}</span>}
        <SegmentedControl label="Status semua perangkat terpilih (simulasi)" value={sim ?? ''} onChange={(m) => put(m === 'ping' ? { sim: undefined } : { sim: true, status: m as 'up' | 'down' })} size="sm" layout="hug" className="my-1">
          <SegmentedControlItem value="ping" label="Ping" />
          <SegmentedControlItem value="up" label="Normal" icon={<StatusDot variant="success" label="Normal" />} />
          <SegmentedControlItem value="down" label="Mati" icon={<StatusDot variant="error" label="Mati" />} />
        </SegmentedControl>
      </div>
      <div className="grid grid-cols-2 gap-x-2">
        <BulkField label="Daya PoE (W)" type="number" shown={same(devs, (p) => p.poeDrawW)} parse={numIn(0, 100)} onCommit={(v) => put({ poeDrawW: v as number | undefined })} onError={setMsg} />
        <BulkField label="Rak" shown={same(devs, (p) => p.rack)} parse={text(40)} onCommit={(v) => put({ rack: v as string | undefined })} onError={setMsg} />
      </div>
      {aps.length > 0 && <>
        <p className="text-caption text-fg-muted">WiFi, hanya {aps.length} AP</p>
        <PropRow label="Pita"><Selector label="Pita frekuensi" isLabelHidden size="sm" width="100%" placeholder={MIX} value={band === null ? undefined : band || 'def'} onChange={(v) => put({ band: (v === 'def' ? undefined : v) as WifiBand | undefined }, aps)} options={BANDS} /></PropRow>
        <div className="grid grid-cols-2 gap-x-2">
          <BulkField label="Kanal" type="number" shown={same(aps, (p) => p.channel)} parse={numIn(1, 233, true)} onCommit={(v) => put({ channel: v as number | undefined }, aps)} onError={setMsg} />
          <BulkField label="Daya pancar (dBm)" type="number" shown={same(aps, (p) => p.txPower)} parse={numIn(TX_POWER_MIN, TX_POWER_MAX)} onCommit={(v) => put({ txPower: v as number | undefined }, aps)} onError={setMsg} />
        </div>
      </>}
      {msg && <p className="text-caption font-emphasis text-status-danger" role="alert">{msg}</p>}
    </Fold>
  )
}

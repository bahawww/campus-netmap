import { useState } from 'react'
import { useDataStore } from '../../dataStore'
import type { DevicePatch } from '../../dataBulk'
import type { DeviceProps, DeviceType, WifiBand } from '../../types'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { cx, err, grid2, input, label as labelCls, select as selectCls, summary } from '../../ui'
import { Segmented } from './controls'
import { DEVICES } from '../editorConsts'
import { type EditorCtx } from './ctx'

const MIX = '— campuran —'
const MIXV = '~' // nilai <select> saat isinya berbeda-beda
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
    <label className={labelCls}>{label}
      <input className={input} type={type} key={txt} defaultValue={txt} placeholder={shown === null ? MIX : undefined}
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
    <details className="group mt-2 text-caption">
      <summary className={cx(summary, 'pointer-coarse:min-h-11')}>Ubah semua perangkat terpilih ({devs.length})</summary>
      <div className={grid2}>
        <label className={labelCls}>Jenis
          <select className={selectCls} value={type ?? MIXV} onChange={(e) => { if (e.target.value !== MIXV) put({ type: e.target.value as DeviceType }) }}>
            {type === null && <option value={MIXV} disabled>{MIX}</option>}
            {DEVICES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </label>
        <BulkField label="Model" shown={same(devs, (p) => p.model)} parse={text(200)} onCommit={(v) => put({ model: v as string | undefined })} onError={setMsg} />
      </div>
      <div className="mt-2 text-caption font-title text-(--color-muted)">Status (simulasi){sim === null && <span className="ml-1 font-normal">{MIX}</span>}
        <Segmented
          label="Status semua perangkat terpilih (simulasi)"
          value={sim}
          onChange={(m) => put(m === 'ping' ? { sim: undefined } : { sim: true, status: m })}
          size="sm"
          className="my-1"
          options={[
            { value: 'ping', label: 'Ping' },
            { value: 'up', label: 'Normal', icon: <StatusDot variant="success" label="Normal" /> },
            { value: 'down', label: 'Mati', icon: <StatusDot variant="error" label="Mati" /> },
          ]}
        />
      </div>
      <div className={grid2}>
        <BulkField label="Daya PoE (W)" type="number" shown={same(devs, (p) => p.poeDrawW)} parse={numIn(0, 100)} onCommit={(v) => put({ poeDrawW: v as number | undefined })} onError={setMsg} />
        <BulkField label="Rak" shown={same(devs, (p) => p.rack)} parse={text(40)} onCommit={(v) => put({ rack: v as string | undefined })} onError={setMsg} />
      </div>
      {aps.length > 0 && <>
        <p className="mt-2 text-micro text-(--color-muted)">WiFi · hanya {aps.length} AP</p>
        <div className={grid2}>
          <label className={labelCls}>Pita frekuensi
            <select className={selectCls} value={band ?? MIXV} onChange={(e) => { if (e.target.value !== MIXV) put({ band: (e.target.value || undefined) as WifiBand | undefined }, aps) }}>
              {band === null && <option value={MIXV} disabled>{MIX}</option>}
              <option value="">Bawaan (2,4 GHz)</option>
              <option value="2.4">2,4 GHz</option>
              <option value="5">5 GHz</option>
              <option value="6">6 GHz</option>
            </select>
          </label>
          <BulkField label="Kanal" type="number" shown={same(aps, (p) => p.channel)} parse={numIn(1, 233, true)} onCommit={(v) => put({ channel: v as number | undefined }, aps)} onError={setMsg} />
          <BulkField label="Daya pancar (dBm)" type="number" shown={same(aps, (p) => p.txPower)} parse={finite} onCommit={(v) => put({ txPower: v as number | undefined }, aps)} onError={setMsg} />
        </div>
      </>}
      {msg && <p className={err} role="alert">{msg}</p>}
    </details>
  )
}

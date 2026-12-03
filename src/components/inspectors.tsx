import { useState } from 'react'
import { AlertTriangle } from '../icons'
import { useDataStore } from '../dataStore'
import { useEditorStable, wallSnap } from '../editorStore'
import type { DeviceType, LinkKind, WifiBand } from '../types'
import { BAND_CHANNELS } from '../rf'
import { DEVICES, LINKS, PRESETS } from './editorConsts'
import { linkMeta, linkScope } from '../links'
import { defaultPoeDrawW, poeUsage } from '../poe'
import { runAutoRoute } from '../cableRouteActions'
import { isIPv4, isMac } from '../checks'
import PortGrid from './PortGrid'
import { DeviceRackEditor } from './RackSection'
import StatusSwitch from './StatusSwitch'
import { mPerDeg } from '../geo'
import { check, chk, cx, err, grid2, h2, h3, hint, input, label as labelCls, row, select as selectCls, summary, tools } from '../ui'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'
import { Button } from './ui/Button'
import { toast } from './ui/Toast'

import type { Doors, Devices, Link } from '../types'
import type { Data } from '../dataStore'
import { floorLabel } from '../dataUtil'
import { unit } from '../format'

// Panel properti objek terpilih di editor: kabel, pintu, perangkat. Ruangan/tangga ada di SelectionInspector.
// Isian angka: disimpan saat Enter atau keluar dari kotak, Esc = kembalikan
export function NumField({ label, value, digits = 2, step, min, max, disabled, onCommit }: { label: string; value: number; digits?: number; step?: string; min?: string; max?: string; disabled?: boolean; onCommit: (v: number) => void }) {
  const txt = value.toFixed(digits)
  return (
    <label className={labelCls}>{label} <input className={input} type="number" step={step} min={min} max={max} disabled={disabled} key={txt} defaultValue={txt}
      onBlur={(e) => { const v = e.target.value.trim() === '' ? NaN : Number(e.target.value); if (Number.isFinite(v) && v.toFixed(digits) !== txt) onCommit(v); else e.target.value = txt }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = txt; e.currentTarget.blur() } }} /></label>
  )
}

// Isian teks yang hanya menyimpan nilai valid (autosimpan per ketukan, kolaboratif lewat Yjs). Nilai salah tetap di kotak + pesan galat, data tidak berubah.
function CheckedField({ label, name, param, placeholder, value, valid, msg, onCommit }: { label: string; name: string; param: Record<string, string>; placeholder?: string; value: string; valid: (v: string) => boolean; msg: string; onCommit: (v: string) => void }) {
  const [txt, setTxt] = useState(value)
  const [seen, setSeen] = useState(value)
  if (value !== seen) { setSeen(value); setTxt(value) } // nilai berubah dari luar (undo, kolaborator): ikuti
  const bad = !valid(txt)
  return <>
    <label className={labelCls}>{label} <input name={name} {...param} placeholder={placeholder} className={cx(input, bad && 'border-(--color-error)')} value={txt} onChange={(e) => { setTxt(e.target.value); if (valid(e.target.value)) onCommit(e.target.value) }} /></label>
    {bad && <p className={err}>{msg}</p>}
  </>
}

const okIp = (v: string) => !v.trim() || isIPv4(v)
const okMac = (v: string) => !v.trim() || isMac(v)

const SCOPE = { floor: '', 'cross-floor': 'antar lantai', backbone: 'backbone antar gedung' } as const
function helpers(data: Data) {
  const devF = (id: string) => data.devices.features.find((f) => f.properties.id === id)
  return {
    devF,
    devName: (id: string) => devF(id)?.properties.name ?? id,
    lenOf: (l: Link) => { const a = devF(l.a), b = devF(l.b); return a && b ? linkMeta(l, a, b).meters : 0 },
    scopeOf: (l: Link) => { const a = devF(l.a), b = devF(l.b); return a && b ? linkScope(a, b) : 'floor' },
    floorLabel: (f: { properties: { building: string; level: number } }) => floorLabel(data.buildings, f.properties),
  }
}

export function LinkInspector({ link }: { link: Link }) {
  const data = useDataStore((s) => s.data), updateLink = useDataStore((s) => s.updateLink), routeLinks = useDataStore((s) => s.routeLinks), straightenLink = useDataStore((s) => s.straightenLink)
  const ed = useEditorStable()
  if (!data) return null
  const { devF, devName, lenOf, scopeOf, floorLabel } = helpers(data)
  return (
    <div>
      <h2 className={h2}>Kabel terpilih</h2>
      <p className={hint}>{devName(link.a)} ↔ {devName(link.b)}</p>
      <label className={labelCls}>Jenis
        <select className={selectCls} value={link.kind} onChange={(e) => updateLink(link.id, { kind: e.target.value as LinkKind })}>
          {LINKS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
      </label>
      <label className={labelCls}>Label <input className={input} value={link.label ?? ''} onChange={(e) => updateLink(link.id, { label: e.target.value })} /></label>
      <div className={grid2}>
        <label className={labelCls}>Port {devName(link.a)} <input className={input} value={link.portA ?? ''} placeholder="ether1" onChange={(e) => updateLink(link.id, { portA: e.target.value })} /></label>
        <label className={labelCls}>Port {devName(link.b)} <input className={input} value={link.portB ?? ''} placeholder="ether2" onChange={(e) => updateLink(link.id, { portB: e.target.value })} /></label>
      </div>
      {scopeOf(link) !== 'floor' && (() => { const a = devF(link.a), b = devF(link.b), m = a && b ? linkMeta(link, a, b) : null; return m && <p className={hint}><b>Kabel {SCOPE[scopeOf(link)]}</b>: {unit(m.flat, 'm', 1)} mendatar + {unit(m.rise, 'm', 1)} vertikal ({scopeOf(link) === 'backbone' ? 'turun ke lantai dasar di kedua ujung' : '3,5 m per lantai'}). {devF(link.a) && floorLabel(devF(link.a)!)} ↔ {devF(link.b) && floorLabel(devF(link.b)!)}</p> })()}
      <p className={hint}>Panjang jalur: <b>{unit(lenOf(link), 'm', 1)}</b> ({(link.via?.length ?? 0)} belokan manual{link.route === 'orth' ? ', rute siku otomatis' : ''}). Seret titik di kabel untuk membelok.</p>
      <div className={tools}>
        <Button variant="secondary" size="md" onClick={() => routeLinks([link.id], 'straight')}>Lurus</Button>
        <Button variant="secondary" size="md" onClick={() => routeLinks([link.id], 'orth')}>Siku otomatis</Button>
        <Button variant="secondary" size="md" title="Cari jalur otomatis lewat koridor untuk kabel ini" onClick={() => runAutoRoute([link.id])}>Rute lewat koridor</Button>
        <Button variant="secondary" size="md" title="Tempelkan semua titik belok yang dekat (<1 m) ke tembok ruangan terdekat" onClick={() => { const m = mPerDeg(link.via?.[0]?.[1] ?? -7); updateLink(link.id, { via: link.via?.map((p) => wallSnap(p, 1 / m.x)?.pt ?? p), route: 'straight' }) }}>Tempel ke tembok</Button>
        <Button variant="secondary" size="md" title="Titik belok yang nyaris lurus diluruskan ke horizontal/vertikal" onClick={() => straightenLink(link.id)}>Rapikan miring</Button>
      </div>
      <Button variant="danger" size="md" className="mt-2" title="Delete" onClick={ed.deleteSelected}>Hapus kabel</Button>
    </div>
  )
}

export function DoorInspector({ door }: { door: Doors['features'][number] }) {
  const setDoorWidth = useDataStore((s) => s.setDoorWidth), updateDoor = useDataStore((s) => s.updateDoor)
  const ed = useEditorStable()
  return (
    <div>
      <h2 className={h2}>Pintu terpilih</h2>
      <NumField label="Lebar (m)" value={door.properties.width} digits={2} step="0.1" min="0.4" onCommit={(v) => { if (v >= 0.4) setDoorWidth(door.properties.id, v) }} />
      <label className={chk}><input type="checkbox" className={check} checked={!!door.properties.open} onChange={(e) => updateDoor(door.properties.id, { open: e.target.checked })} /> Tampilkan terbuka</label>
      {door.properties.open && (
        <>
          <label className={chk}><input type="checkbox" className={check} checked={!!door.properties.out} onChange={(e) => updateDoor(door.properties.id, { out: e.target.checked })} /> Ayun ke luar ruangan</label>
          <label className={chk}><input type="checkbox" className={check} checked={!!door.properties.flip} onChange={(e) => updateDoor(door.properties.id, { flip: e.target.checked })} /> Engsel di sisi sebaliknya</label>
        </>
      )}
      <p className={hint}>Seret pegangan pintu di peta untuk menggeser di sepanjang sisi ruangan.</p>
      <Button variant="danger" size="md" className="mt-2" title="Delete" onClick={ed.deleteSelected}>Hapus pintu</Button>
    </div>
  )
}

export function DeviceInspector({ dev }: { dev: Devices['features'][number] }) {
  const data = useDataStore((s) => s.data), updateDevice = useDataStore((s) => s.updateDevice), addLink = useDataStore((s) => s.addLink)
  const ed = useEditorStable()
  const { select } = ed
  if (!data) return null
  const { devName, floorLabel } = helpers(data)
  return (
    <div>
      <h2 className={h2}>{DEVICES.find((d) => d.id === dev.properties.type)?.label ?? 'Perangkat'} terpilih <small className="ml-1 text-caption text-(--color-muted)">· {dev.properties.room || 'di luar ruangan'}</small></h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const fd = new FormData(e.currentTarget)
          // jalur WebMCP / Enter: nilai tak valid ditolak, sama seperti isian per ketukan
          if (!String(fd.get('name') ?? '').trim() || !okIp(String(fd.get('ip') ?? '')) || !okMac(String(fd.get('mac') ?? ''))) return void toast.error('Nama, IP, atau MAC tidak valid.')
          updateDevice(dev.properties.id, {
            name: String(fd.get('name') ?? dev.properties.name),
            type: (String(fd.get('type') ?? dev.properties.type) as DeviceType),
            ip: String(fd.get('ip') ?? dev.properties.ip),
            mac: String(fd.get('mac') ?? dev.properties.mac ?? '') || undefined,
            model: String(fd.get('model') ?? dev.properties.model ?? '') || undefined,
            notes: String(fd.get('notes') ?? dev.properties.notes ?? '') || undefined,
            room: String(fd.get('room') ?? dev.properties.room),
          })
          toast.success('Perangkat diperbarui.')
        }}
        {...webmcpFormProps({
          name: 'edit_device',
          description: 'Update properties of the currently selected network device (name, type, IP, MAC, model, notes, room).',
          autoSubmit: false,
        })}
      >
        <CheckedField key={`n-${dev.properties.id}`} label="Nama" name="name" param={{ ...webmcpParamProps('Device hostname or label.'), 'data-rename': '' }} value={dev.properties.name} valid={(v) => v.trim() !== ''} msg="Nama tidak boleh kosong" onCommit={(v) => updateDevice(dev.properties.id, { name: v })} />
        <div className={grid2}>
          <label className={labelCls}>Jenis
            <select name="type" {...webmcpParamProps('Device type: router, switch, ap, or server.')} className={selectCls} value={dev.properties.type} onChange={(e) => updateDevice(dev.properties.id, { type: e.target.value as DeviceType })}>
              {DEVICES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          </label>
          <div className="mt-2 text-caption font-title text-(--color-muted)">Status (simulasi)<StatusSwitch dev={dev.properties} /></div>
        </div>
        {(() => {
          const ip = dev.properties.ip?.trim() ?? ''
          const dup = ip ? data.devices.features.filter((f) => f.properties.id !== dev.properties.id && f.properties.ip?.trim() === ip) : []
          return <>
            <h3 className={h3}>Jaringan</h3>
            <CheckedField key={`ip-${dev.properties.id}`} label="IP" name="ip" param={webmcpParamProps('IPv4 address (e.g. 192.168.1.10).')} value={dev.properties.ip} placeholder="192.168.1.10" valid={okIp} msg="Format IP tidak valid (contoh: 192.168.1.10)" onCommit={(v) => updateDevice(dev.properties.id, { ip: v })} />
            {dup.length > 0 && <p className={err}>IP sama dengan {dup.map((f) => f.properties.name).join(', ')}</p>}
            <CheckedField key={`mac-${dev.properties.id}`} label="MAC" name="mac" param={webmcpParamProps('MAC address (AA:BB:CC:DD:EE:FF).')} value={dev.properties.mac ?? ''} placeholder="AA:BB:CC:DD:EE:FF" valid={okMac} msg="Format MAC: 6 pasang heksa, mis. AA:BB:CC:DD:EE:FF" onCommit={(v) => updateDevice(dev.properties.id, { mac: v.trim() || undefined })} />
            {dev.properties.type === 'ap' && <>
              <label className={labelCls}>Daya pancar (dBm) <input className={input} type="number" min="0" max="36" placeholder="20" value={dev.properties.txPower ?? ''} onChange={(e) => updateDevice(dev.properties.id, { txPower: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
              <div className={grid2}>
                <label className={labelCls}>Pita frekuensi
                  <select className={selectCls} value={dev.properties.band ?? ''} onChange={(e) => updateDevice(dev.properties.id, { band: (e.target.value || undefined) as WifiBand | undefined })}>
                    <option value="">Bawaan (2,4 GHz)</option>
                    <option value="2.4">2,4 GHz</option>
                    <option value="5">5 GHz</option>
                    <option value="6">6 GHz</option>
                  </select>
                </label>
                <label className={labelCls}>Kanal
                  <input className={input} type="number" min="1" max="233" step="1" list="wifi-channels" placeholder="otomatis" value={dev.properties.channel ?? ''} onChange={(e) => {
                    if (e.target.value === '') return updateDevice(dev.properties.id, { channel: undefined })
                    const ch = Math.round(Number(e.target.value))
                    if (Number.isInteger(ch) && ch >= 1 && ch <= 233) updateDevice(dev.properties.id, { channel: ch })
                  }} />
                </label>
              </div>
              <datalist id="wifi-channels">{BAND_CHANNELS[dev.properties.band ?? '2.4'].map((c) => <option key={c} value={c} />)}</datalist>
            </>}
            <label className={labelCls}>Daya PoE (W) <input className={input} type="number" min="0" max="100" placeholder={String(defaultPoeDrawW(dev.properties.type))} value={dev.properties.poeDrawW ?? ''} onChange={(e) => { const v = e.target.value; updateDevice(dev.properties.id, { poeDrawW: v === '' ? undefined : Math.max(0, Math.min(100, Number(v))) }) }} /></label>
          </>
        })()}
        <details className="group mt-2 text-caption">
          <summary className={summary}>Model &amp; catatan{dev.properties.model ? ` · ${dev.properties.model}` : ''}</summary>
          <label className={labelCls}>Preset model
            <select className={selectCls} value="" onChange={(e) => { const pr = PRESETS[Number(e.target.value)]; if (pr) updateDevice(dev.properties.id, { type: pr.type, model: pr.model, ports: pr.ports, notes: pr.notes }) }}>
              <option value="">pilih untuk mengisi otomatis...</option>
              {PRESETS.map((pr, i) => <option key={pr.label} value={i}>{pr.label}</option>)}
            </select>
          </label>
          <label className={labelCls}>Model <input name="model" className={input} value={dev.properties.model ?? ''} onChange={(e) => updateDevice(dev.properties.id, { model: e.target.value })} /></label>
          <label className={labelCls}>Catatan <input name="notes" className={input} value={dev.properties.notes ?? ''} onChange={(e) => updateDevice(dev.properties.id, { notes: e.target.value })} /></label>
          <label className={labelCls} title="Kosong = dicocokkan otomatis lewat IP, lalu nama (sysName/hostname)">LibreNMS (hostname / device ID) <input className={input} value={dev.properties.librenms ?? ''} placeholder="otomatis dari IP / nama" onChange={(e) => updateDevice(dev.properties.id, { librenms: e.target.value || undefined })} /></label>
          <label className={labelCls}>Ruang (otomatis dari posisi) <input name="room" className={input} value={dev.properties.room} onChange={(e) => updateDevice(dev.properties.id, { room: e.target.value })} /></label>
        </details>
      </form>
      {(() => {
        const mine = data.links.filter((l) => l.a === dev.properties.id || l.b === dev.properties.id)
        const used = mine.length, over = dev.properties.ports !== undefined && used > dev.properties.ports
        const poe = dev.properties.type === 'switch' ? poeUsage(dev.properties.id, data.devices.features, data.links) : null
        return (
          <details className="group mt-2 text-caption" open={over || !!poe?.over}>
            <summary className={summary}>
              <span>Port{dev.properties.ports !== undefined ? ` · ${used}/${dev.properties.ports} terpakai` : ''}{poe?.budget !== null && poe ? ` · PoE ${Number(poe.used.toFixed(1))}/${poe.budget} W` : ''}</span>
              {(over || poe?.over) && <AlertTriangle aria-hidden="true" className="ml-1 size-4 shrink-0 text-(--color-error)" />}
            </summary>
            <label className={labelCls}>Jumlah port <input className={input} type="number" min="0" value={dev.properties.ports ?? ''} onChange={(e) => updateDevice(dev.properties.id, { ports: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
            {dev.properties.type === 'switch' && (
              <label className={labelCls}>Anggaran PoE (W) <input className={input} type="number" min="0" max="2000" placeholder="mis. 370" value={dev.properties.poeBudgetW ?? ''} onChange={(e) => { const v = e.target.value; updateDevice(dev.properties.id, { poeBudgetW: v === '' ? undefined : Math.max(0, Math.min(2000, Number(v))) }) }} /></label>
            )}
            {dev.properties.ports !== undefined && <p className={over ? err : hint}>Port terpakai: {used} / {dev.properties.ports}{over ? ' (kelebihan)' : ''}</p>}
            <PortGrid dev={dev.properties} links={data.links} names={Object.fromEntries(data.devices.features.map((f) => [f.properties.id, f.properties.name]))} devices={data.devices.features} editable />
          </details>
        )
      })()}
      <DeviceRackEditor dev={dev} data={data} onSelectDevice={(d) => select([d.id])} />
      {(() => {
        const mine = data.links.filter((l) => l.a === dev.properties.id || l.b === dev.properties.id)
        const linked = new Set(mine.flatMap((l) => (l.a === dev.properties.id ? [l.b] : [l.a])))
        const others = data.devices.features.filter((f) => f.properties.id !== dev.properties.id && !linked.has(f.properties.id))
        const groups = new Map<string, typeof others>()
        others.forEach((f) => groups.set(floorLabel(f), [...(groups.get(floorLabel(f)) ?? []), f]))
        return (
          <details className="group mt-2 text-caption">
            <summary className={summary}>Kabel · {mine.length} tersambung</summary>
            {mine.map((l) => (
              <p key={l.id} className={hint}>{l.kind}: {devName(l.a === dev.properties.id ? l.b : l.a)}{(l.a === dev.properties.id ? l.portA : l.portB) ? ` (${l.a === dev.properties.id ? l.portA : l.portB})` : ''} <Button variant="secondary" size="sm" onClick={() => select([l.id])}>pilih</Button></p>
            ))}
            <label className={labelCls}>Sambung kabel ke perangkat (lantai / gedung lain)
              <div className={row}>
                <select className={selectCls} value={ed.linkKind} onChange={(e) => ed.setLinkKind(e.target.value as LinkKind)}>{LINKS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
                <select className={selectCls} value="" onChange={(e) => { if (!e.target.value) return; const lid = addLink(dev.properties.id, e.target.value, ed.linkKind); if (lid) select([lid]) }}>
                  <option value="">(pilih tujuan)</option>
                  {[...groups].map(([g, fs]) => <optgroup key={g} label={g}>{fs.map((f) => <option key={f.properties.id} value={f.properties.id}>{f.properties.name}</option>)}</optgroup>)}
                </select>
              </div>
            </label>
            <p className={hint}>Di lantai yang sama: alat Kabel (K) di toolbar, klik perangkat asal lalu tujuan.</p>
          </details>
        )
      })()}
      <Button variant="danger" size="md" className="mt-2" title="Delete" onClick={ed.deleteSelected}>Hapus perangkat</Button>
    </div>
  )
}
